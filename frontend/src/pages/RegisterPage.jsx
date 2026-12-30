import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/Alert";
import { GoogleAuthButton } from "../components/GoogleAuthButton";
import { PasswordInput } from "../components/PasswordInput";
import { apiRequest } from "../lib/api";

export function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setSubmitting(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      await apiRequest("/api/auth/register", {
        method: "POST",
        body: { name: name.trim(), email: normalizedEmail, password },
      });

      // Register never logs users in; pass only email (never password) to /verify-otp
      navigate(`/verify-otp?email=${encodeURIComponent(normalizedEmail)}`, {
        replace: true,
        state: {
          email: normalizedEmail,
          notice: "Account created. Enter the 6-digit code sent to your email.",
        },
      });
    } catch (err) {
      setError(err.message);
      if (Array.isArray(err.details)) {
        const mapped = {};
        err.details.forEach((d) => {
          if (d.field) mapped[d.field] = d.message;
        });
        setFieldErrors(mapped);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Sign up"
      title={
        <>
          Create your{" "}
          <span className="font-serif text-[1.12em] font-normal italic text-brand">
            account
          </span>
        </>
      }
      subtitle="Verify your email once to unlock TeamSync workspaces."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <GoogleAuthButton onError={setError} text="signup_with" />

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-line" />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-subtle">
            or email
          </span>
          <div className="h-px flex-1 bg-line" />
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="name" className="mb-1.5 block text-[13px] font-medium text-navy">
              Full name
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Aarav Mehta"
              className="h-10 w-full rounded-lg border border-line bg-surface-raised px-3.5 text-[14px] text-navy placeholder:text-ink-subtle/70 outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15"
            />
            {fieldErrors.name && (
              <p className="mt-1 text-[12px] text-danger-ink">{fieldErrors.name}</p>
            )}
          </div>

          <div>
            <label htmlFor="email" className="mb-1.5 block text-[13px] font-medium text-navy">
              Work email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@team.dev"
              className="h-10 w-full rounded-lg border border-line bg-surface-raised px-3.5 text-[14px] text-navy placeholder:text-ink-subtle/70 outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-[12px] text-danger-ink">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-[13px] font-medium text-navy">
              Password
            </label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password (min. 8 characters)"
            />
            {fieldErrors.password && (
              <p className="mt-1 text-[12px] text-danger-ink">{fieldErrors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-5 text-[14px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {submitting ? "Creating account…" : "Create account"}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}
