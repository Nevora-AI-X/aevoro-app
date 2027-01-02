import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { TreatmentList } from "./content";

export const metadata: Metadata = { title: "Treatments" };

export default function TreatmentsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Treatments</Eyebrow>
        <PageTitle>Your treatment record</PageTitle>
        <p className="max-w-2xl text-muted">
          Every treatment your clinic records, numbered for each treatment, with the photos taken before and after it.
          Records are never changed or deleted. A mistake is marked as entered in error.
        </p>
      </div>
      <TreatmentList />
    </div>
  );
}
