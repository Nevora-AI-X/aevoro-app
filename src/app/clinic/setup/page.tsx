import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { SetupContent } from "./content";

export const metadata: Metadata = { title: "Clinic sign-in" };

export default function StaffSetupPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Clinic account</Eyebrow>
        <PageTitle>Your clinic sign-in</PageTitle>
      </div>
      <SetupContent />
    </div>
  );
}
