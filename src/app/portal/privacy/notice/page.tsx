import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { noticeAccepted } from "@/lib/notice-status";
import { NOTICE_VERSION } from "@/lib/options";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "New privacy notice" };

const link = "text-action underline underline-offset-4";

const CHANGES = [
  "Your data is stored in Ohio, United States. The first notice said Singapore, which was wrong. We ask for your consent to this separately.",
  "Saving your photos and reports is now a choice of its own. Without it you still get your report, for 24 hours.",
  "When you link a clinic, you choose what it can see.",
  "It lists every company that handles your data and how long we keep each kind.",
  "Your Privacy page shows every choice you made, with its wording, date and time.",
];

async function Accept() {
  const { customer } = await requireCustomer();
  if (await noticeAccepted(customer.id)) redirect("/portal/privacy");
  return <AcceptForm />;
}

export default function NewNoticePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-3">
        <Eyebrow>Version {NOTICE_VERSION}</Eyebrow>
        <PageTitle>Our new privacy notice</PageTitle>
      </div>
      <Card className="space-y-5">
        <h2 className="font-display text-2xl font-light">What changed</h2>
        <ul className="list-disc space-y-2 pl-5">
          {CHANGES.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p>
          <Link href="/privacy" target="_blank" className={link}>
            Read the full notice
          </Link>
        </p>
      </Card>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Accept />
      </Suspense>
      <p className="text-sm text-muted">
        If you don&apos;t agree, you can&apos;t start a new analysis. Your saved reports stay open to you, and you can{" "}
        <Link href="/portal/privacy" className={link}>
          download your data
        </Link>{" "}
        or{" "}
        <Link href="/portal/profile" className={link}>
          ask us to delete your account
        </Link>
        .
      </p>
    </div>
  );
}
