import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { PrivacyContent } from "./content";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Your data</Eyebrow>
        <PageTitle>Privacy</PageTitle>
      </div>
      <PrivacyContent />
    </div>
  );
}
