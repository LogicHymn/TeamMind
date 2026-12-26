const bcrypt = require("bcryptjs"); // Hashing the Password
const jwt = require("jsonwebtoken"); // Creating JWT Token
const { z } = require("zod"); // Validating the Data
const { prisma } = require("../config/db"); // Database Connection
const config = require("../config/config"); // Env Secrets

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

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

module.exports = { register, login, logout, getMe };
