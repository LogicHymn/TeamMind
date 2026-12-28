const { Resend } = require("resend");
const config = require("../config/config");

const resendClient = config.RESEND_API_KEY
  ? new Resend(config.RESEND_API_KEY)
  : null;

function isDevelopment() {
  return process.env.NODE_ENV === "development";
}

async function sendEmail({ to, subject, html, text }) {
  if (!resendClient) {
    console.warn(`[EMAIL] RESEND_API_KEY not set — skipped email to ${to}`);
    return { skipped: true };
  }

  const result = await resendClient.emails.send({
    from: config.EMAIL_FROM,
    to,
    subject,
    html,
    text,
  });

  if (result.error) {
    throw new Error(result.error.message || "Resend email delivery failed");
  }

  return result;
}

async function sendOtpEmail(to, otp) {
  if (isDevelopment()) {
    console.log(`[DEV] Email OTP for ${to}: ${otp}`);
  }

  return sendEmail({
    to,
    subject: "Verify your TeamMind email",
    text: `Your TeamMind verification code is ${otp}. It expires in 10 minutes.`,
    html: `<p>Your TeamMind verification code is:</p><h2>${otp}</h2><p>This code expires in 10 minutes.</p>`,
  });
}

async function sendPasswordResetEmail(to, rawToken) {
  const resetUrl = `${config.CLIENT_URL}/reset-password?token=${encodeURIComponent(
    rawToken
  )}`;

  if (isDevelopment()) {
    console.log(`[DEV] Password reset token for ${to}: ${rawToken}`);
    console.log(`[DEV] Password reset link for ${to}: ${resetUrl}`);
  }

  return sendEmail({
    to,
    subject: "Reset your TeamMind password",
    text: `Reset your TeamMind password using this link (expires in 15 minutes): ${resetUrl}`,
    html: `<p>Click the link below to reset your TeamMind password (expires in 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
  });
}

module.exports = { sendOtpEmail, sendPasswordResetEmail };
