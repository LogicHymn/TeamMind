import { Link } from "react-router-dom";
import { Brand } from "./Brand";
import { useAuth } from "../context/AuthContext";

export function Navbar() {
  const { user, loading } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <div className="flex items-center gap-8">
          <Brand />
          <nav className="hidden items-center gap-6 text-[13.5px] font-medium text-ink-muted md:flex">
            <a href="#features" className="transition-colors hover:text-navy">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-navy">
              How it works
            </a>
            <a href="#guarantees" className="transition-colors hover:text-navy">
              Security
            </a>
            <a href="#faq" className="transition-colors hover:text-navy">
              FAQ
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {loading ? (
            <span className="h-9 w-24 animate-pulse rounded-lg bg-canvas-deep" />
          ) : user ? (
            <Link
              to={user.emailVerified ? "/dashboard" : "/verify-otp"}
              state={user.emailVerified ? undefined : { email: user.email }}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-brand-hover"
            >
              {user.emailVerified ? "Dashboard" : "Verify email"}
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex h-9 items-center justify-center rounded-lg px-3.5 text-[13.5px] font-medium text-ink transition-colors hover:bg-canvas hover:text-navy"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-[13.5px] font-medium text-white shadow-soft transition-colors hover:bg-brand-hover"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
