"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCustomer } from "@/lib/auth";
import { NOTICE_VERSION } from "@/lib/options";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, type FormState } from "@/lib/validation";

const schema = z.object({
  consentPrivacy: z.literal("on", { message: "Tick this once you have read the notice" }),
  consentTransfer: z.literal("on", { message: "This consent is needed, because AEVORO's systems are in the United States" }),
});

export async function acceptNotice(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const values = {
    consentPrivacy: form.get("consentPrivacy") ?? undefined,
    consentTransfer: form.get("consentTransfer") ?? undefined,
  };
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { error } = await (await createClient()).rpc("accept_notice", {
    p_notice_version: NOTICE_VERSION,
    p_consent_privacy: true,
    p_consent_overseas_transfer: true,
  });
  if (error) return { message: "We couldn't save this. Please try again.", values };
  redirect("/portal/privacy?accepted=1");
}
