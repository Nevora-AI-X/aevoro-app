import Link from "next/link";
import { Logo } from "@/components/logo";

const NAV = [
  { href: "/portal", label: "Dashboard" },
  { href: "/portal/reports", label: "Reports" },
  { href: "/portal/profile", label: "Profile" },
  { href: "/portal/security", label: "Security" },
];

export function SiteHeader({ showNav = true }: { showNav?: boolean }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Logo href="/portal" />
        <nav aria-label="Portal" className="flex flex-wrap items-center gap-1 text-sm">
          {showNav &&
            NAV.map((item) => (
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
