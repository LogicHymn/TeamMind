const crypto = require("crypto"); // Generating & Hashing Reset Token
const bcrypt = require("bcryptjs"); // Hashing the Password
const jwt = require("jsonwebtoken"); // Creating JWT Token
const { z } = require("zod"); // Validating the Data
const { OAuth2Client } = require("google-auth-library"); // Verifying Google ID Token
const { prisma } = require("../config/db"); // Database Connection
const config = require("../config/config"); // Env Secrets

const googleClient = new OAuth2Client(config.GOOGLE_CLIENT_ID);

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const RESET_TOKEN_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const MAX_OTP_ATTEMPTS = 5;

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

// Validation Schema
const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

// Register Function
async function register(req, res) {
  try {
    // 1. Validate request body
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const { name, email, password } = parsed.data;

    // 2. Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return res.status(409).json({
        error: "Email is already registered",
      });
    }

    // 3. Hash the password (never store plain password)
    const passwordHash = await bcrypt.hash(password, 10);

    // 4. Save user in Neon DB (select only safe fields — never return passwordHash)
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        createdAt: true,
      },
    });

    return res.status(201).json({
      message: "User registered successfully",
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

// Login Validation Schema
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

// Login Function
async function login(req, res) {
  try {
    // 1. Validate request body
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const { email, password } = parsed.data;

    // 2. Find user by email
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({
        error: "Invalid email or password",
      });
    }

    // 3. Google-only user has no password set
    if (!user.passwordHash) {
      return res.status(400).json({
        error: "This account uses Google sign-in. Please continue with Google.",
      });
    }

    // 4. Check if account is temporarily locked
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const minutesLeft = Math.ceil((user.lockedUntil - now) / (60 * 1000));
      return res.status(423).json({
        error: `Account is locked. Try again in ${minutesLeft} minute(s).`,
      });
    }

    // 5. Compare password with stored hash
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      // If a previous lock has expired, restart count from 1
      const lockExpired = user.lockedUntil && user.lockedUntil <= now;
      const attempts = lockExpired ? 1 : user.failedLoginAttempts + 1;
      const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil: shouldLock
            ? new Date(Date.now() + LOCK_DURATION_MS)
            : null,
        },
      });

      if (shouldLock) {
        return res.status(423).json({
          error: "Too many failed attempts. Account locked for 15 minutes.",
        });
      }

      return res.status(401).json({
        error: "Invalid email or password",
      });
    }

    // 6. Reset failed attempts on successful login
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    }

    // 7. Create JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      config.JWT_SECRET,
      { expiresIn: "7d" }
    );

    // 8. Store JWT in httpOnly cookie
    res.cookie("token", token, {
      httpOnly: true, // Browser JS cannot read this cookie (protects against XSS)
      secure: process.env.NODE_ENV === "production", // HTTPS only in production
      sameSite: "lax", // Basic CSRF protection
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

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

// Logout Function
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

// Get Current Logged-in User
function getMe(req, res) {
  return res.status(200).json({
    user: req.user,
  });
}

// Forgot Password Validation Schema
const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
});

// Forgot Password Function
async function forgotPassword(req, res) {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const { email } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });

    // Always return the same message (so attackers can't check which emails exist)
    const genericMessage =
      "If an account with that email exists, a password reset token has been sent.";

    if (!user || !user.passwordHash) {
      return res.status(200).json({ message: genericMessage });
    }

    // Delete older unused tokens for this user
    await prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    // Generate random token, store only its SHA-256 hash in DB
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);

    await prisma.passwordResetToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + RESET_TOKEN_EXPIRY_MS),
      },
    });

    // Dev only: print plain token in terminal (email sending will be added later)
    console.log(`[DEV] Password reset token for ${email}: ${rawToken}`);

    return res.status(200).json({ message: genericMessage });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// Reset Password Validation Schema
const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is required"),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

// Reset Password Function
async function resetPassword(req, res) {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const { token, newPassword } = parsed.data;
    const tokenHash = hashToken(token);

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt ||
      resetRecord.expiresAt <= new Date()
    ) {
      return res.status(400).json({
        error: "Invalid or expired reset token",
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    // Update password, unlock account, and mark token used atomically
    await prisma.$transaction([
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
    ]);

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

// Send OTP Validation Schema
const sendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
});

// Send Email OTP Function
async function sendOtp(req, res) {
  try {
    const parsed = sendOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const { email } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });

    const genericMessage =
      "If an unverified account with that email exists, an OTP has been sent.";

    if (!user || user.emailVerified) {
      return res.status(200).json({ message: genericMessage });
    }

    // Delete older unused OTPs for this user
    await prisma.emailOtp.deleteMany({
      where: { userId: user.id, usedAt: null },
    });

    // Generate cryptographically secure 6-digit OTP and hash it with bcrypt
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = await bcrypt.hash(otp, 10);

    await prisma.emailOtp.create({
      data: {
        otpHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
      },
    });

    // Dev only: print OTP in terminal (email sending will be added later)
    console.log(`[DEV] Email OTP for ${email}: ${otp}`);

    return res.status(200).json({ message: genericMessage });
  } catch (error) {
    console.error("Send OTP error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// Verify OTP Validation Schema
const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "OTP must be a 6-digit code"),
});

// Verify Email OTP Function
async function verifyOtp(req, res) {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    const { email, otp } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return res.status(400).json({
        error: "Invalid or expired OTP",
      });
    }

    if (user.emailVerified) {
      return res.status(200).json({
        message: "Email is already verified",
      });
    }

    const otpRecord = await prisma.emailOtp.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!otpRecord || otpRecord.expiresAt <= new Date()) {
      return res.status(400).json({
        error: "Invalid or expired OTP",
      });
    }

    if (otpRecord.attempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({
        error: "Too many failed attempts. Please request a new OTP.",
      });
    }

    const isOtpValid = await bcrypt.compare(otp, otpRecord.otpHash);

    if (!isOtpValid) {
      const attempts = otpRecord.attempts + 1;
      await prisma.emailOtp.update({
        where: { id: otpRecord.id },
        data: { attempts },
      });

      if (attempts >= MAX_OTP_ATTEMPTS) {
        return res.status(429).json({
          error: "Too many failed attempts. Please request a new OTP.",
        });
      }

      return res.status(400).json({
        error: "Invalid or expired OTP",
      });
    }

    // Mark email verified and OTP used atomically
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: true },
      }),
      prisma.emailOtp.update({
        where: { id: otpRecord.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return res.status(200).json({
      message: "Email verified successfully",
    });
  } catch (error) {
    console.error("Verify OTP error:", error);
    return res.status(500).json({
      error: "Internal server error",
    });
  }
}

// Google OAuth Validation Schema
const googleAuthSchema = z.object({
  idToken: z.string().trim().min(1, "Google ID token is required"),
});

// Google OAuth Login / Signup Function (same email = 1 account)
async function googleAuth(req, res) {
  try {
    if (!config.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        error: "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID in .env.",
      });
    }

    // 1. Validate request body
    const parsed = googleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path[0],
          message: issue.message,
        })),
      });
    }

    // 2. Verify Google ID token with Google's public keys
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

    // 3. Find existing user by googleId OR email (account linking)
    let user = await prisma.user.findUnique({ where: { googleId } });

    if (!user) {
      const existingByEmail = await prisma.user.findUnique({ where: { email } });

      if (existingByEmail) {
        // Prevent hijacking if linked to a different Google account
        if (existingByEmail.googleId && existingByEmail.googleId !== googleId) {
          return res.status(409).json({
            error: "This email is already linked to a different Google account.",
          });
        }

        // Link Google account to existing email/password account
        user = await prisma.user.update({
          where: { id: existingByEmail.id },
          data: {
            googleId,
            emailVerified: true,
          },
        });
      } else {
        // Create brand-new Google user (passwordHash stays null)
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

    // 4. Create same JWT token and httpOnly cookie as normal login
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      config.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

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
  getMe,
  forgotPassword,
  resetPassword,
  sendOtp,
  verifyOtp,
  googleAuth,
};
