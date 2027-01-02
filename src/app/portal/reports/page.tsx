import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Eyebrow, PageTitle } from "@/components/ui";
import { ReportList } from "./content";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Report history</Eyebrow>
        <PageTitle>Your reports</PageTitle>
        <p className="max-w-2xl text-muted">
          Every skin analysis has its own report. Reports keep the name and age from the day they were made, and are never
          replaced.
        </p>
      </div>
      <Alert tone="info">Each PDF has a fingerprint, so anyone can check it hasn&apos;t been changed since it was made.</Alert>
      <Link href="/portal/compare" className="inline-block text-action underline-offset-4 hover:underline">
        Compare two analyses
      </Link>
      <ReportList />
    </div>
  );
}
