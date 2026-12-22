import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert, Card, Eyebrow, PageTitle } from "@/components/ui";
import { hashInviteToken } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";
import { JoinForm } from "./join-form";

// The address holds the one-time link, so it is never passed on to other sites.
export const metadata: Metadata = { title: "Set up your professional account", referrer: "no-referrer" };

async function Join({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  const hash = hashInviteToken(token);
  const { data: invite } = hash
    ? await createAdminClient()
        .rpc("open_clinic_invite", { p_token_hash: hash })
        .maybeSingle<{ full_name: string; email: string; clinic_name: string }>()
    : { data: null };
  if (!invite) {
    return (
      <Alert tone="error">
        This link is no longer valid. It may have been used already, replaced or expired. Please ask AEVORO for a new one.
      </Alert>
    );
  }
  return (
    <Card className="space-y-5">
      <p>
        Welcome, {invite.full_name}. This account is for your work at <strong className="font-medium">{invite.clinic_name}</strong>. Next,
        you&apos;ll set up an authenticator app on your phone, because clinic accounts open client records.
      </p>
      <JoinForm token={token} email={invite.email} />
    </Card>
  );
}

export default function JoinPage(props: PageProps<"/join/[token]">) {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Eyebrow>For clinics</Eyebrow>
        <PageTitle>Set up your professional account</PageTitle>
      </div>
      <Suspense fallback={<p className="text-muted">Checking your link…</p>}>
        <Join params={props.params} />
      </Suspense>
    </div>
  );
}
