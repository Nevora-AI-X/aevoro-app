import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: { default: "Clinics", template: "%s · AEVORO Admin" } };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <SiteHeader area="admin" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20 pt-8 sm:px-8 sm:pt-12">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-sm text-muted sm:px-8">
        Only AEVORO&apos;s administrator can open this area. Every change made here is recorded.
      </footer>
    </>
  );
}
