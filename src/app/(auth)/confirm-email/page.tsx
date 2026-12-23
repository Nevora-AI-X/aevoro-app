import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert, Eyebrow, PageTitle } from "@/components/ui";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = { title: "Confirm your email" };

async function Expired({ searchParams }: { searchParams: PageProps<"/confirm-email">["searchParams"] }) {
  const { link } = await searchParams;
  if (link !== "expired") return null;
  return (
    <Alert tone="error">
      That link was already used or is too old. If you confirmed your email before, just sign in. If not, get a new link here.
    </Alert>
  );
}

export default function ConfirmEmailPage(props: PageProps<"/confirm-email">) {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Confirm your email</Eyebrow>
        <PageTitle>Get a new link</PageTitle>
      </div>
      <Suspense>
        <Expired searchParams={props.searchParams} />
      </Suspense>
      <ConfirmForm />
    </div>
  );
}
