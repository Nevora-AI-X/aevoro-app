"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TREATMENT_AREAS } from "@/lib/treatments";
import { fieldErrors, type FormState } from "@/lib/validation";

const AREA_VALUES = TREATMENT_AREAS.map((a) => a.value) as [string, ...string[]];

const visitSchema = z.object({
  treatmentType: z.uuid({ message: "Choose the treatment" }),
  performedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: "Enter the date and time of the visit" }),
  areas: z.array(z.enum(AREA_VALUES)).max(AREA_VALUES.length),
  notes: z.string().trim().max(2000, "Please keep notes under 2,000 characters"),
});

/** Records a treatment visit. The database numbers it (session 1, 2, ...) and keeps it permanently. */
export async function createVisit(customerId: string, _prev: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const raw = {
    treatmentType: String(form.get("treatmentType") ?? ""),
    performedAt: String(form.get("performedAt") ?? ""),
    areas: form.getAll("areas").map(String),
    notes: String(form.get("notes") ?? ""),
  };
  const parsed = visitSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: raw };

  const supabase = await createClient();
  // Clinics using AEVORA are in Malaysia or Singapore, both UTC+8.
  const { data: id, error } = await supabase.rpc("create_treatment_session", {
    p_customer: customerId,
    p_treatment_type: parsed.data.treatmentType,
    p_performed_at: new Date(`${parsed.data.performedAt}:00+08:00`).toISOString(),
    p_areas: parsed.data.areas,
    p_notes: parsed.data.notes || null,
  });
  if (error || typeof id !== "string") {
    const m = error?.message ?? "";
    if (/date order/.test(m)) return { errors: { performedAt: ["A later visit of this treatment is already recorded. Record visits in date order."] }, values: raw };
    if (/within the last 30 days/.test(m)) return { errors: { performedAt: ["Use today's date or a date within the last 30 days"] }, values: raw };
    if (/Only clinic professionals/.test(m)) return { message: "Only clinic professionals can record treatments.", values: raw };
    if (/not shared|being deleted/.test(m)) return { message: "This client's record can't take new treatments right now.", values: raw };
    return { message: "We couldn't save the visit. Please try again.", values: raw };
  }
  redirect(`/clinic/sessions/${id}`);
}
