import type { Metadata } from "next";
import { Eyebrow, PageTitle } from "@/components/ui";
import { ConfirmForm } from "./confirm-form";
import { Expired } from "./content";

export const metadata: Metadata = { title: "Confirm your email" };

export default function ConfirmEmailPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Confirm your email</Eyebrow>
        <PageTitle>Get a new link</PageTitle>
      </div>
      <Expired />
      <ConfirmForm />
    </div>
  );
}
