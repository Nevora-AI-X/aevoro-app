import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: { default: "Clinic", template: "%s · AEVORA Clinic" } };

export default function ClinicLayout({ children }: LayoutProps<"/clinic">) {
  return (
    <>
      <SiteHeader area="clinic" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20 pt-8 sm:px-8 sm:pt-12">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-sm text-muted sm:px-8">
        Every time you open a client&apos;s record, AEVORA notes who opened it and when. Skin analysis estimates visible
        appearance from photos. It is not a medical diagnosis.
      </footer>
    </>
  );
}
