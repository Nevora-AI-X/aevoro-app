import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PhotoConditions, RegionFinding, RegionReferral } from "@/lib/engines/regions";
import { interpret } from "@/lib/interpret/engine";
import { concernsFrom, topicsFrom, type StoredAnswer } from "@/lib/questionnaire/select";

/**
 * One assessment's stored region findings and referral flags, read with the caller's row-level
 * security (so it returns nothing to anyone who may not see this customer).
 */
export async function loadRegionFindings(supabase: SupabaseClient, assessmentId: string) {
  const [{ data: rows }, { data: flags }] = await Promise.all([
    supabase
      .from("area_findings")
      .select("area, concern, grade, spread, features, visibility, confidence")
      .eq("assessment_id", assessmentId),
    supabase.from("referral_flags").select("area, reason").eq("assessment_id", assessmentId),
  ]);
  return {
    findings: (rows ?? []) as RegionFinding[],
    referrals: (flags ?? []) as RegionReferral[],
  };
}

/**
 * The client's latest answer to each question for this assessment. Answers are never changed in
 * place: a new answer is a new row, and the latest one counts.
 */
export async function loadAnswers(supabase: SupabaseClient, assessmentId: string): Promise<Record<string, StoredAnswer>> {
  const { data: consultations } = await supabase.from("consultations").select("id").eq("assessment_id", assessmentId);
  const ids = (consultations ?? []).map((c) => c.id as string);
  if (!ids.length) return {};
  const { data } = await supabase
    .from("consultation_answers")
    .select("question_key, answer, seq")
    .in("consultation_id", ids)
    .order("seq", { ascending: true });
  const out: Record<string, StoredAnswer> = {};
  for (const row of data ?? []) {
    const a = row.answer as StoredAnswer | { skipped: true };
    if ("value" in a) out[row.question_key as string] = a;
    else delete out[row.question_key as string];
  }
  return out;
}


/**
 * The full interpretation of one assessment: its stored findings plus the client's own answers.
 * Only what the client told us confirms or rules out a possible factor; nothing is guessed.
 */
export async function interpretAssessment(supabase: SupabaseClient, assessmentId: string, photo: PhotoConditions | null = null) {
  const [{ findings, referrals }, answers] = await Promise.all([
    loadRegionFindings(supabase, assessmentId),
    loadAnswers(supabase, assessmentId),
  ]);
  return {
    answers,
    result: interpret({ findings, referrals, photo, answers: topicsFrom(answers), clientConcerns: concernsFrom(answers) }),
  };
}
