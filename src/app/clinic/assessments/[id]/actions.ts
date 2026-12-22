"use server";

import { refresh } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { validTop5 } from "@/lib/plan/build";
import { PLAN_VERSION } from "@/lib/plan/catalogue";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type PlanState = { ok?: boolean; message?: string };

/** Saves the professional's Top 5 actions as a new version. Earlier versions stay on record. */
export async function saveTop5(_prev: PlanState, form: FormData): Promise<PlanState> {
  const { user } = await requireStaff();
  const id = String(form.get("assessment_id") ?? "");
  if (!UUID.test(id)) return { message: "We couldn't find this analysis." };
  const items = validTop5(form.getAll("action").map(String).filter((t) => t.trim()));
  if (!items) return { message: "Keep 1 to 5 actions, each 5 to 200 characters." };

  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id").eq("id", id).maybeSingle();
  if (!a) return { message: "We couldn't find this analysis." };
  const { error } = await supabase.from("action_plans").insert({
    assessment_id: id,
    customer_id: a.customer_id,
    items,
    suggested_from: PLAN_VERSION,
    edited_by: user.id,
  });
  if (error) return { message: "We couldn't save the actions. Please try again." };
  refresh();
  return { ok: true, message: "Saved. The client now sees these actions with their analysis." };
}
