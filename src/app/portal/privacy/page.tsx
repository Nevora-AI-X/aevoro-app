import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoticeReminder } from "@/components/notice-reminder";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { CONSENTS, type ConsentKey } from "@/lib/notice";
import { noticeAccepted } from "@/lib/notice-status";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Privacy" };

const link = "text-action underline-offset-4 hover:underline";

const PAGES: Record<string, string> = {
  record: "your record",
  compare: "your comparison",
  analysis: "a skin analysis",
  "report pdf": "a PDF report",
  coach: "your skin coach page",
  visit: "a treatment visit",
};
const pageName = (page: string | null) => (page && PAGES[page]) || (page?.startsWith("insights") ? "a skin analysis PDF" : "your record");

type View = { viewed_at: string; viewer: string; page: string | null };

const SHOWN = 50;

async function PrivacyContent({ searchParams }: { searchParams: PageProps<"/portal/privacy">["searchParams"] }) {
  const [{ customer }, params] = await Promise.all([requireCustomer(), searchParams]);
  const supabase = await createClient();
  const [accepted, views, { data: consents }, { data: photos }] = await Promise.all([
    noticeAccepted(customer.id),
    supabase.rpc("my_record_views").limit(SHOWN + 1),
    supabase
      .from("customer_consents")
      .select("id, consent_type, granted, notice_version, created_at")
      .eq("customer_id", customer.id)
      .order("seq", { ascending: false }),
    supabase
      .from("assessment_images")
      .select("id, created_at")
      .eq("customer_id", customer.id)
      .eq("kind", "capture")
      .order("created_at", { ascending: false }),
  ]);
  const opened = (views.data ?? []) as View[];

  return (
    <div className="space-y-6">
      {params.accepted === "1" && accepted && <Alert tone="success">Thank you. Your choices are saved.</Alert>}
      {!accepted && customer.status === "active" && <NoticeReminder />}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Get a copy of your data</h2>
          <p className="text-muted">
            One file with your details, answers, results, consents and treatment history. It holds sensitive information,
            so keep it somewhere safe.
          </p>
          <a
            href="/portal/privacy/data"
            download
            className="inline-flex min-h-12 items-center rounded-full border border-control px-6 font-medium hover:bg-white"
          >
            Download my data
          </a>
          <div className="space-y-2">
            <h3 className="font-medium">Your photos</h3>
            {photos?.length ? (
              <ul className="max-h-60 divide-y divide-line overflow-y-auto text-sm">
                {photos.map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-3 py-2">
                    <span>{formatDateTime(p.created_at)}</span>
                    <a href={`/portal/privacy/photos/${p.id}`} download aria-label={`Download the photo from ${formatDateTime(p.created_at)}`} className={link}>
                      Download
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No photos yet.</p>
            )}
            <p className="text-sm text-muted">
              Your PDF reports are on the{" "}
              <Link href="/portal/reports" className={link}>
                Reports page
              </Link>
              .
            </p>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Who opened your record</h2>
          <p className="text-muted">Each time a clinic or AEVORO opened your record in the app, for the last 24 months.</p>
          {views.error ? (
            <Alert tone="error">We couldn&apos;t load this list. Please refresh the page.</Alert>
          ) : opened.length ? (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto text-sm">
              {opened.slice(0, SHOWN).map((v, i) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span>
                    <span className="font-medium">{v.viewer}</span> opened {pageName(v.page)}
                  </span>
                  <span className="data text-muted">{formatDateTime(v.viewed_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nobody has opened your record.</p>
          )}
          {opened.length > SHOWN && (
            <p className="text-sm text-muted">These are the latest {SHOWN}. The full list is in your data file.</p>
          )}
        </Card>
      </div>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-light">Your consents</h2>
          <Link href="/portal/profile" className={link}>
            Change your choices
          </Link>
        </div>
        <ul className="divide-y divide-line text-sm">
          {(consents ?? []).map((c) => (
            <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
              <span>
                <span className="font-medium">{CONSENTS[c.consent_type as ConsentKey]?.title ?? c.consent_type}</span>{" "}
                <span className={c.granted ? "text-success" : "text-muted"}>{c.granted ? "Agreed" : "Not agreed"}</span>
              </span>
              <span className="data text-muted">
                {formatDate(c.created_at)} · notice {c.notice_version}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-2xl font-light">More you can do</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Link href="/portal/profile" className={link}>
              Correct your details, stop sharing with your clinic or delete your account
            </Link>
          </li>
          <li>
            <Link href="/privacy" className={link}>
              Read the privacy notice
            </Link>{" "}
            (
            <Link href="/privacy/ms" lang="ms" className={link}>
              Bahasa Malaysia
            </Link>
            )
          </li>
          <li>
            <Link href="/privacy#questions" className={link}>
              Common privacy questions
            </Link>
          </li>
        </ul>
      </Card>
    </div>
  );
}

export default function PrivacyPage(props: PageProps<"/portal/privacy">) {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Your data</Eyebrow>
        <PageTitle>Privacy</PageTitle>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <PrivacyContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
