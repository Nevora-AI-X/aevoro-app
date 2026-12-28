"use client";

import Link from "next/link";
import { NoticeReminder } from "@/components/notice-reminder";
import { Alert, Card } from "@/components/ui";
import { DownloadButton } from "@/components/download-button";
import { requireCustomer, requireUser, type Customer } from "@/lib/auth";
import { customerExport } from "@/lib/data-export";
import { callFunction } from "@/lib/server-functions";
import { formatDateTime } from "@/lib/format";
import { CONSENTS, type ConsentKey } from "@/lib/notice";
import { noticeAccepted } from "@/lib/notice-status";
import { createClient } from "@/lib/supabase/client";
import { ClinicSharing, type LinkedClinic } from "./clinic-form";
import { ConsentForm } from "./consent-form";
import { live } from "@/components/live";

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

type Choice = {
  id: string;
  consent_type: string;
  granted: boolean;
  notice_version: string;
  wording_version: string | null;
  wording: string | null;
  clinic_name: string | null;
  outcome: string | null;
  created_at: string;
};

// Shown for choices made before reading the notice got its own record.
const title = (type: string) => CONSENTS[type as ConsentKey]?.title ?? (type === "privacy_notice" ? "Privacy notice read" : type);

type View = { viewed_at: string; viewer: string; page: string | null };

const SHOWN = 50;

/** The customer's own copy of their data, as a JSON file. */
async function dataFile(customer: Customer) {
  const { email } = await requireUser();
  const copy = await customerExport(createClient(), customer, email);
  return new File([JSON.stringify(copy, null, 2)], `${customer.customer_code}-data.json`, { type: "application/json" });
}

async function photoFile(id: string) {
  const res = await callFunction("account", { action: "photo-file", id });
  if (!res.ok) throw new Error(`Photo ${res.status}`);
  const { link, name } = (await res.json()) as { link: string; name: string };
  const photo = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + link);
  if (!photo.ok) throw new Error(`Photo ${photo.status}`);
  return new File([await photo.blob()], name, { type: "image/jpeg" });
}

export const PrivacyContent = live(async (query) => {
  const { customer } = await requireCustomer();
  const supabase = createClient();
  const [accepted, views, { data: consents }, { data: photos }, { data: notices }, { data: clinic }] = await Promise.all([
    noticeAccepted(customer.id),
    supabase.rpc("my_record_views").limit(SHOWN + 1),
    supabase
      .from("customer_consents")
      .select("id, consent_type, granted, notice_version, wording_version, wording, clinic_name, outcome, created_at")
      .eq("customer_id", customer.id)
      .order("seq", { ascending: false }),
    supabase
      .from("assessment_images")
      .select("id, created_at")
      .eq("customer_id", customer.id)
      .eq("kind", "capture")
      .order("created_at", { ascending: false }),
    supabase.from("notice_acknowledgements").select("id, notice_version, created_at").eq("customer_id", customer.id).order("created_at", { ascending: false }),
    supabase.rpc("my_clinic").maybeSingle<LinkedClinic>(),
  ]);
  const history = (consents ?? []) as Choice[];
  // The list is newest first, so the first row of each kind is the one that counts now.
  const current = new Map<string, Choice>();
  for (const c of history) if (!current.has(c.consent_type)) current.set(c.consent_type, c);
  const agreed = Object.fromEntries([...current].map(([type, c]) => [type, c.granted]));
  const opened = (views.data ?? []) as View[];

  return (
    <div className="space-y-6">
      {query.accepted === "1" && accepted && <Alert tone="success">Thank you. Your choices are saved.</Alert>}
      {!accepted && customer.status === "active" && <NoticeReminder />}

      {customer.status === "active" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card id="clinic" className="scroll-mt-24 space-y-4">
            <h2 className="font-display text-2xl font-light">Your clinic</h2>
            <ClinicSharing linked={clinic} />
          </Card>
          <Card id="choices" className="scroll-mt-24 space-y-4">
            <h2 className="font-display text-2xl font-light">Your choices</h2>
            <ConsentForm consents={agreed} />
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Get a copy of your data</h2>
          <p className="text-muted">
            One file with your details, answers, results, consents and treatment history. It holds sensitive information,
            so keep it somewhere safe.
          </p>
          <DownloadButton
            file={() => dataFile(customer)}
            className="inline-flex min-h-12 items-center rounded-full border border-control px-6 font-medium hover:bg-white"
          >
            Download my data
          </DownloadButton>
          <div className="space-y-2">
            <h3 className="font-medium">Your photos</h3>
            {photos?.length ? (
              <ul className="max-h-60 divide-y divide-line overflow-y-auto text-sm">
                {photos.map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-3 py-2">
                    <span>{formatDateTime(p.created_at)}</span>
                    <DownloadButton file={() => photoFile(p.id)} label={`Download the photo from ${formatDateTime(p.created_at)}`} className={link}>
                      Download
                    </DownloadButton>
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
        <h2 className="font-display text-2xl font-light">History of your choices</h2>
        <p className="text-muted">Every choice, newest first, with the exact words you agreed to.</p>
        <ul className="divide-y divide-line text-sm">
          {history.map((c) => (
            <li key={c.id} className="space-y-1 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span>
                  <span className="font-medium">
                    {title(c.consent_type)}
                    {c.clinic_name && `, ${c.clinic_name}`}
                  </span>{" "}
                  <span className={c.granted ? "text-success" : "text-muted"}>
                    {c.granted
                      ? current.get(c.consent_type) === c
                        ? "Agreed, active now"
                        : "Agreed, replaced later"
                      : c.wording_version
                        ? "Withdrawn"
                        : "Not agreed"}
                  </span>
                </span>
                <span className="data text-muted">{formatDateTime(c.created_at)}</span>
              </div>
              {c.outcome && <p>Result: {c.outcome}.</p>}
              <details className="text-muted">
                <summary className="cursor-pointer text-action">Wording</summary>
                <p className="mt-1 leading-relaxed">{c.wording ?? "The wording of this older choice was not stored."}</p>
                <p className="mt-1">
                  {c.wording_version && `Wording version ${c.wording_version}. `}Privacy notice version {c.notice_version}.
                </p>
              </details>
            </li>
          ))}
          {(notices ?? []).map((n) => (
            <li key={n.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
              <span>
                <span className="font-medium">Privacy notice read</span> <span className="text-muted">version {n.notice_version}</span>
              </span>
              <span className="data text-muted">{formatDateTime(n.created_at)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-2xl font-light">More you can do</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <Link href="/portal/profile" className={link}>
              Correct your details or delete your account
            </Link>
          </li>
          <li>
            <Link href="/privacy" className={link}>
              Read the privacy notice
            </Link>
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
}, "Loading…");
