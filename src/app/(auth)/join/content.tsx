"use client";

import { Alert, Card } from "@/components/ui";
import { JoinForm } from "./join-form";
import { callFunction } from "@/lib/server-functions";
import { live } from "@/components/live";

type Invite = { full_name: string; email: string; clinic_name: string };

export const Join = live(async () => {
  // The one-time token stands after "#", a part of the address that browsers never send to a server.
  const token = location.hash.slice(1);
  const res = await callFunction("account", { action: "invite", token });
  if (!res.ok && res.status !== 404) throw new Error(`Invitation ${res.status}`);
  const invite = res.ok ? ((await res.json()) as Invite) : null;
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
}, "Checking your link…");
