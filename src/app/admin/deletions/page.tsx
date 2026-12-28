import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { Requests, InactiveAccounts, Holds } from "./content";

export const metadata: Metadata = { title: "Deletion requests" };

export default function DeletionsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Admin</Eyebrow>
        <PageTitle>Deletion requests</PageTitle>
        <p className="max-w-2xl text-muted">
          Customers who asked AEVORO to delete their data. The clinic has already lost access. Check the request is really
          theirs, then delete before the date shown.
        </p>
      </div>
      <Requests />
      <div className="space-y-3 pt-4">
        <h2 className="font-display text-2xl font-light">Unused accounts</h2>
        <p className="max-w-2xl text-muted">
          Accounts nobody has used for 24 months. Each gets an email, a second one a week before the end, and is deleted 30
          days after the first email unless the customer signs in.
        </p>
      </div>
      <InactiveAccounts />
      <div className="space-y-3 pt-4">
        <h2 className="font-display text-2xl font-light">Legal holds</h2>
        <p className="max-w-2xl text-muted">
          Records that must be kept for now, for example because of a complaint or an investigation. Nothing can delete them
          while the hold is active.
        </p>
      </div>
      <Holds />
    </div>
  );
}
