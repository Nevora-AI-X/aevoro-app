import Link from "next/link";

/** The AEVORO mark (ring with an open A) and the typeset wordmark. */
export function Logo({ href = "/", tone = "ink" }: { href?: string; tone?: "ink" | "white" }) {
  const stroke = tone === "white" ? "#FFFFFF" : "#101C2C";
  return (
    <Link href={href} className="inline-flex items-center gap-3" aria-label="AEVORO home">
      <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r="13" fill="none" stroke={stroke} strokeWidth="1.6" />
        <path
          d="M8 21L15 7l7 14M11 16h8"
          fill="none"
          stroke="#168BFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className="font-display text-[18px] leading-none tracking-[0.32em] uppercase"
        style={{ color: stroke }}
      >
        Aevoro
      </span>
    </Link>
  );
}
