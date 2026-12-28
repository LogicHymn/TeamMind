const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const dotenv = require("dotenv");
const { describe, it, expect, beforeAll, beforeEach, afterAll, vi } = require("vitest");
const { assertSafeTestDatabase } = require("./dbGuard");

// Load backend/.env so NEON_URI and TEST_DATABASE_URL can be compared safely
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// Always verify DB URL guard before touching Prisma (even if someone misconfigures env)
const mainUri = process.env.NEON_URI;
const testUri = process.env.TEST_DATABASE_URL;

describe("DB safety guard", () => {
  it("aborts when TEST_DATABASE_URL is missing", () => {
    expect(() => assertSafeTestDatabase("", mainUri)).toThrow(/missing/i);
  });

  it("aborts when TEST_DATABASE_URL equals NEON_URI", () => {
    expect(() =>
      assertSafeTestDatabase(
        "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require",
        "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require"
      )
    ).toThrow(/same database/i);
  });

  it("aborts when pooled and direct URLs point to the same Neon database", () => {
    expect(() =>
      assertSafeTestDatabase(
        "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=verify-full",
        "postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
      )
    ).toThrow(/same database/i);
  });
});

// Refuse to run integration tests unless TEST_DATABASE_URL is a separate DB
assertSafeTestDatabase(testUri, mainUri);

// Force Prisma and app config to use ONLY the separate test database
process.env.NEON_URI = testUri;
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key-for-vitest";
process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.NODE_ENV = "test";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.TRUST_PROXY = "0";
process.env.ENABLE_IP_DEBUG = "false";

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

function extractCookieToken(res) {
  const cookies = res.headers["set-cookie"] || [];
  const tokenCookie = cookies.find((c) => c.startsWith("token="));
  if (!tokenCookie) return null;
  return tokenCookie.split(";")[0];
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
      data: { name: "Header User", email: "header@example.com", passwordHash },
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

  it("Fix 1: revokes old JWTs when password is reset (tokenVersion)", async () => {
    const passwordHash = await bcrypt.hash("password123", 10);
    const user = await prisma.user.create({
      data: { name: "Revoke User", email: "revoke@example.com", passwordHash },
    });

    // Legacy JWT without tokenVersion must be rejected
    const legacyJwt = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET
    );
    const legacyRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `token=${legacyJwt}`);
    expect(legacyRes.status).toBe(401);

    // Normal login JWT contains tokenVersion and works
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "revoke@example.com", password: "password123" });
    expect(loginRes.status).toBe(200);
    const oldCookie = extractCookieToken(loginRes);

    const meBefore = await request(app).get("/api/auth/me").set("Cookie", oldCookie);
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.user.tokenVersion).toBeUndefined();

    // Reset password increments tokenVersion and sets emailVerified=true
    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken(rawToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    const resetRes = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: rawToken, newPassword: "newpassword123" });
    expect(resetRes.status).toBe(200);

    // Old cookie is now revoked
    const meAfter = await request(app).get("/api/auth/me").set("Cookie", oldCookie);
    expect(meAfter.status).toBe(401);

    const updatedUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updatedUser.tokenVersion).toBe(1);
    expect(updatedUser.emailVerified).toBe(true);
  });

  it("Fix 2: clears password, revokes sessions, and deletes OTPs/reset tokens when Google links to unverified account", async () => {
    const passwordHash = await bcrypt.hash("attackerPass123", 10);
    const user = await prisma.user.create({
      data: {
        name: "Pre Registered",
        email: "victim@example.com",
        passwordHash,
        emailVerified: false,
      },
    });

    await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("123456", 10),
        userId: user.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken("pending-reset-token"),
        userId: user.id,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    const oldCookie = `token=${signToken(user)}`;
    nextGooglePayload = {
      sub: "google-sub-victim",
      email: "victim@example.com",
      email_verified: true,
      name: "Real Victim",
    };

    const googleRes = await request(app)
      .post("/api/auth/google")
      .send({ idToken: "valid-mock-token" });
    expect(googleRes.status).toBe(200);
    const newCookie = extractCookieToken(googleRes);

    // Old session revoked
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status
    ).toBe(401);
    // New session works
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", newCookie)).status
    ).toBe(200);

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(dbUser.passwordHash).toBeNull();
    expect(dbUser.googleId).toBe("google-sub-victim");
    expect(dbUser.emailVerified).toBe(true);
    expect(dbUser.tokenVersion).toBe(1);

    expect(await prisma.emailOtp.count({ where: { userId: user.id } })).toBe(0);
    expect(
      await prisma.passwordResetToken.count({ where: { userId: user.id } })
    ).toBe(0);
  });

  it("Fix 3: enforces 60s OTP resend cooldown and 24h daily cap with generic 200", async () => {
    const user = await prisma.user.create({
      data: {
        name: "Otp User",
        email: "cooldown@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: false,
      },
    });

    // First send succeeds and queues an email
    const first = await request(app)
      .post("/api/auth/send-otp")
      .send({ email: "cooldown@example.com" });
    expect(first.status).toBe(200);
    expect(sentOtps.length).toBe(1);

    // Immediate resend hits 60s cooldown: SAME generic 200, NO new email
    const second = await request(app)
      .post("/api/auth/send-otp")
      .send({ email: "cooldown@example.com" });
    expect(second.status).toBe(200);
    expect(second.body.message).toBe(first.body.message);
    expect(sentOtps.length).toBe(1);

    // Simulate 5 OTPs already created within the last 24h (all older than 60s)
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
    expect(capped.body.message).toBe(first.body.message);
    expect(sentOtps.length).toBe(1);
  });

  it("Fix 3: rate limits repeated requests by email with 429", async () => {
    const email = "ratelimit@example.com";
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email, password: "wrongpassword" });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("Fix 4: handles parallel wrong logins atomically without losing increments", async () => {
    const passwordHash = await bcrypt.hash("password123", 10);
    const user = await prisma.user.create({
      data: { name: "Race Login", email: "racelogin@example.com", passwordHash },
    });

    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app)
          .post("/api/auth/login")
          .send({ email: "racelogin@example.com", password: "wrong" })
      )
    );

    expect(responses.every((r) => r.status === 401)).toBe(true);
    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(dbUser.failedLoginAttempts).toBe(6);
    expect(dbUser.lockedUntil).not.toBeNull();
  });

  it("Fix 4: atomically caps parallel wrong OTP attempts at 5", async () => {
    const user = await prisma.user.create({
      data: {
        name: "Race Otp",
        email: "raceotp@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: false,
      },
    });
    const otpRecord = await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("654321", 10),
        userId: user.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post("/api/auth/verify-otp")
          .send({ email: "raceotp@example.com", otp: "000000" })
      )
    );

    expect(responses.every((r) => r.status === 400)).toBe(true);
    const updated = await prisma.emailOtp.findUnique({ where: { id: otpRecord.id } });
    expect(updated.attempts).toBe(5);
  });

  it("Fix 4: allows only ONE parallel valid OTP verification", async () => {
    const user = await prisma.user.create({
      data: {
        name: "One Otp",
        email: "oneotp@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: false,
      },
    });
    await prisma.emailOtp.create({
      data: {
        otpHash: await bcrypt.hash("246810", 10),
        userId: user.id,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/auth/verify-otp")
          .send({ email: "oneotp@example.com", otp: "246810" })
      )
    );

    const okCount = responses.filter((r) => r.status === 200).length;
    const badCount = responses.filter((r) => r.status === 400).length;
    expect(okCount).toBe(1);
    expect(badCount).toBe(4);
  });

  it("Fix 4: allows only ONE parallel password reset token consumption", async () => {
    const user = await prisma.user.create({
      data: {
        name: "One Reset",
        email: "onereset@example.com",
        passwordHash: await bcrypt.hash("oldpass123", 10),
      },
    });
    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken(rawToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/auth/reset-password")
          .send({ token: rawToken, newPassword: "newpassword123" })
      )
    );

    const okCount = responses.filter((r) => r.status === 200).length;
    const badCount = responses.filter((r) => r.status === 400).length;
    expect(okCount).toBe(1);
    expect(badCount).toBe(4);
  });

  it("Fix 5: prevents email enumeration on login (including locked account with correct password) and verify-otp", async () => {
    const passwordHash = await bcrypt.hash("password123", 10);

    await prisma.user.create({
      data: {
        name: "Locked User",
        email: "locked@example.com",
        passwordHash,
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    await prisma.user.create({
      data: {
        name: "Google Only",
        email: "googleonly@example.com",
        googleId: "g-only-1",
        passwordHash: null,
        emailVerified: true,
      },
    });

    const unknownRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "unknown@example.com", password: "password123" });
    const wrongPassRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "locked@example.com", password: "wrong" });
    const lockedCorrectRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "locked@example.com", password: "password123" });
    const googleOnlyRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "googleonly@example.com", password: "password123" });

    for (const r of [unknownRes, wrongPassRes, lockedCorrectRes, googleOnlyRes]) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: "Invalid email or password" });
    }

    // verify-otp returns identical 400 for unknown and already-verified accounts
    const otpUnknown = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "unknown@example.com", otp: "111111" });
    const otpVerified = await request(app)
      .post("/api/auth/verify-otp")
      .send({ email: "googleonly@example.com", otp: "111111" });

    expect(otpUnknown.status).toBe(400);
    expect(otpVerified.status).toBe(400);
    expect(otpUnknown.body).toEqual({ error: "Invalid or expired OTP" });
    expect(otpVerified.body).toEqual({ error: "Invalid or expired OTP" });
  });

  it("Fix 6: register keeps 409, sends OTP without blocking, and logs nothing outside development", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const res = await request(app).post("/api/auth/register").send({
      name: "New User",
      email: "newuser@example.com",
      password: "password123",
    });

    expect(res.status).toBe(201);
    expect(res.headers["set-cookie"]).toBeUndefined(); // does NOT log user in
    expect(sentOtps.length).toBe(1);
    expect(sentOtps[0].to).toBe("newuser@example.com");
    expect(sentOtps[0].otp).toMatch(/^\d{6}$/);
    expect(logSpy).not.toHaveBeenCalled();

    const dup = await request(app).post("/api/auth/register").send({
      name: "New User",
      email: "newuser@example.com",
      password: "password123",
    });
    expect(dup.status).toBe(409);

    logSpy.mockRestore();
  });

  it("Fix 7: requireVerifiedEmail returns 403 on workspace routes for unverified users", async () => {
    const unverified = await prisma.user.create({
      data: {
        name: "Unverified",
        email: "unverified@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: false,
      },
    });
    const verified = await prisma.user.create({
      data: {
        name: "Verified",
        email: "verified@example.com",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerified: true,
      },
    });

    const blocked = await request(app)
      .post("/api/workspaces")
      .set("Cookie", `token=${signToken(unverified)}`)
      .send({ name: "Blocked WS" });
    expect(blocked.status).toBe(403);

    const allowed = await request(app)
      .post("/api/workspaces")
      .set("Cookie", `token=${signToken(verified)}`)
      .send({ name: "Allowed WS" });
    expect(allowed.status).toBe(201);
  });
});
