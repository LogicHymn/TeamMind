import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/Alert";
import { OtpInput } from "../components/OtpInput";
import { apiRequest } from "../lib/api";
import { useAuth } from "../context/AuthContext";

const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyOtpPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, refreshUser } = useAuth();

  const initialEmail =
    location.state?.email || searchParams.get("email") || user?.email || "";
  const initialNotice = location.state?.notice || "";

  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialEmail ? RESEND_COOLDOWN_SECONDS : 0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleVerify(e) {
    e.preventDefault();
    setError("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setVerifying(true);
    try {
      const data = await apiRequest("/api/auth/verify-otp", {
        method: "POST",
        body: { email: normalizedEmail, otp },
      });

      if (data?.needsPassword) {
        navigate("/set-password", {
          replace: true,
          state: {
            email: normalizedEmail,
            notice: "Email verified. Choose a password to finish setting up your account.",
          },
        });
        return;
      }

      if (user) {
        const refreshed = await refreshUser();
        if (refreshed?.emailVerified) {
          navigate("/dashboard", { replace: true });
          return;
        }
      }

      navigate("/login", {
        replace: true,
        state: {
          email: normalizedEmail,
          notice: "Email verified successfully. Please log in to continue.",
        },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    setError("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Enter your email address first to request a new code.");
      return;
    }

    setResending(true);
    try {
      const data = await apiRequest("/api/auth/send-otp", {
        method: "POST",
        body: { email: normalizedEmail },
      });
      setNotice(
        data?.message ||
          "If an unverified account with that email exists, a new code has been sent."
      );
      setOtp("");
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err.message);
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Email verification"
      title={
        <>
          Verify your{" "}
          <span className="font-serif text-[1.12em] font-normal italic text-brand">
            email
          </span>
        </>
      }
      subtitle="Enter the 6-digit OTP to confirm your address."
      footer={
        <>
          Back to{" "}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {notice && <Alert variant="success">{notice}</Alert>}
        {error && <Alert variant="error">{error}</Alert>}

        <form onSubmit={handleVerify} className="space-y-4" noValidate>
          <div>
            <label htmlFor="verify-email" className="mb-1.5 block text-[13px] font-medium text-navy">
              Email address
            </label>
            <input
              id="verify-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@team.dev"
              className="h-10 w-full rounded-lg border border-line bg-surface-raised px-3.5 text-[14px] text-navy placeholder:text-ink-subtle/70 outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15"
            />
          </div>

          <div>
            <label className="mb-2 block text-[13px] font-medium text-navy">
              6-digit verification code
            </label>
            <OtpInput value={otp} onChange={setOtp} disabled={verifying} />
            <p className="mt-2 font-mono text-[11px] text-ink-subtle">
              Expires in 10 min · Dev mode prints OTP to backend console
            </p>
          </div>

          <button
            type="submit"
            disabled={verifying || otp.length !== 6}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-5 text-[14px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {verifying ? "Verifying…" : "Verify email"}
          </button>
        </form>

        <div className="flex items-center justify-between border-t border-line pt-4 text-[13px]">
          <span className="text-ink-muted">Didn’t receive a code?</span>
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || cooldown > 0}
            className="font-mono text-[12px] font-medium text-brand hover:underline disabled:text-ink-subtle disabled:no-underline"
          >
            {resending
              ? "Sending…"
              : cooldown > 0
                ? `Resend in ${cooldown}s`
                : "Resend OTP"}
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
