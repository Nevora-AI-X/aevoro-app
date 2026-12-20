import Link from "next/link";
import { Logo } from "@/components/logo";

const NAV = {
  portal: [
    { href: "/portal", label: "Dashboard" },
    { href: "/portal/reports", label: "Reports" },
    { href: "/portal/treatments", label: "Treatments" },
    { href: "/portal/profile", label: "Profile" },
    { href: "/portal/security", label: "Security" },
  ],
  clinic: [{ href: "/clinic", label: "Clients" }],
};

export function SiteHeader({ showNav = true, area = "portal" }: { showNav?: boolean; area?: "portal" | "clinic" }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <Logo href={area === "clinic" ? "/clinic" : "/portal"} />
          {area === "clinic" && (
            <span className="rounded-full border border-control px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              Clinic
            </span>
          )}
        </div>
        <nav aria-label={area === "clinic" ? "Clinic" : "Portal"} className="flex flex-wrap items-center gap-1 text-sm">
          {showNav &&
            NAV[area].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-full px-3 py-2 text-muted hover:bg-white hover:text-ink"
              >
                {item.label}
              </Link>
            ))}
          <form action="/auth/signout" method="post">
            <button type="submit" className="rounded-full px-3 py-2 text-muted hover:bg-white hover:text-ink">
              Sign out
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
