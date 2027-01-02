import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { Reset } from "./content";

// The address holds the one-time link, so it is never passed on to other sites.
export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default function ResetPasswordPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Password reset</Eyebrow>
        <PageTitle>Choose a new password</PageTitle>
      </div>
      <Reset />
    </div>
  );
}
