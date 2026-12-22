import type { Metadata } from "next";
import { Suspense } from "react";
import { Eyebrow, PageTitle } from "@/components/ui";
import { getClaims } from "@/lib/auth";
import { ExpiredLink, ResetForm } from "./reset-form";

// The address holds the one-time link, so it is never passed on to other sites.
export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

async function Reset({ searchParams }: { searchParams: PageProps<"/reset-password">["searchParams"] }) {
  const { token_hash: token } = await searchParams;
  const tokenHash = typeof token === "string" ? token : "";
  // Without a token the visitor must already be signed in, as after /auth/callback.
  if (!tokenHash && !(await getClaims())) return <ExpiredLink />;
  return <ResetForm tokenHash={tokenHash} />;
}

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>Password reset</Eyebrow>
        <PageTitle>Choose a new password</PageTitle>
      </div>
      <Suspense fallback={<p className="text-muted">Checking your link…</p>}>
        <Reset searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
