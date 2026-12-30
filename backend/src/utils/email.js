const nodemailer = require("nodemailer");
const { Resend } = require("resend");
const config = require("../config/config");

const gmailTransporter =
  config.GMAIL_USER && config.GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: config.GMAIL_USER,
          pass: config.GMAIL_APP_PASSWORD,
        },
      })
    : null;

const resendClient = config.RESEND_API_KEY
  ? new Resend(config.RESEND_API_KEY)
  : null;

function isDevelopment() {
  return process.env.NODE_ENV === "development";
}

async function sendEmail({ to, subject, html, text }) {
  // Prefer Gmail SMTP when configured (works for any recipient in local dev without a domain)
  if (gmailTransporter) {
    const info = await gmailTransporter.sendMail({
      from: `TeamMind <${config.GMAIL_USER}>`,
      to,
      subject,
      html,
      text,
    });
    return { provider: "gmail", id: info.messageId };
  }

  // Fallback to Resend HTTP API (recommended for production with a verified domain)
  if (resendClient) {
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

    return { provider: "resend", id: result.data?.id };
  }

  console.warn(
    `[EMAIL] No email provider configured (set GMAIL_USER/GMAIL_APP_PASSWORD or RESEND_API_KEY) — skipped email to ${to}`
  );
  return { skipped: true };
}

async function sendOtpEmail(to, otp) {
  if (isDevelopment()) {
    console.log(`[DEV] Email OTP for ${to}: ${otp}`);
  }

  return sendEmail({
    to,
    subject: "Verify your TeamMind email",
    text: `Your TeamMind verification code is ${otp}. It expires in 10 minutes.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f1f3d; border: 1px solid #d5d9df; border-radius: 12px;">
        <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; margin: 0 0 8px;">TeamMind Verification</p>
        <h2 style="font-size: 22px; margin: 0 0 12px;">Verify your email address</h2>
        <p style="font-size: 14px; color: #526074; line-height: 1.5; margin: 0 0 20px;">Use the 6-digit verification code below to confirm your account. It expires in 10 minutes.</p>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.25em; background: #f2f3f5; border: 1px solid #d5d9df; border-radius: 8px; padding: 14px 20px; text-align: center; color: #0f1f3d;">${otp}</div>
        <p style="font-size: 12px; color: #788496; margin: 20px 0 0;">If you didn't request this code, you can safely ignore this email.</p>
      </div>
    `,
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
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f1f3d; border: 1px solid #d5d9df; border-radius: 12px;">
        <p style="font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; margin: 0 0 8px;">TeamMind Security</p>
        <h2 style="font-size: 22px; margin: 0 0 12px;">Reset your password</h2>
        <p style="font-size: 14px; color: #526074; line-height: 1.5; margin: 0 0 20px;">Click the button below to choose a new password. This single-use link expires in 15 minutes.</p>
        <a href="${resetUrl}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 10px 20px; border-radius: 8px;">Reset password</a>
        <p style="font-size: 12px; color: #788496; margin: 20px 0 0; word-break: break-all;">Or copy this link: ${resetUrl}</p>
      </div>
    `,
  });
}

module.exports = { sendOtpEmail, sendPasswordResetEmail };
