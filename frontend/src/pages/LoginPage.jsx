import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/Alert";
import { GoogleAuthButton } from "../components/GoogleAuthButton";
import { PasswordInput } from "../components/PasswordInput";
import { apiRequest } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useAuth();

  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const data = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email: normalizedEmail, password },
      });

      setUser(data.user);

      if (!data.user?.emailVerified) {
        navigate(`/verify-otp?email=${encodeURIComponent(data.user.email)}`, {
          replace: true,
          state: {
            email: data.user.email,
            notice: "Please verify your email address before opening your workspaces.",
          },
        });
        return;
      }

      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Sign in"
      title={
        <>
          Welcome{" "}
          <span className="font-serif text-[1.12em] font-normal italic text-brand">
            back
          </span>
        </>
      }
      subtitle="Access your TeamSync workspaces and member roles."
      footer={
        <>
          Don’t have an account?{" "}
          <Link to="/register" className="font-medium text-brand hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <GoogleAuthButton onError={setError} text="continue_with" />

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-line" />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-subtle">
            or email
          </span>
          <div className="h-px flex-1 bg-line" />
        </div>

        {notice && <Alert variant="success">{notice}</Alert>}
        {error && <Alert variant="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-[13px] font-medium text-navy">
              Email address
            </label>
            <input
              id="login-email"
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
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="login-password" className="text-[13px] font-medium text-navy">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-[12px] font-medium text-brand hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-5 text-[14px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {submitting ? "Signing in…" : "Log in"}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}
