import { useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { hasGoogleClientId } from "../lib/config";
import { useAuth } from "../context/AuthContext";

export function GoogleAuthButton({ onError, text = "continue_with" }) {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [submitting, setSubmitting] = useState(false);

  async function handleSuccess(credentialResponse) {
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      onError?.("Google did not return a valid credential. Please try again.");
      return;
    }

    setSubmitting(true);
    onError?.("");
    try {
      const data = await apiRequest("/api/auth/google", {
        method: "POST",
        body: { idToken },
      });
      setUser(data.user);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      onError?.(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!hasGoogleClientId) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-line bg-surface-raised px-4 text-[13.5px] font-medium text-ink-subtle"
        >
          <GoogleIcon />
          <span>Continue with Google</span>
        </button>
        <p className="text-center font-mono text-[10.5px] leading-snug text-ink-subtle">
          Set VITE_GOOGLE_CLIENT_ID in frontend/.env to enable Google OAuth
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center">
      <div className={`flex w-full justify-center ${submitting ? "pointer-events-none opacity-60" : ""}`}>
        <GoogleLogin
          onSuccess={handleSuccess}
          onError={() => onError?.("Google sign-in was cancelled or failed. Please try again.")}
          text={text}
          shape="rectangular"
          theme="outline"
          size="large"
          width="364"
        />
      </div>
      {submitting && (
        <p className="mt-2 font-mono text-[11.5px] text-ink-muted">
          Signing in with Google…
        </p>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.61H1.26A12 12 0 0 0 0 12c0 1.93.46 3.76 1.26 5.39l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.61l4.01 3.1C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}
