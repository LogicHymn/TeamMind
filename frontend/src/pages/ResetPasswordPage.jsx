import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/Alert";
import { PasswordInput } from "../components/PasswordInput";
import { apiRequest } from "../lib/api";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const urlToken = searchParams.get("token") || "";

  const [token, setToken] = useState(urlToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!token.trim()) {
      setError("Reset token is required. Use the link from your email.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest("/api/auth/reset-password", {
        method: "POST",
        body: { token: token.trim(), newPassword },
      });
      setSuccess(
        data?.message ||
          "Password reset successful. Please log in with your new password."
      );
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="New password"
      title={
        <>
          Set a new{" "}
          <span className="font-serif text-[1.12em] font-normal italic text-brand">
            password
          </span>
        </>
      }
      subtitle="Updating your password revokes all existing sessions."
      footer={
        <>
          Ready to sign in?{" "}
          <Link to="/login" className="font-medium text-brand hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {success && (
          <Alert variant="success" title="Password updated">
            <p>{success}</p>
            <Link
              to="/login"
              className="mt-3 inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-[13px] font-medium text-white transition-colors hover:bg-brand-hover"
            >
              Continue to log in
            </Link>
          </Alert>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        {!success && (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {!urlToken && (
              <div>
                <label htmlFor="reset-token" className="mb-1.5 block text-[13px] font-medium text-navy">
                  Reset token
                </label>
                <input
                  id="reset-token"
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste the token from your email"
                  className="h-10 w-full rounded-lg border border-line bg-surface-raised px-3.5 font-mono text-[12.5px] text-navy placeholder:text-ink-subtle/70 outline-none transition-all focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15"
                />
              </div>
            )}

            <div>
              <label htmlFor="new-password" className="mb-1.5 block text-[13px] font-medium text-navy">
                New password
              </label>
              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter password (min. 8 characters)"
              />
            </div>

            <div>
              <label htmlFor="confirm-password" className="mb-1.5 block text-[13px] font-medium text-navy">
                Confirm password
              </label>
              <PasswordInput
                id="confirm-password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-5 text-[14px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {submitting ? "Updating password…" : "Update password"}
            </button>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
