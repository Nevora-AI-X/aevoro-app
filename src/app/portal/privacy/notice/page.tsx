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

const CHANGES = {
  en: [
    "Your data is stored and processed in the United States. The older notice said Singapore, which was wrong. We now ask for your consent to this separately.",
    "It lists every company that handles your data.",
    "It says how long we keep each kind of data, and what happens to accounts nobody uses.",
    "You can download your data and see who opened your record.",
  ],
  ms: [
    "Data anda disimpan dan diproses di Amerika Syarikat. Notis lama menyatakan Singapura, dan itu tidak betul. Kami kini meminta persetujuan anda untuk perkara ini secara berasingan.",
    "Notis ini menyenaraikan setiap syarikat yang mengendalikan data anda.",
    "Notis ini menyatakan tempoh penyimpanan setiap jenis data dan apa yang berlaku kepada akaun yang tidak digunakan.",
    "Anda boleh memuat turun data anda dan melihat siapa yang membuka rekod anda.",
  ],
};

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
          {CHANGES.en.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div lang="ms" className="space-y-2 text-sm text-muted">
          <p className="font-medium">Bahasa Malaysia</p>
          <ul className="list-disc space-y-1 pl-5">
            {CHANGES.ms.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
        <p>
          <Link href="/privacy" target="_blank" className={link}>
            Read the full notice
          </Link>{" "}
          ·{" "}
          <Link href="/privacy/ms" target="_blank" lang="ms" className={link}>
            Baca notis penuh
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
