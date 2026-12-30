import { createRequire } from "module";
import { describe, it, expect } from "vitest";
import request from "supertest";
import express from "express";

const require = createRequire(import.meta.url);
const { assertSafeTestDatabase } = require("./dbGuard");

function loadFreshWithEnv(envOverrides) {
  const saved = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  const modules = [
    "../src/config/config",
    "../src/middlewares/proxySecret.middleware",
  ];
  for (const m of modules) {
    delete require.cache[require.resolve(m)];
  }

  try {
    return {
      config: require("../src/config/config"),
      proxyMod: require("../src/middlewares/proxySecret.middleware"),
    };
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

describe("DB safety guard", () => {
  it("aborts when TEST_DATABASE_URL is missing", () => {
    expect(() =>
      assertSafeTestDatabase(
        "",
        "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb"
      )
    ).toThrow(/missing/i);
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

describe("PROXY_SECRET config & middleware", () => {
  const baseEnv = {
    NEON_URI: "postgresql://u:p@localhost:5432/db",
    JWT_SECRET: "unit-test-secret",
  };

  it("fails fast in production when PROXY_SECRET is missing", () => {
    expect(() =>
      loadFreshWithEnv({ ...baseEnv, NODE_ENV: "production", PROXY_SECRET: "" })
    ).toThrow(/PROXY_SECRET/);
  });

  it("allows startup in production when PROXY_SECRET is set", () => {
    const { config } = loadFreshWithEnv({
      ...baseEnv,
      NODE_ENV: "production",
      PROXY_SECRET: "super-secret-proxy-value",
    });
    expect(config.PROXY_SECRET).toBe("super-secret-proxy-value");
  });

  it("rejects missing or wrong x-proxy-secret with 403 and allows exact match", async () => {
    const { proxyMod } = loadFreshWithEnv({
      ...baseEnv,
      NODE_ENV: "production",
      PROXY_SECRET: "shared-secret-123",
    });

    const app = express();
    app.get("/", (req, res) => res.send("ok"));
    app.use("/api", proxyMod.requireProxySecret);
    app.get("/api/ping", (req, res) => res.json({ ok: true }));

    expect((await request(app).get("/")).status).toBe(200);
    expect((await request(app).get("/api/ping")).status).toBe(403);
    expect(
      (await request(app).get("/api/ping").set("x-proxy-secret", "wrong")).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get("/api/ping")
          .set("x-proxy-secret", "shared-secret-123")
      ).status
    ).toBe(200);
  });

  it("skips check in dev when PROXY_SECRET is unset", async () => {
    const { proxyMod } = loadFreshWithEnv({
      ...baseEnv,
      NODE_ENV: "development",
      PROXY_SECRET: "",
    });

    const app = express();
    app.use("/api", proxyMod.requireProxySecret);
    app.get("/api/ping", (req, res) => res.json({ ok: true }));

    expect((await request(app).get("/api/ping")).status).toBe(200);
  });
});

describe("bcrypt 72-byte UTF-8 password validation", () => {
  it("accepts 72 ASCII bytes and rejects 73 ASCII bytes or >72 UTF-8 bytes from emojis", () => {
    process.env.NEON_URI =
      process.env.NEON_URI || "postgresql://u:p@localhost:5432/db";
    process.env.JWT_SECRET = process.env.JWT_SECRET || "unit-test-secret";

    const { passwordSchema } = require("../src/controllers/auth.controller");

    expect(passwordSchema.safeParse("a".repeat(72)).success).toBe(true);
    expect(passwordSchema.safeParse("a".repeat(73)).success).toBe(false);

    // 20 fire emojis = 20 visual chars (40 UTF-16 code units), but 80 UTF-8 bytes (> 72!)
    const emojiPassword = "🔥".repeat(20);
    expect(emojiPassword.length).toBeLessThan(72);
    expect(Buffer.byteLength(emojiPassword, "utf8")).toBe(80);
    expect(passwordSchema.safeParse(emojiPassword).success).toBe(false);

    // 18 fire emojis = 72 UTF-8 bytes -> valid!
    expect(passwordSchema.safeParse("🔥".repeat(18)).success).toBe(true);
  });
});
