import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CaptureInfo } from "@/lib/compare";
import type { RegionFinding } from "@/lib/engines/regions";
import { loadAnswers } from "@/lib/interpret/load";
import { photoNotesFrom } from "@/lib/photo-notes";
import type { Timing } from "@/lib/treatments";
import { trackProgress, type ProgressScan } from "./track";

/** How many recent scans the tracker looks at. */
const RECENT = 12;

/**
 * The customer's progress across their recent scans with region findings, read with the viewer's
 * row-level security (so it shows nothing to anyone who may not see this customer).
 */
export async function loadProgress(supabase: SupabaseClient, customerId: string) {
  const { data: rows } = await supabase
    .from("skin_assessments")
    .select("id, assessment_number, assessed_at, provider, provider_model_version, capture_quality, provider_result")
    .eq("customer_id", customerId)
    .eq("status", "completed")
    .order("assessed_at", { ascending: false })
    .limit(RECENT);
  const ids = (rows ?? []).map((r) => r.id as string);
  if (ids.length < 2) return null;
  const [{ data: findingRows }, { data: visits }, answers] = await Promise.all([
    supabase
      .from("area_findings")
      .select("assessment_id, area, concern, grade, spread, features, visibility, confidence")
      .in("assessment_id", ids),
    supabase.from("treatment_photos").select("assessment_id, timing").in("assessment_id", ids),
    Promise.all(ids.map((id) => loadAnswers(supabase, id))),
  ]);
  const scans: (ProgressScan & { number: number })[] = (rows ?? [])
    .map((a, i) => ({
      number: a.assessment_number as number,
      photo: {
        id: a.id,
        provider: a.provider,
        modelVersion: a.provider_model_version,
        assessedAt: a.assessed_at,
        capture: (a.capture_quality ?? {}) as CaptureInfo,
        timing: ((visits ?? []).find((v) => v.assessment_id === a.id)?.timing as Timing | undefined) ?? null,
        metrics: [],
        notes: photoNotesFrom(a.provider_result),
      },
      findings: (findingRows ?? []).filter((f) => f.assessment_id === a.id) as RegionFinding[],
      answers: answers[i],
    }))
    // Only scans with region findings can be followed region by region.
    .filter((s) => s.findings.length > 0);
  const progress = trackProgress(scans);
  if (!progress) return null;
  const numberOf = (id: string | null) => scans.find((s) => s.photo.id === id)?.number ?? null;
  return { ...progress, baselineNumber: numberOf(progress.baselineId), latestNumber: numberOf(progress.latestId)! };
}
