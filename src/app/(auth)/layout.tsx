import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <Logo />
        <Link href="/" className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline">
          Back to website
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pb-16 pt-6 sm:px-8 sm:pt-12">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-sm text-muted sm:px-8">
        <Link href="/privacy" className="underline underline-offset-4 hover:text-ink">
          Privacy notice
        </Link>
        <span className="mx-2" aria-hidden="true">·</span>
        AEVORO AI Skin Intelligence estimates visible skin appearance from photos. It is not a medical diagnosis.
      </footer>
    </div>
  );
}
