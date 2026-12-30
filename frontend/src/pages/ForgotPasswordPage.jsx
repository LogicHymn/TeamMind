import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/Alert";
import { apiRequest } from "../lib/api";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmittedMessage("");
    setSubmitting(true);

    try {
      const data = await apiRequest("/api/auth/forgot-password", {
        method: "POST",
        body: { email: email.trim().toLowerCase() },
      });
      setSubmittedMessage(
        data?.message ||
          "If an account with that email exists, a password reset link has been sent."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Recovery"
      title={
        <>
          Reset your{" "}
          <span className="font-serif text-[1.12em] font-normal italic text-brand">
            password
          </span>
        </>
      }
      subtitle="Enter your email to receive a single-use reset link."
      footer={
        <>
          Remembered it?{" "}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Back to log in
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {submittedMessage && (
          <Alert variant="success" title="Check your inbox">
            {submittedMessage}
          </Alert>
        )}
        {error && <Alert variant="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="forgot-email" className="mb-1.5 block text-[13px] font-medium text-navy">
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@team.dev"
              className="h-10 w-full rounded-lg border border-line bg-surface-raised px-3.5 text-[14px] text-navy placeholder:text-ink-subtle/70 outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-5 text-[14px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {submitting ? "Sending link…" : "Send reset link"}
          </button>
        </form>

        <p className="text-center font-mono text-[11px] text-ink-subtle">
          Have a token?{" "}
          <Link to="/reset-password" className="text-brand hover:underline">
            Reset directly →
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
