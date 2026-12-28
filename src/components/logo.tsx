import Link from "next/link";

/**
 * The official AEVORO wordmark, from the company's logo files (2026-12-21). The letters span
 * 1142 x 100 units. Black (#0A0A0A) on light backgrounds, white on dark ones.
 */
export function Wordmark({
  height = 15,
  className,
}: {
  height?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 1142 100"
      width={Math.round((height * 1142) / 100)}
      height={height}
      className={className}
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      <polygon points="0,100 70,0 90,0 160,100 141,100 80,12.9 19,100" />
      <rect x="200" y="0" width="130" height="16" />
      <rect x="200" y="42" width="112" height="16" />
      <rect x="200" y="84" width="130" height="16" />
      <polygon points="370,0 389,0 450,87.1 511,0 530,0 460,100 440,100" />
      <path
        fillRule="evenodd"
        d="M620,0 H690 A50,50 0 0 1 690,100 H620 A50,50 0 0 1 620,0 Z M620,16 A34,34 0 0 0 620,84 H690 A34,34 0 0 0 690,16 Z"
      />
      <rect x="780" y="0" width="16" height="100" />
      <path
        fillRule="evenodd"
        d="M780,0 H891 A29,29 0 0 1 891,58 H780 Z M796,16 H891 A13,13 0 0 1 891,42 H796 Z"
      />
      <polygon points="878,58 900,58 932,100 910,100" />
      <path
        fillRule="evenodd"
        d="M1022,0 H1092 A50,50 0 0 1 1092,100 H1022 A50,50 0 0 1 1022,0 Z M1022,16 A34,34 0 0 0 1022,84 H1092 A34,34 0 0 0 1092,16 Z"
      />
    </svg>
  );
}

/** The wordmark as a home link, as on the AEVORO website. */
export function Logo({
  href = "/",
  tone = "ink",
}: {
  href?: string;
  tone?: "ink" | "white";
}) {
  // The website at "/" is not one of the app's own pages, so it opens with a full page load.
  const Anchor = href === "/" ? "a" : Link;
  return (
    <Anchor
      href={href}
      className="inline-flex items-center py-1"
      aria-label="AEVORO home"
      style={{ color: tone === "white" ? "#FFFFFF" : "#0A0A0A" }}
    >
      <Wordmark height={15} />
    </Anchor>
  );
}
