const crypto = require("crypto");
const config = require("../config/config");

// Enforces that /api requests arrive through the trusted Vercel proxy.
// Active whenever PROXY_SECRET is set (required in production by config.js).
function requireProxySecret(req, res, next) {
  if (!config.PROXY_SECRET) {
    return next();
  }

  const incoming = req.headers["x-proxy-secret"];
  if (typeof incoming !== "string") {
    return res.status(403).json({
      error: "Direct origin access is forbidden.",
    });
  }

  const expectedBuf = Buffer.from(config.PROXY_SECRET, "utf8");
  const incomingBuf = Buffer.from(incoming, "utf8");

  if (
    expectedBuf.length !== incomingBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, incomingBuf)
  ) {
    return res.status(403).json({
      error: "Direct origin access is forbidden.",
    });
  }

  next();
}

module.exports = { requireProxySecret };
