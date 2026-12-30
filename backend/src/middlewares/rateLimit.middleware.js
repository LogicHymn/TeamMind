const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

function getEmailKey(req) {
  const rawEmail =
    req.body && typeof req.body.email === "string" ? req.body.email : "";
  const normalized = rawEmail.trim().toLowerCase();
  return normalized || ipKeyGenerator(req.ip);
}

function createLimiter({ windowMs, limit, keyGenerator, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator,
    message: { error: message },
  });
}

const FIFTEEN_MIN_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

const TOO_MANY_REQUESTS = "Too many requests. Please try again later.";

// Login: limit by IP and by email
const loginIpLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 20,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});
const loginEmailLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 10,
  keyGenerator: getEmailKey,
  message: TOO_MANY_REQUESTS,
});

// Register: limit by IP and by email
const registerIpLimiter = createLimiter({
  windowMs: ONE_HOUR_MS,
  limit: 10,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});
const registerEmailLimiter = createLimiter({
  windowMs: ONE_HOUR_MS,
  limit: 5,
  keyGenerator: getEmailKey,
  message: TOO_MANY_REQUESTS,
});

// Forgot password: limit by IP and by email
const forgotPasswordIpLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 10,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});
const forgotPasswordEmailLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 5,
  keyGenerator: getEmailKey,
  message: TOO_MANY_REQUESTS,
});

// Reset password: limit by IP and by email (falls back to IP when email isn't sent)
const resetPasswordIpLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 15,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});
const resetPasswordEmailLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 10,
  keyGenerator: getEmailKey,
  message: TOO_MANY_REQUESTS,
});

// Set password (Option B, post-OTP): limit by IP
const setPasswordIpLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 15,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});

// Send OTP: limit by IP and by email (in addition to 60s cooldown + daily cap in controller)
const sendOtpIpLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 10,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});
const sendOtpEmailLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 5,
  keyGenerator: getEmailKey,
  message: TOO_MANY_REQUESTS,
});

// Verify OTP: limit by IP and by email
const verifyOtpIpLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 20,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  message: TOO_MANY_REQUESTS,
});
const verifyOtpEmailLimiter = createLimiter({
  windowMs: FIFTEEN_MIN_MS,
  limit: 10,
  keyGenerator: getEmailKey,
  message: TOO_MANY_REQUESTS,
});

module.exports = {
  loginLimiter: [loginIpLimiter, loginEmailLimiter],
  registerLimiter: [registerIpLimiter, registerEmailLimiter],
  forgotPasswordLimiter: [forgotPasswordIpLimiter, forgotPasswordEmailLimiter],
  resetPasswordLimiter: [resetPasswordIpLimiter, resetPasswordEmailLimiter],
  setPasswordLimiter: [setPasswordIpLimiter],
  sendOtpLimiter: [sendOtpIpLimiter, sendOtpEmailLimiter],
  verifyOtpLimiter: [verifyOtpIpLimiter, verifyOtpEmailLimiter],
};
