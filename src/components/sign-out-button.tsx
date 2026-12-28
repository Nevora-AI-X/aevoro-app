"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);
  async function signOut() {
    setPending(true);
    const { error } = await createClient().auth.signOut();
    // Without a connection the server can't end the session, but this device must still forget it.
    if (error) await createClient().auth.signOut({ scope: "local" });
    // A full page load, so nothing personal stays in this tab's memory.
    location.assign("/login");
  }
  return (
    <button type="button" onClick={signOut} disabled={pending} className={className}>
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
