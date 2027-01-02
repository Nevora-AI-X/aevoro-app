import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { CustomerCompare } from "./content";

export const metadata: Metadata = { title: "Compare analyses" };

export default function ComparePage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Progress</Eyebrow>
        <PageTitle>Compare two analyses</PageTitle>
        <p className="max-w-2xl text-muted">
          See two of your skin analyses side by side, for example before and after a treatment. A change is shown
          only when both photos were taken in similar conditions.
        </p>
      </div>
      <CustomerCompare />
    </div>
  );
}
