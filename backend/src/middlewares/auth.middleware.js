const jwt = require("jsonwebtoken");
const { prisma } = require("../config/db");
const config = require("../config/config");

async function authMiddleware(req, res, next) {
  try {
    // 1. Read JWT from httpOnly cookie
    const token = req.cookies.token;

    if (!token) {
      return res.status(401).json({
        error: "Unauthorized. Please log in.",
      });
    }

    // 2. Verify token signature and expiry
    const decoded = jwt.verify(token, config.JWT_SECRET);

    // 3. Confirm user still exists and tokenVersion matches (never select passwordHash)
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        tokenVersion: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(401).json({
        error: "Unauthorized. User not found.",
      });
    }

    if (
      typeof decoded.tokenVersion !== "number" ||
      decoded.tokenVersion !== user.tokenVersion
    ) {
      return res.status(401).json({
        error: "Invalid or expired token. Please log in again.",
      });
    }

    // 4. Attach safe user fields (omit tokenVersion) and continue
    const { tokenVersion, ...safeUser } = user;
    req.user = safeUser;
    next();
  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res.status(401).json({
        error: "Invalid or expired token. Please log in again.",
      });
    }

    console.error("Auth middleware error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

module.exports = authMiddleware;
