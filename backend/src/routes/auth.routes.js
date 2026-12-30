const express = require("express");
const {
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
} = require("../controllers/auth.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  setPasswordLimiter,
  sendOtpLimiter,
  verifyOtpLimiter,
} = require("../middlewares/rateLimit.middleware");

const router = express.Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);
router.post("/logout", logout);
router.post("/logout-all", authMiddleware, logoutAll);
router.get("/me", authMiddleware, getMe);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);
router.post("/set-password", setPasswordLimiter, setPassword);
router.post("/send-otp", sendOtpLimiter, sendOtp);
router.post("/verify-otp", verifyOtpLimiter, verifyOtp);
router.post("/google", googleAuth);

module.exports = router;
