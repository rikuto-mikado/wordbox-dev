import { useId } from "react";

/**
 * Lexflare mark — a Signal Orange prism tile carrying a bold geometric L,
 * with a four-point flare igniting above the end of its foot. Reads at 16px.
 */
export function Logo({ size = 26, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffa05a" />
          <stop offset="0.55" stopColor="#f97316" />
          <stop offset="1" stopColor="#e8550a" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill={`url(#${id}-tile)`} />
      <rect x="2.5" y="2.5" width="27" height="27" rx="7.5" fill="none" stroke="rgb(255 255 255 / 0.3)" />
      <path d="M10.5 10.5V22h11" fill="none" stroke="#1a0e05" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21 4.8l1.15 3.95L26 9.9l-3.85 1.15L21 15l-1.15-3.95L16 9.9l3.85-1.15Z" fill="#fff6e8" />
    </svg>
  );
}
