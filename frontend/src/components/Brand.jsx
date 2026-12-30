import { Link } from "react-router-dom";

export function Brand({ to = "/", className = "" }) {
  return (
    <Link
      to={to}
      className={`group inline-flex items-center gap-2 text-navy transition-opacity hover:opacity-80 ${className}`}
    >
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-navy text-white">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M4 6.5H20M12 6.5V19"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="17.5" cy="15.5" r="2.6" fill="#60a5fa" />
        </svg>
      </span>
      <span className="text-[16px] font-semibold tracking-[-0.025em] text-navy">
        TeamMind
      </span>
    </Link>
  );
}
