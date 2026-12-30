import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/Alert";
import { PasswordInput } from "../components/PasswordInput";
import { apiRequest } from "../lib/api";

export function SetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialEmail = location.state?.email || "";
  const initialNotice = location.state?.notice || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice] = useState(initialNotice);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/api/auth/set-password", {
        method: "POST",
        body: { password },
      });

      navigate("/login", {
        replace: true,
        state: {
          email: initialEmail,
          notice: "Password set successfully. Please log in.",
        },
      });
    } catch (err) {
      const detailMessage = Array.isArray(err.details)
        ? err.details[0]?.message
        : null;
      setError(detailMessage || err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Finish setup"
      title={
        <>
          Set your{" "}
          <span className="font-serif text-[1.12em] font-normal italic text-brand">
            password
          </span>
        </>
      }
      subtitle="Choose a strong password to complete your account."
      footer={
        <>
          Link expired?{" "}
          <Link to="/forgot-password" className="font-medium text-brand hover:underline">
            Reset password
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {notice && <Alert variant="success">{notice}</Alert>}
        {error && <Alert variant="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="setup-password" className="mb-1.5 block text-[13px] font-medium text-navy">
              Password
            </label>
            <PasswordInput
              id="setup-password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password (min. 8 characters)"
            />
          </div>

          <div>
            <label htmlFor="setup-confirm-password" className="mb-1.5 block text-[13px] font-medium text-navy">
              Confirm password
            </label>
            <PasswordInput
              id="setup-confirm-password"
              autoComplete="new-password"
              required
              minLength={8}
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
            {submitting ? "Saving password…" : "Save password & continue"}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}
