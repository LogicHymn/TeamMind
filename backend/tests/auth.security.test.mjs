import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import request from "supertest";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const { assertSafeTestDatabase } = require("./dbGuard");

// Load backend/.env so NEON_URI and TEST_DATABASE_URL can be compared safely
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const mainUri = process.env.NEON_URI;
const testUri = process.env.TEST_DATABASE_URL;

// Refuse to run integration tests unless TEST_DATABASE_URL points to a separate DB
assertSafeTestDatabase(testUri, mainUri);

// Force Prisma and app config to use ONLY the separate test database
process.env.NEON_URI = testUri;
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key-for-vitest";
process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.NODE_ENV = "test";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.TRUST_PROXY = "0";
process.env.ENABLE_IP_DEBUG = "false";
process.env.PROXY_SECRET = "";

// Capture mocked emails and control mocked Google ID token verification via require.cache
const sentOtps = [];
const sentResetTokens = [];
let nextGooglePayload = null;
let googleShouldThrow = false;

const emailModulePath = require.resolve("../src/utils/email");
require.cache[emailModulePath] = {
  id: emailModulePath,
  filename: emailModulePath,
  loaded: true,
  exports: {
    sendOtpEmail: async (to, otp) => {
      sentOtps.push({ to, otp });
      return { id: "mock-otp-email" };
    },
    sendPasswordResetEmail: async (to, rawToken) => {
      sentResetTokens.push({ to, rawToken });
      return { id: "mock-reset-email" };
    },
  },
};

const googleAuthLibPath = require.resolve("google-auth-library");
require.cache[googleAuthLibPath] = {
  id: googleAuthLibPath,
  filename: googleAuthLibPath,
  loaded: true,
  exports: {
    OAuth2Client: class MockOAuth2Client {
      async verifyIdToken() {
        if (googleShouldThrow || !nextGooglePayload) {
          throw new Error("Invalid token");
        }
        return {
          getPayload: () => nextGooglePayload,
        };
      }
    },
  },
};

const { prisma } = require("../src/config/db");

function loadFreshApp() {
  const toClear = [
    "../src/config/config",
    "../src/middlewares/proxySecret.middleware",
    "../src/middlewares/rateLimit.middleware",
    "../src/routes/auth.routes",
    "../src/app",
  ];
  for (const mod of toClear) {
    delete require.cache[require.resolve(mod)];
  }
  return require("../src/app");
}

function hashToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function extractCookiePair(res, cookieName = "token") {
  const cookies = res.headers["set-cookie"] || [];
  const match = cookies.find((c) => c.startsWith(`${cookieName}=`));
  if (!match) return null;
  return match.split(";")[0];
}

function signToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

describe("TeamMind Auth & Security Integration Suite", () => {
  let app;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    sentOtps.length = 0;
    sentResetTokens.length = 0;
    nextGooglePayload = null;
    googleShouldThrow = false;
    process.env.PROXY_SECRET = "";
    app = loadFreshApp();

    // Clean only test database tables
    await prisma.membership.deleteMany();
    await prisma.workspace.deleteMany();
    await prisma.emailOtp.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("sets Helmet security headers and keeps SameSite=Lax on auth cookie", async () => {
    const passwordHash = await bcrypt.hash("password123", 10);
    await prisma.user.create({
      data: {
        name: "Header User",
        email: "header@example.com",
        passwordHash,
        emailVerified: true,
      },
    });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "header@example.com", password: "password123" });

    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    const setCookie = (res.headers["set-cookie"] || []).join(";");
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
  });

  it("Option B: register takes name+email only, stores no password, verifies OTP, and sets password via single-use cookie", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    // 1. Register stores NO password and sends OTP asynchronously
    const regRes = await request(app).post("/api/auth/register").send({
      name: "New User",
      email: "newuser@example.com",
    });
    expect(regRes.status).toBe(201);
    expect(regRes.headers["set-cookie"]).toBeUndefined();
    expect(sentOtps.length).toBe(1);
    expect(logSpy).not.toHaveBeenCalled();

    const createdUser = await prisma.user.findUnique({
      where: { email: "newuser@example.com" },
    });
    expect(createdUser.passwordHash).toBeNull();
    expect(createdUser.emailVerified).toBe(false);

    // 2. Verify OTP issues httpOnly setPasswordToken cookie
    const otp = sentOtps[0].otp;
    const verifyRes = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "newuser@example.com", otp });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.needsPassword).toBe(true);
    const setPasswordCookie = extractCookiePair(verifyRes, "setPasswordToken");
    expect(setPasswordCookie).toBeTruthy();

    // 3. Rejects set-password without cookie
    expect(
      (
        await request(app)
          .post("/api/auth/set-password")
          .send({ password: "myStrongPassword1" })
      ).status
    ).toBe(401);

    // 4. Rejects >72 UTF-8 byte emoji password
    expect(
      (
        await request(app)
          .post("/api/auth/set-password")
          .set("Cookie", setPasswordCookie)
          .send({ password: "🔥".repeat(20) })
      ).status
    ).toBe(400);

    // 5. Parallel set-password calls: only ONE succeeds
    const parallelSet = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post("/api/auth/set-password")
          .set("Cookie", setPasswordCookie)
          .send({ password: "myStrongPassword1" })
      )
    );
    expect(parallelSet.filter((r) => r.status === 200).length).toBe(1);
    expect(parallelSet.filter((r) => r.status === 401).length).toBe(3);

    // 6. Verified duplicate register keeps 409
    const dup = await request(app).post("/api/auth/register").send({
      name: "New User",
      email: "newuser@example.com",
    });
    expect(dup.status).toBe(409);

    // 7. Can now log in with chosen password
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "newuser@example.com", password: "myStrongPassword1" });
    expect(loginRes.status).toBe(200);

    logSpy.mockRestore();
  });

  it("Option B: re-registering an unverified account wipes legacy passwordHash, revokes sessions, and respects OTP cooldown", async () => {
    const legacyUser = await prisma.user.create({
      data: {
        name: "Legacy Unverified",
        email: "legacy@example.com",
        passwordHash: await bcrypt.hash("attackerPass123", 10),
        emailVerified: false,
      },
    });
    const oldCookie = `token=${signToken(legacyUser)}`;

    const first = await request(app).post("/api/auth/register").send({
      name: "Real Owner",
      email: "legacy@example.com",
    });
    expect(first.status).toBe(200);
    expect(sentOtps.length).toBe(1);

    const dbUser = await prisma.user.findUnique({ where: { id: legacyUser.id } });
    expect(dbUser.passwordHash).toBeNull();
    expect(dbUser.tokenVersion).toBe(1);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status
    ).toBe(401);

    // Immediate re-register respects 60s cooldown (no second email)
    const second = await request(app).post("/api/auth/register").send({
      name: "Real Owner",
      email: "legacy@example.com",
    });
    expect(second.status).toBe(200);
    expect(sentOtps.length).toBe(1);
  });

  it("Option B: verify-otp wipes legacy passwordHash and revokes old sessions even without re-register", async () => {
    const legacyUser = await prisma.user.create({
      data: {
        name: "Legacy Direct OTP",
        email: "legacydirect@example.com",
        passwordHash: await bcrypt.hash("attackerPass123", 10),
        emailVerified: false,
      },
    });
    await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("112233", 10),
        userId: legacyUser.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const oldCookie = `token=${signToken(legacyUser)}`;

    const verifyRes = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "legacydirect@example.com", otp: "112233" });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.needsPassword).toBe(true);

    const dbUser = await prisma.user.findUnique({ where: { id: legacyUser.id } });
    expect(dbUser.passwordHash).toBeNull();
    expect(dbUser.emailVerified).toBe(true);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status
    ).toBe(401);
  });

  it("Fix 1 & logout-all: revokes old JWTs on password reset and logout-all", async () => {
    const passwordHash = await bcrypt.hash("password123", 10);
    const user = await prisma.user.create({
      data: {
        name: "Revoke User",
        email: "revoke@example.com",
        passwordHash,
        emailVerified: true,
      },
    });

    // Legacy JWT without tokenVersion rejected
    const legacyJwt = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET
    );
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", `token=${legacyJwt}`))
        .status
    ).toBe(401);

    // Login -> logout-all immediately revokes cookie
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "revoke@example.com", password: "password123" });
    const firstCookie = extractCookiePair(loginRes);
    expect(
      (await request(app).post("/api/auth/logout-all").set("Cookie", firstCookie))
        .status
    ).toBe(200);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", firstCookie)).status
    ).toBe(401);

    // Login again -> reset password rejects >72 byte password & revokes cookie on valid reset
    const loginRes2 = await request(app)
      .post("/api/auth/login")
      .send({ email: "revoke@example.com", password: "password123" });
    const secondCookie = extractCookiePair(loginRes2);

    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken(rawToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    expect(
      (
        await request(app)
          .post("/api/auth/reset-password")
          .send({ token: rawToken, newPassword: "🔥".repeat(20) })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post("/api/auth/reset-password")
          .send({ token: rawToken, newPassword: "newpassword123" })
      ).status
    ).toBe(200);

    expect(
      (await request(app).get("/api/auth/me").set("Cookie", secondCookie)).status
    ).toBe(401);
  });

  it("Google linking: cleans up unverified @gmail.com takeover, allows hd Workspace, and refuses untrusted domains", async () => {
    // 1. Trusted @gmail.com unverified takeover cleanup
    const gmailUser = await prisma.user.create({
      data: {
        name: "Pre Registered",
        email: "victim@gmail.com",
        passwordHash: await bcrypt.hash("attackerPass123", 10),
        emailVerified: false,
      },
    });
    await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("123456", 10),
        userId: gmailUser.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken("pending-reset"),
        userId: gmailUser.id,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    const oldGmailCookie = `token=${signToken(gmailUser)}`;

    nextGooglePayload = {
      sub: "google-sub-gmail",
      email: "victim@gmail.com",
      email_verified: true,
      name: "Real Victim",
    };
    const gmailRes = await request(app)
      .post("/api/auth/google")
      .send({ idToken: "mock-token" });
    expect(gmailRes.status).toBe(200);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldGmailCookie))
        .status
    ).toBe(401);
    const updatedGmail = await prisma.user.findUnique({
      where: { id: gmailUser.id },
    });
    expect(updatedGmail.passwordHash).toBeNull();
    expect(updatedGmail.emailVerified).toBe(true);
    expect(await prisma.emailOtp.count({ where: { userId: gmailUser.id } })).toBe(
      0
    );
    expect(
      await prisma.passwordResetToken.count({ where: { userId: gmailUser.id } })
    ).toBe(0);

    // 2. Non-Gmail without hd claim: refuse auto-linking with 403
    await prisma.user.create({
      data: {
        name: "Custom Domain",
        email: "alex@customdomain.io",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: true,
      },
    });
    nextGooglePayload = {
      sub: "google-sub-custom",
      email: "alex@customdomain.io",
      email_verified: true,
      name: "Alex",
    };
    const refusedRes = await request(app)
      .post("/api/auth/google")
      .send({ idToken: "mock-token" });
    expect(refusedRes.status).toBe(403);
    expect(refusedRes.body.error).toMatch(/domain/i);

    // 3. Google Workspace account WITH hd claim: allowed to link
    nextGooglePayload = {
      sub: "google-sub-custom",
      email: "alex@customdomain.io",
      email_verified: true,
      hd: "customdomain.io",
      name: "Alex",
    };
    const wsRes = await request(app)
      .post("/api/auth/google")
      .send({ idToken: "mock-token" });
    expect(wsRes.status).toBe(200);
  });

  it("Fix 3: enforces 60s OTP resend cooldown, daily cap, and email rate limit (429)", async () => {
    const user = await prisma.user.create({
      data: {
        name: "Otp User",
        email: "cooldown@example.com",
        passwordHash: null,
        emailVerified: false,
      },
    });

    const first = await request(app)
      .post("/api/auth/send-otp")
      .send({ email: "cooldown@example.com" });
    expect(first.status).toBe(200);
    expect(sentOtps.length).toBe(1);

    const second = await request(app)
      .post("/api/auth/send-otp")
      .send({ email: "cooldown@example.com" });
    expect(second.status).toBe(200);
    expect(second.body.message).toBe(first.body.message);
    expect(sentOtps.length).toBe(1);

    await prisma.emailOtp.deleteMany({ where: { userId: user.id } });
    for (let i = 0; i < 5; i++) {
      await prisma.emailOtp.create({
        data: {
          otpHash: "dummy",
          userId: user.id,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          usedAt: new Date(),
          createdAt: new Date(Date.now() - (i + 2) * 60 * 1000),
        },
      });
    }

    const capped = await request(app)
      .post("/api/auth/send-otp")
      .send({ email: "cooldown@example.com" });
    expect(capped.status).toBe(200);
    expect(sentOtps.length).toBe(1);

    // Rate limiter test
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      statuses.push(
        (
          await request(app)
            .post("/api/auth/login")
            .send({ email: "ratelimit@example.com", password: "wrong" })
        ).status
      );
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("Fix 4: parallel race tests (failed logins, OTP attempts, OTP consume, reset token consume)", async () => {
    const loginUser = await prisma.user.create({
      data: {
        name: "Race Login",
        email: "racelogin@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: true,
      },
    });
    const loginResponses = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app)
          .post("/api/auth/login")
          .send({ email: "racelogin@example.com", password: "wrong" })
      )
    );
    expect(loginResponses.every((r) => r.status === 401)).toBe(true);
    const afterLogin = await prisma.user.findUnique({ where: { id: loginUser.id } });
    expect(afterLogin.failedLoginAttempts).toBe(6);
    expect(afterLogin.lockedUntil).not.toBeNull();

    const otpUser = await prisma.user.create({
      data: {
        name: "Race Otp",
        email: "raceotp@example.com",
        passwordHash: null,
        emailVerified: false,
      },
    });
    const badOtpRec = await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("654321", 10),
        userId: otpUser.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const badOtpRes = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post("/api/auth/verify-otp")
          .send({ email: "raceotp@example.com", otp: "000000" })
      )
    );
    expect(badOtpRes.every((r) => r.status === 400)).toBe(true);
    expect(
      (await prisma.emailOtp.findUnique({ where: { id: badOtpRec.id } })).attempts
    ).toBe(5);

    const oneOtpUser = await prisma.user.create({
      data: {
        name: "One Otp",
        email: "oneotp@example.com",
        passwordHash: null,
        emailVerified: false,
      },
    });
    await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("246810", 10),
        userId: oneOtpUser.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const oneOtpRes = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/auth/verify-otp")
          .send({ email: "oneotp@example.com", otp: "246810" })
      )
    );
    expect(oneOtpRes.filter((r) => r.status === 200).length).toBe(1);
    expect(oneOtpRes.filter((r) => r.status === 400).length).toBe(4);

    const resetUser = await prisma.user.create({
      data: {
        name: "One Reset",
        email: "onereset@example.com",
        passwordHash: await bcrypt.hash("oldpass123", 10),
        emailVerified: true,
      },
    });
    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken(rawToken),
        userId: resetUser.id,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    const oneResetRes = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/auth/reset-password")
          .send({ token: rawToken, newPassword: "newpassword123" })
      )
    );
    expect(oneResetRes.filter((r) => r.status === 200).length).toBe(1);
    expect(oneResetRes.filter((r) => r.status === 400).length).toBe(4);
  });

  it("Fix 5 & 7: anti-enumeration on login/verify-otp and requireVerifiedEmail on workspaces", async () => {
    const locked = await prisma.user.create({
      data: {
        name: "Locked",
        email: "locked@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: true,
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    const unverified = await prisma.user.create({
      data: {
        name: "Unverified",
        email: "unverified@example.com",
        passwordHash: null,
        emailVerified: false,
      },
    });

    for (const body of [
      { email: "unknown@example.com", password: "password123" },
      { email: "locked@example.com", password: "wrong" },
      { email: "locked@example.com", password: "password123" },
      { email: "unverified@example.com", password: "password123" },
    ]) {
      const r = await request(app).post("/api/auth/login").send(body);
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: "Invalid email or password" });
    }

    for (const email of ["unknown@example.com", "locked@example.com"]) {
      const r = await request(app)
        .post("/api/auth/verify-otp")
        .send({ email, otp: "111111" });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "Invalid or expired OTP" });
    }

    expect(
      (
        await request(app)
          .post("/api/workspaces")
          .set("Cookie", `token=${signToken(unverified)}`)
          .send({ name: "Blocked WS" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post("/api/workspaces")
          .set("Cookie", `token=${signToken(locked)}`)
          .send({ name: "Allowed WS" })
      ).status
    ).toBe(201);
  });

  it("Fix 2 (Proxy secret): blocks direct /api requests when PROXY_SECRET is set", async () => {
    process.env.PROXY_SECRET = "test-vercel-secret";
    const protectedApp = loadFreshApp();

    expect((await request(protectedApp).get("/")).status).toBe(200);
    expect((await request(protectedApp).get("/api/auth/me")).status).toBe(403);
    expect(
      (
        await request(protectedApp)
          .get("/api/auth/me")
          .set("x-proxy-secret", "wrong")
      ).status
    ).toBe(403);
    expect(
      (
        await request(protectedApp)
          .get("/api/auth/me")
          .set("x-proxy-secret", "test-vercel-secret")
      ).status
    ).toBe(401); // passes proxy check, reaches authMiddleware
  });
});
