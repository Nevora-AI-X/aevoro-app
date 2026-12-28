import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { Join } from "./content";

// The address holds the one-time link, so it is never passed on to other sites.
export const metadata: Metadata = { title: "Set up your professional account", referrer: "no-referrer" };

export default function JoinPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>For clinics</Eyebrow>
        <PageTitle>Set up your professional account</PageTitle>
      </div>
      <Join />
    </div>
  );
}
