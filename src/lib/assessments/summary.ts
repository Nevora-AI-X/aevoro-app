import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CaptureInfo, ComparePhoto } from "@/lib/compare";
import { ENGINE_SUPPORTED } from "@/lib/engines";
import { faceCrop, type Crop, type Pt } from "@/lib/face-crop";
import { isShowable, readingOf, type MetricKey } from "@/lib/metrics";
import { photoNotesFrom } from "@/lib/photo-notes";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Timing } from "@/lib/treatments";

export type PhotoSummary = ComparePhoto & {
  customerId: string;
  number: number;
  reportNumber: string;
  age: number;
  isDemo: boolean;
  photo: { url: string | null; width: number; height: number; crop: Crop } | null;
  treatment: { name: string; session: number; clinic: string; sessionId: string } | null;
};

type Treatment = {
  timing: Timing;
  session_id: string;
  treatment_sessions: { session_number: number; treatment_types: { name: string } | null; clinics: { name: string } | null } | null;
};

/**
 * One completed analysis, read with the caller's row-level security (so only someone who may
 * see this customer gets anything), plus a short-lived private link to its photo.
 */
export async function loadPhotoSummary(supabase: SupabaseClient, id: string): Promise<PhotoSummary | null> {
  const { data: a } = await supabase
    .from("skin_assessments")
    .select(
      "id, customer_id, assessment_number, report_number, assessed_at, age_at_assessment, provider, provider_model_version, is_demo, capture_quality, provider_result, status",
    )
    .eq("id", id)
    .maybeSingle();
  if (!a || a.status !== "completed") return null;

  const [{ data: metrics }, { data: regions }, { data: image }, { data: link }] = await Promise.all([
    supabase.from("skin_metrics").select("metric_key, zone, score, category").eq("assessment_id", id).eq("zone", "whole"),
    supabase.from("facial_analysis_regions").select("outline").eq("assessment_id", id),
    supabase.from("assessment_images").select("storage_path, width, height").eq("assessment_id", id).eq("kind", "capture").maybeSingle(),
    supabase
      .from("treatment_photos")
      .select("timing, session_id, treatment_sessions(session_number, treatment_types(name), clinics(name))")
      .eq("assessment_id", id)
      .maybeSingle(),
  ]);

  const supported = ENGINE_SUPPORTED[a.provider] ?? [];
  let photo: PhotoSummary["photo"] = null;
  if (image) {
    const { data } = await createAdminClient().storage.from("assessment-images").createSignedUrl(image.storage_path, 300);
    photo = {
      url: data?.signedUrl ?? null,
      width: image.width,
      height: image.height,
      crop: faceCrop((regions ?? []).flatMap((r) => r.outline as Pt[][])),
    };
  }
  const t = link as Treatment | null;

  return {
    id: a.id,
    customerId: a.customer_id,
    number: a.assessment_number,
    reportNumber: a.report_number,
    assessedAt: a.assessed_at,
    age: a.age_at_assessment,
    provider: a.provider,
    modelVersion: a.provider_model_version,
    isDemo: a.is_demo,
    capture: (a.capture_quality ?? {}) as CaptureInfo,
    timing: t?.timing ?? null,
    metrics: (metrics ?? []).flatMap((m) => {
      const reading = isShowable(m.metric_key, supported) ? readingOf(m) : null;
      return reading ? [{ key: m.metric_key as MetricKey, reading }] : [];
    }),
    notes: photoNotesFrom(a.provider_result),
    photo,
    treatment: t?.treatment_sessions
      ? {
          name: t.treatment_sessions.treatment_types?.name ?? "Treatment",
          session: t.treatment_sessions.session_number,
          clinic: t.treatment_sessions.clinics?.name ?? "Clinic",
          sessionId: t.session_id,
        }
      : null,
  };
}
