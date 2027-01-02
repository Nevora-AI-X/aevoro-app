"use client";

import { getClaims } from "@/lib/auth";
import { ExpiredLink, ResetForm } from "./reset-form";
import { live } from "@/components/live";

export const Reset = live(async (query) => {
  const { token_hash: token } = query;
  const tokenHash = typeof token === "string" ? token : "";
  // Without a token the visitor must already be signed in, as after /auth/callback.
  if (!tokenHash && !(await getClaims())) return <ExpiredLink />;
  return <ResetForm tokenHash={tokenHash} />;
}, "Checking your link…");
