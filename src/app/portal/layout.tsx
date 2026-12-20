import { SiteHeader } from "@/components/site-header";

export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20 pt-8 sm:px-8 sm:pt-12">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-sm text-muted sm:px-8">
        AEVORA AI Skin Intelligence estimates visible skin appearance from photos. It is not a medical diagnosis.
      </footer>
    </>
  );
}
