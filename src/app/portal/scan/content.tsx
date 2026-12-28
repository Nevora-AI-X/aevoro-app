"use client";

import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { scanStatus } from "@/lib/assessments/send-scan";
import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { NoticeReminder } from "@/components/notice-reminder";
import { ScanFlow } from "@/components/scan-flow";
import { PHOTO_DISCLOSURE } from "@/lib/notice";
import { noticeAccepted } from "@/lib/notice-status";
import { submitScan } from "./actions";
import { live } from "@/components/live";

export const ScanContent = live(async () => {
  const { customer, profile } = await requireCustomer();
  const supabase = createClient();
  const { data: consents } = await supabase
    .from("current_consents")
    .select("consent_type, granted")
    .eq("customer_id", customer.id)
    .in("consent_type", ["image_processing", "report_storage"]);
  const agreed = (type: string) => (consents ?? []).some((c) => c.consent_type === type && c.granted);

  if (customer.status !== "active") {
    return <Alert tone="info">Your account is being deleted, so new analyses can&apos;t be started.</Alert>;
  }
  if (!(await noticeAccepted(customer.id))) return <NoticeReminder />;
  if (!agreed("image_processing")) {
    return (
      <Card className="space-y-4">
        <p>Photo processing consent is switched off, so we can&apos;t analyse a photo.</p>
        <Link href="/portal/privacy#choices" className="text-action underline-offset-4 hover:underline">
          Turn it on in your privacy choices
        </Link>
      </Card>
    );
  }
  // AI analyses are free for clients, within a monthly limit each.
  const { isDemo, allowance: left } = await scanStatus();
  if (left) {
    if (left.paused) {
      return <Alert tone="info">New skin analyses are paused for the moment. Please try again later.</Alert>;
    }
    if (left.left === 0) {
      return (
        <Card className="space-y-2">
          <p>You&apos;ve used all {left.limit} skin analyses for this month.</p>
          <p className="text-muted">You can run a new one from the 1st of next month. Your saved reports are always here.</p>
        </Card>
      );
    }
  }
  return (
    <div className="space-y-4">
      {isDemo && (
        <Alert tone="demo">
          DEMO DATA. The skin analysis engine is not connected yet, so results are made-up test numbers, not an analysis
          of your skin.
        </Alert>
      )}
      <Card className="space-y-3">
        <h2 className="font-medium">Before you take a photo</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          {PHOTO_DISCLOSURE.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Card>
      {!agreed("report_storage") && (
        <Alert tone="info">
          You chose not to save photos and reports. You can open and download this report for 24 hours, and then it is
          deleted with its photo.{" "}
          <Link href="/portal/privacy#choices" className="font-medium text-action underline underline-offset-4">
            Change this
          </Link>
        </Alert>
      )}
      {left && (
        <p className="text-sm text-muted">
          You have {left.left} of {left.limit} skin analyses left this month.
        </p>
      )}
      <ScanFlow age={profile.age_years} submit={submitScan} />
    </div>
  );
}, "Loading…");
