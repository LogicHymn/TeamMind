const crypto = require("crypto"); // Generating & Hashing Tokens / OTPs
const bcrypt = require("bcryptjs"); // Hashing Passwords & OTPs
const jwt = require("jsonwebtoken"); // Creating JWT Token
const { z } = require("zod"); // Validating Request Bodies
const { OAuth2Client } = require("google-auth-library"); // Verifying Google ID Token
const { prisma } = require("../config/db"); // Database Connection
const config = require("../config/config"); // Env Secrets
const { sendOtpEmail, sendPasswordResetEmail } = require("../utils/email");

const googleClient = new OAuth2Client(config.GOOGLE_CLIENT_ID);

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const RESET_TOKEN_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
const SET_PASSWORD_TOKEN_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const MAX_OTP_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_OTPS_PER_DAY = 5;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const BCRYPT_MAX_BYTES = 72;

const INVALID_CREDENTIALS_ERROR = "Invalid email or password";
const INVALID_OTP_ERROR = "Invalid or expired OTP";
const INVALID_RESET_TOKEN_ERROR = "Invalid or expired reset token";
const INVALID_SET_PASSWORD_ERROR =
  "Password setup session is invalid or expired. Please verify your email or reset your password.";

// Precomputed dummy hash for constant-time comparison when user has no usable password
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(32).toString("hex"),
  10
);

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function signAuthToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
    },
    config.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function authCookieOptions() {
  return {
    httpOnly: true, // Browser JS cannot read this cookie (protects against XSS)
    secure: process.env.NODE_ENV === "production", // HTTPS only in production
    sameSite: "lax", // CSRF protection (works first-party behind Vercel/Vite /api proxy)
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  };
}

function setPasswordCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: SET_PASSWORD_TOKEN_EXPIRY_MS,
  };
}

function formatValidationErrors(zodError) {
  return zodError.issues.map((issue) => ({
    field: issue.path[0],
    message: issue.message,
  }));
}

// bcrypt truncates silently past 72 UTF-8 bytes (emojis/non-ASCII take multiple bytes)
const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= BCRYPT_MAX_BYTES,
    "Password must be at most 72 bytes (emojis and special characters count as multiple bytes)"
  );

// Shared helper: enforces 60s resend cooldown and 24h daily cap without deleting history
async function issueOtpIfAllowed(userId, email) {
  const now = new Date();

  const latestOtp = await prisma.emailOtp.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (
    latestOtp &&
    now.getTime() - latestOtp.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS
  ) {
    return { sent: false, reason: "cooldown" };
  }

  const dailyCount = await prisma.emailOtp.count({
    where: {
      userId,
      createdAt: { gte: new Date(now.getTime() - ONE_DAY_MS) },
    },
  });

  if (dailyCount >= MAX_OTPS_PER_DAY) {
    return { sent: false, reason: "daily_cap" };
  }

  const otp = generateOtp();
  const otpHash = await bcrypt.hash(otp, 10);

  // Invalidate older unused OTPs instead of deleting (preserves cooldown & daily cap history)
  await prisma.$transaction([
    prisma.emailOtp.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    }),
    prisma.emailOtp.create({
      data: {
        otpHash,
        userId,
        expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
      },
    }),
  ]);

  // Fire-and-forget: never block response on email delivery
  sendOtpEmail(email, otp).catch((err) => {
    console.error("OTP email delivery error:", err.message);
  });

  return { sent: true };
}

// Validation Schemas
// Option B: Register accepts name + email ONLY. Password is set after OTP verification.
const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
});

// Register Function (no password stored before OTP; re-registering unverified email wipes old password & resends OTP)
async function register(req, res) {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const { name, email } = parsed.data;

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        createdAt: true,
      },
    });

    if (existingUser) {
      if (existingUser.emailVerified) {
        return res.status(409).json({
          error: "Email is already registered",
        });
      }

      // Existing unverified account: wipe any legacy passwordHash & revoke old sessions
      await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          passwordHash: null,
          tokenVersion: { increment: 1 },
        },
      });

      await issueOtpIfAllowed(existingUser.id, existingUser.email);

      return res.status(200).json({
        message: "Please verify your email with the OTP sent.",
        user: existingUser,
      });
    }

    const otp = generateOtp();
    const otpHash = await bcrypt.hash(otp, 10);

    // Create user (passwordHash null) and initial verification OTP atomically
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: null,
        emailOtps: {
          create: {
            otpHash,
            expiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        createdAt: true,
      },
    });

    // Fire-and-forget: never block register response on email delivery
    sendOtpEmail(user.email, otp).catch((err) => {
      console.error("Register OTP email delivery error:", err.message);
    });

    return res.status(201).json({
      message: "Please verify your email with the OTP sent.",
      user,
    });
  } catch (error) {
    // Handle race condition if two requests register the same email at once
    if (error.code === "P2002") {
      return res.status(409).json({
        error: "Email is already registered",
      });
    }

    console.error("Register error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

// Login Function (anti-enumeration + atomic lockout handling)
async function login(req, res) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const { email, password } = parsed.data;
    const now = new Date();

    const user = await prisma.user.findUnique({
      where: { email },
    });

    // Unknown email or no password (Google-only / pending setup): dummy compare + generic 401
    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return res.status(401).json({
        error: INVALID_CREDENTIALS_ERROR,
      });
    }

    // Locked account: reject EVEN with the correct password using the same generic 401
    if (user.lockedUntil && user.lockedUntil > now) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      return res.status(401).json({
        error: INVALID_CREDENTIALS_ERROR,
      });
    }

    // If a previous lock has expired, clear it atomically before evaluating the password
    if (user.lockedUntil && user.lockedUntil <= now) {
      await prisma.user.updateMany({
        where: {
          id: user.id,
          lockedUntil: { lte: now },
        },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      // Atomic increment prevents lost updates across concurrent requests
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
        select: { failedLoginAttempts: true },
      });

      if (updated.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        const lockCheckTime = new Date();
        await prisma.user.updateMany({
          where: {
            id: user.id,
            OR: [{ lockedUntil: null }, { lockedUntil: { lte: lockCheckTime } }],
          },
          data: {
            lockedUntil: new Date(Date.now() + LOCK_DURATION_MS),
          },
        });
      }

      return res.status(401).json({
        error: INVALID_CREDENTIALS_ERROR,
      });
    }

    // Conditionally reset attempts ONLY if the account was not locked concurrently during bcrypt
    const unlockCheckTime = new Date();
    const unlocked = await prisma.user.updateMany({
      where: {
        id: user.id,
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: unlockCheckTime } }],
      },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    if (unlocked.count !== 1) {
      return res.status(401).json({
        error: INVALID_CREDENTIALS_ERROR,
      });
    }

    const token = signAuthToken(user);
    res.cookie("token", token, authCookieOptions());

    return res.status(200).json({
      message: "Login successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// Logout Function (clears browser cookie)
function logout(req, res) {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  });

  return res.status(200).json({
    message: "Logout successful",
  });
}

// Logout From All Devices (revokes every active JWT via tokenVersion)
async function logoutAll(req, res) {
  try {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { tokenVersion: { increment: 1 } },
    });

    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });

    return res.status(200).json({
      message: "Logged out from all devices",
    });
  } catch (error) {
    console.error("Logout all error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// Get Current Logged-in User
function getMe(req, res) {
  return res.status(200).json({
    user: req.user,
  });
}

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
});

// Forgot Password Function (always returns generic 200; sends email asynchronously)
async function forgotPassword(req, res) {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const { email } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });

    const genericMessage =
      "If an account with that email exists, a password reset link has been sent.";

    if (!user || !user.passwordHash) {
      return res.status(200).json({ message: genericMessage });
    }

    // Invalidate older unused tokens for this user
    await prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);

    await prisma.passwordResetToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + RESET_TOKEN_EXPIRY_MS),
      },
    });

    // Fire-and-forget: never block response on email delivery
    sendPasswordResetEmail(email, rawToken).catch((err) => {
      console.error("Password reset email delivery error:", err.message);
    });

    return res.status(200).json({ message: genericMessage });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is required"),
  newPassword: passwordSchema,
});

// Reset Password Function (interactive transaction + conditional consume)
async function resetPassword(req, res) {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const { token, newPassword } = parsed.data;
    const tokenHash = hashToken(token);
    const now = new Date();

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= now) {
      return res.status(400).json({
        error: INVALID_RESET_TOKEN_ERROR,
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    // Consume token atomically via conditional updateMany inside an interactive transaction
    const resetCompleted = await prisma.$transaction(async (tx) => {
      const consumedAt = new Date();
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          id: resetRecord.id,
          usedAt: null,
          expiresAt: { gt: consumedAt },
        },
        data: { usedAt: consumedAt },
      });

      if (consumed.count !== 1) {
        return false;
      }

      await tx.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          emailVerified: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          tokenVersion: { increment: 1 },
        },
      });

      return true;
    });

    if (!resetCompleted) {
      return res.status(400).json({
        error: INVALID_RESET_TOKEN_ERROR,
      });
    }

    return res.status(200).json({
      message: "Password reset successful. Please log in with your new password.",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

const sendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
});

// Send Email OTP Function (60s cooldown + daily cap + generic 200 response)
async function sendOtp(req, res) {
  try {
    const parsed = sendOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const { email } = parsed.data;
    const genericMessage =
      "If an unverified account with that email exists, an OTP has been sent.";

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.emailVerified) {
      return res.status(200).json({ message: genericMessage });
    }

    await issueOtpIfAllowed(user.id, email);

    return res.status(200).json({ message: genericMessage });
  } catch (error) {
    console.error("Send OTP error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "OTP must be a 6-digit code"),
});

// Verify Email OTP Function (atomic attempt claim + wipes legacy passwordHash + issues setPasswordToken cookie)
async function verifyOtp(req, res) {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const { email, otp } = parsed.data;
    const now = new Date();

    const user = await prisma.user.findUnique({ where: { email } });

    // Return identical 400 for unknown and already-verified accounts (no enumeration)
    if (!user || user.emailVerified) {
      return res.status(400).json({
        error: INVALID_OTP_ERROR,
      });
    }

    const otpRecord = await prisma.emailOtp.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!otpRecord || otpRecord.expiresAt <= now) {
      return res.status(400).json({
        error: INVALID_OTP_ERROR,
      });
    }

    // Atomically claim one attempt ONLY while unused, unexpired, and attempts < 5
    const claimed = await prisma.emailOtp.updateMany({
      where: {
        id: otpRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: MAX_OTP_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });

    if (claimed.count !== 1) {
      return res.status(400).json({
        error: INVALID_OTP_ERROR,
      });
    }

    const isOtpValid = await bcrypt.compare(otp, otpRecord.otpHash);

    if (!isOtpValid) {
      return res.status(400).json({
        error: INVALID_OTP_ERROR,
      });
    }

    const rawSetPasswordToken = crypto.randomBytes(32).toString("hex");
    const setPasswordTokenHash = hashToken(rawSetPasswordToken);

    // Consume OTP atomically, mark email verified, wipe any pre-existing passwordHash,
    // revoke old sessions, and issue a single-use hashed set-password token
    const verified = await prisma.$transaction(async (tx) => {
      const consumedAt = new Date();
      const consumed = await tx.emailOtp.updateMany({
        where: {
          id: otpRecord.id,
          usedAt: null,
          expiresAt: { gt: consumedAt },
        },
        data: { usedAt: consumedAt },
      });

      if (consumed.count !== 1) {
        return false;
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          emailVerified: true,
          passwordHash: null,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.passwordResetToken.deleteMany({
        where: { userId: user.id, usedAt: null },
      });

      await tx.passwordResetToken.create({
        data: {
          tokenHash: setPasswordTokenHash,
          userId: user.id,
          expiresAt: new Date(consumedAt.getTime() + SET_PASSWORD_TOKEN_EXPIRY_MS),
        },
      });

      return true;
    });

    if (!verified) {
      return res.status(400).json({
        error: INVALID_OTP_ERROR,
      });
    }

    res.cookie(
      "setPasswordToken",
      rawSetPasswordToken,
      setPasswordCookieOptions()
    );

    return res.status(200).json({
      message: "Email verified successfully. Please set your password.",
      needsPassword: true,
    });
  } catch (error) {
    console.error("Verify OTP error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

const setPasswordSchema = z.object({
  password: passwordSchema,
});

// Set Password Function (Option B — consumes httpOnly setPasswordToken cookie atomically)
async function setPassword(req, res) {
  try {
    const parsed = setPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    const rawToken = req.cookies?.setPasswordToken;
    if (!rawToken || typeof rawToken !== "string") {
      return res.status(401).json({
        error: INVALID_SET_PASSWORD_ERROR,
      });
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();

    const tokenRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!tokenRecord || tokenRecord.usedAt || tokenRecord.expiresAt <= now) {
      return res.status(401).json({
        error: INVALID_SET_PASSWORD_ERROR,
      });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    const completed = await prisma.$transaction(async (tx) => {
      const consumedAt = new Date();
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          id: tokenRecord.id,
          usedAt: null,
          expiresAt: { gt: consumedAt },
        },
        data: { usedAt: consumedAt },
      });

      if (consumed.count !== 1) {
        return false;
      }

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: {
          passwordHash,
          emailVerified: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          tokenVersion: { increment: 1 },
        },
      });

      return true;
    });

    if (!completed) {
      return res.status(401).json({
        error: INVALID_SET_PASSWORD_ERROR,
      });
    }

    res.clearCookie("setPasswordToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth",
    });

    return res.status(200).json({
      message: "Password set successfully. Please log in.",
    });
  } catch (error) {
    console.error("Set password error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

const googleAuthSchema = z.object({
  idToken: z.string().trim().min(1, "Google ID token is required"),
});

// Google OAuth Login / Signup Function (looks up by googleId first; links only trusted Google domains)
async function googleAuth(req, res) {
  try {
    if (!config.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        error: "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID in .env.",
      });
    }

    const parsed = googleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: formatValidationErrors(parsed.error),
      });
    }

    let ticket;
    try {
      ticket = await googleClient.verifyIdToken({
        idToken: parsed.data.idToken,
        audience: config.GOOGLE_CLIENT_ID,
      });
    } catch {
      return res.status(401).json({
        error: "Invalid or expired Google token",
      });
    }

    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.email_verified) {
      return res.status(401).json({
        error: "Google email is not verified",
      });
    }

    const googleId = payload.sub;
    const email = payload.email.trim().toLowerCase();
    const name = payload.name?.trim() || email.split("@")[0];

    // 1. Always look up by googleId first
    let user = await prisma.user.findUnique({ where: { googleId } });

    if (!user) {
      const existingByEmail = await prisma.user.findUnique({ where: { email } });

      if (existingByEmail) {
        if (existingByEmail.googleId && existingByEmail.googleId !== googleId) {
          return res.status(409).json({
            error: "This email is already linked to a different Google account.",
          });
        }

        // Only auto-link by email for @gmail.com or verified Google Workspace (hd claim)
        const isTrustedGoogleDomain =
          email.endsWith("@gmail.com") || Boolean(payload.hd);
        if (!isTrustedGoogleDomain) {
          return res.status(403).json({
            error:
              "Cannot automatically link a Google account for this email domain. Please confirm ownership with your password or reset it first.",
          });
        }

        if (!existingByEmail.emailVerified) {
          // Account wasn't verified: clear pre-registered password, revoke sessions,
          // and delete pending OTPs / reset tokens to prevent pre-account takeover
          const [updatedUser] = await prisma.$transaction([
            prisma.user.update({
              where: { id: existingByEmail.id },
              data: {
                googleId,
                emailVerified: true,
                passwordHash: null,
                tokenVersion: { increment: 1 },
              },
            }),
            prisma.emailOtp.deleteMany({
              where: { userId: existingByEmail.id },
            }),
            prisma.passwordResetToken.deleteMany({
              where: { userId: existingByEmail.id },
            }),
          ]);
          user = updatedUser;
        } else {
          // Already-verified trusted Google account: safe to link without removing password
          user = await prisma.user.update({
            where: { id: existingByEmail.id },
            data: { googleId },
          });
        }
      } else {
        user = await prisma.user.create({
          data: {
            name,
            email,
            googleId,
            emailVerified: true,
          },
        });
      }
    }

    const token = signAuthToken(user);
    res.cookie("token", token, authCookieOptions());

    return res.status(200).json({
      message: "Google sign-in successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
      },
    });
  } catch (error) {
    console.error("Google auth error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

module.exports = {
  register,
  login,
  logout,
  logoutAll,
  getMe,
  forgotPassword,
  resetPassword,
  sendOtp,
  verifyOtp,
  setPassword,
  googleAuth,
  passwordSchema,
};
