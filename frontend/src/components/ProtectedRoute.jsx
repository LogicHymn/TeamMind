import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas bg-tech-grid">
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface px-8 py-6 shadow-soft">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            Loading workspace
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!user.emailVerified) {
    return (
      <Navigate
        to="/verify-otp"
        replace
        state={{
          email: user.email,
          notice: "Please verify your email address to access your workspaces.",
        }}
      />
    );
  }

  return children;
}
