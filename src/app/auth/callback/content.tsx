"use client";

import { redirect } from "next/navigation";
import { live } from "@/components/live";
import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/validation";

let exchange: ReturnType<typeof trade> | undefined;
const trade = (code: string) => createClient().auth.exchangeCodeForSession(code);

/** Finishes email confirmation and password-reset links (PKCE code exchange). */
export const Callback = live(async (query) => {
  const next = safeNext(query.next);
  if (query.code) {
    // The code works once, so a page that loads twice must not send it twice.
    exchange ??= trade(query.code);
    const { error } = await exchange;
    if (!error) redirect(next);
  }
  // Supabase says so when the link was already used or is too old; then nothing was confirmed.
  // Otherwise the link was good but opened in another browser, so a sign-up confirmation still counts.
  const refused = !query.code || query.error !== undefined;
  redirect(next === "/reset-password" ? "/forgot-password" : refused ? "/confirm-email?link=expired" : "/login?confirmed=1");
}, "Checking your link…");
