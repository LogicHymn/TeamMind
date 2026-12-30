if (!process.env.NEON_URI) {
  throw new Error("NEON_URI is not defined in .env");
}

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not defined in .env");
}

function parseTrustProxy(value) {
  if (value === undefined || value.trim() === "") {
    return 0;
  }

  // Only allow explicit non-negative integer hop counts (never "true")
  const hops = Number(value);
  if (!Number.isInteger(hops) || hops < 0) {
    throw new Error("TRUST_PROXY must be a non-negative integer hop count");
  }

  return hops;
}

const nodeEnv = process.env.NODE_ENV || "development";
const proxySecret = process.env.PROXY_SECRET?.trim() || "";

if (nodeEnv === "production" && !proxySecret) {
  throw new Error("PROXY_SECRET must be defined in production");
}

const config = {
  NODE_ENV: nodeEnv,
  NEON_URI: process.env.NEON_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:5173",
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM || "TeamMind <onboarding@resend.dev>",
  GMAIL_USER: process.env.GMAIL_USER,
  GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD
    ? process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, "")
    : undefined,
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),
  ENABLE_IP_DEBUG: process.env.ENABLE_IP_DEBUG === "true",
  PROXY_SECRET: proxySecret,
};

module.exports = config;
