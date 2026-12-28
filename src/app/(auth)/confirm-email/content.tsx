"use client";

import { Alert } from "@/components/ui";
import { live } from "@/components/live";

export const Expired = live(async (query) => {
  const { link } = query;
  if (link !== "expired") return null;
  return (
    <Alert tone="error">
      That link was already used or is too old. If you confirmed your email before, just sign in. If not, get a new link here.
    </Alert>
  );
});
