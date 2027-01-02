import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { ScanContent } from "./content";

export const metadata: Metadata = { title: "New skin analysis" };

export default function ScanPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>New skin analysis</Eyebrow>
        <PageTitle>Take a skin photo</PageTitle>
        <p className="max-w-2xl text-muted">
          Each analysis is a new report and never replaces an older one.
        </p>
      </div>
      <ScanContent />
    </div>
  );
}
