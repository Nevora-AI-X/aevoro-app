"use server";

import { refresh } from "next/cache";
import { requireCustomer } from "@/lib/auth";
import { SHARING } from "@/lib/notice";
import { NOTICE_VERSION } from "@/lib/options";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/validation";
import { CHANGEABLE } from "./choices";

export async function updateConsents(_prev: FormState, form: FormData): Promise<FormState> {
  await requireCustomer();
  const supabase = await createClient();
  for (const type of CHANGEABLE) {
    // Only what the person changed on this page: a page left open must not undo a newer choice.
    if ((form.get(type) === "on") === (form.get(`was:${type}`) === "on")) continue;
    const { error } = await supabase.rpc("set_consent", {
      p_type: type,
      p_granted: form.get(type) === "on",
      p_notice_version: NOTICE_VERSION,
    });
    if (error) return { message: "We couldn't save your choices. Please try again." };
  }
  refresh();
  return { ok: true, message: "Your choices are saved." };
}

export type ClinicState = FormState & { code?: string; found?: { name: string; code: string } };

/** Finds a clinic by its code, shares the chosen information with it, or stops sharing. */
export async function changeClinic(_prev: ClinicState, form: FormData): Promise<ClinicState> {
  await requireCustomer();
  const supabase = await createClient();
  const intent = form.get("intent");
  if (intent === "unlink") {
    const { error } = await supabase.rpc("unlink_clinic", { p_notice_version: NOTICE_VERSION });
    if (error) return { message: "We couldn't stop sharing. Please try again." };
    refresh();
    return { ok: true, message: "Your clinic can no longer see your record. Treatments they recorded stay in your history." };
  }
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return { errors: { code: ["Enter the code your clinic gave you, for example KL0001"] }, code };
  const unknown = { errors: { code: ["We couldn't find a clinic with that code. Check it with your clinic."] }, code };
  if (intent !== "share") {
    const { data: clinic, error } = await supabase.rpc("find_clinic", { p_code: code }).maybeSingle<{ name: string; code: string }>();
    if (error) return { message: "We couldn't look up the clinic. Please try again.", code };
    return clinic ? { code, found: clinic } : unknown;
  }
  const chosen = form.getAll("share").map(String);
  const { data, error } = await supabase.rpc("link_clinic", {
    p_code: code,
    p_notice_version: NOTICE_VERSION,
    p_categories: SHARING.map((s) => s.key).filter((k) => k === "profile" || chosen.includes(k)),
  });
  if (error) return /not found/.test(error.message) ? unknown : { message: "We couldn't save this. Please try again.", code };
  refresh();
  return { ok: true, message: `Saved. ${String(data)} can see what you ticked.` };
}
