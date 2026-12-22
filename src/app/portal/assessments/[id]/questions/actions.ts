"use server";

import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/auth";
import { NOTICE_VERSION } from "@/lib/options";
import { FORM_VERSION, QUESTION_BY_KEY } from "@/lib/questionnaire/bank";
import { validAnswer } from "@/lib/questionnaire/select";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type QuestionsState = { message?: string };

/**
 * Saves the client's answers as a new consultation for this assessment. Every question is
 * optional: only answered questions are stored. Health answers are stored only with the client's
 * consent to health information, which they can give on the same form (the database refuses them
 * otherwise).
 */
export async function saveAnswers(_prev: QuestionsState, form: FormData): Promise<QuestionsState> {
  const { user, customer } = await requireCustomer();
  const id = String(form.get("assessment_id") ?? "");
  if (!UUID.test(id)) return { message: "We couldn't find this analysis." };

  const supabase = await createClient();
  const { data: a } = await supabase.from("skin_assessments").select("customer_id, status").eq("id", id).maybeSingle();
  if (!a || a.customer_id !== customer.id || a.status !== "completed") return { message: "We couldn't find this analysis." };

  if (form.get("health_consent") === "on") {
    const { error } = await supabase.rpc("set_consent", {
      p_type: "health_information",
      p_granted: true,
      p_notice_version: NOTICE_VERSION,
    });
    if (error) return { message: "We couldn't save your consent. Please try again." };
  }
  const { data: consent } = await supabase
    .from("current_consents")
    .select("granted")
    .eq("customer_id", customer.id)
    .eq("consent_type", "health_information")
    .maybeSingle();
  const healthConsent = consent?.granted === true;

  const keys = new Set<string>();
  for (const name of form.keys()) if (name.startsWith("q:")) keys.add(name.slice(2));
  const rows = [];
  for (const key of keys) {
    const q = QUESTION_BY_KEY.get(key);
    const values = form.getAll(`q:${key}`).map(String);
    const answer = validAnswer(key, q?.multiple ? values : values[0]);
    if (!q || !answer) continue;
    if (q.health && !healthConsent) continue;
    rows.push({ question_key: key, answer, is_health: !!q.health });
  }
  if (!rows.length) redirect(`/portal/assessments/${id}`);

  const { data: consultation, error } = await supabase
    .from("consultations")
    .insert({ customer_id: customer.id, assessment_id: id, form_version: FORM_VERSION, started_by: user.id })
    .select("id")
    .single();
  if (error || !consultation) return { message: "We couldn't save your answers. Please try again." };

  const { error: answerError } = await supabase.from("consultation_answers").insert(
    rows.map((r) => ({ ...r, consultation_id: consultation.id, customer_id: customer.id, answered_by: user.id })),
  );
  if (answerError) return { message: "We couldn't save your answers. Please try again." };
  redirect(`/portal/assessments/${id}?answered=1`);
}
