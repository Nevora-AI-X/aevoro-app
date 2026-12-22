import "server-only";
import sharp from "sharp";
import { ENGINE_NAMES, ENGINE_SUPPORTED } from "@/lib/engines";
import { faceCrop, type Pt } from "@/lib/face-crop";
import type { RegionFinding } from "@/lib/engines/regions";
import { isShowable, readingOf, type MetricKey, type Reading, type Zone } from "@/lib/metrics";
import { photoCautions, photoNotesFrom } from "@/lib/photo-notes";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { Timing } from "@/lib/treatments";

type Admin = ReturnType<typeof createAdminClient>;

export type ReportData = {
  assessmentId: string;
  customerId: string;
  customerCode: string;
  reportNumber: string;
  assessmentNumber: number;
  assessedAt: string;
  /** Name and age as they were on the day of the scan. Later profile edits never change them. */
  fullName: string;
  age: number;
  mainConcerns: string[];
  /** The skin type the client chose in their profile at the time, if any. */
  selfSkinType: string | null;
  /** DERM IQ region grades, when the engine gave them. */
  findings: RegionFinding[];
  engine: { id: string; name: string; version: string; isDemo: boolean };
  captureSource: "camera" | "upload";
  overall: number | null;
  /** "levels" for AI observations (few, some or more visible signs), "scores" for measuring engines. */
  readings: "scores" | "levels";
  metrics: { key: MetricKey; reading: Reading }[];
  zoneMetrics: { zone: Zone; key: MetricKey; reading: Reading }[];
  /** What the AI noticed about the photo itself that limits what it shows. */
  photoNotes: string[];
  /** The face part of the photo, with zone outlines moved into its own coordinates (0 to 1). */
  face: { jpeg: Buffer; width: number; height: number; regions: { zone: Zone; outline: Pt[][] }[] } | null;
  notes: { note: string; createdAt: string }[];
  /** Set when a clinic professional took the photo for a treatment visit. */
  treatment: { name: string; session: number; timing: Timing; clinic: string } | null;
};

/** Everything the report shows, read only from what was stored for this assessment. */
export async function loadReportData(admin: Admin, assessmentId: string): Promise<ReportData> {
  const { data: a, error } = await admin.from("skin_assessments").select("*").eq("id", assessmentId).single();
  if (error || !a) throw new Error("Assessment not found");
  if (a.status !== "completed") throw new Error("Reports are only made for completed assessments");

  const [{ data: customer }, { data: profile }, { data: metrics }, { data: regions }, { data: image }, { data: notes }, { data: visit }, { data: found }] =
    await Promise.all([
      admin.from("customers").select("customer_code").eq("id", a.customer_id).single(),
      // The profile version that was in force at the scan, not today's.
      admin.from("customer_profiles").select("main_concerns, skin_type").eq("id", a.profile_id).single(),
      admin.from("skin_metrics").select("metric_key, zone, score, category").eq("assessment_id", assessmentId),
      admin.from("facial_analysis_regions").select("zone, outline").eq("assessment_id", assessmentId),
      admin.from("assessment_images").select("storage_path").eq("assessment_id", assessmentId).eq("kind", "capture").maybeSingle(),
      admin.from("consultation_notes").select("note, created_at").eq("assessment_id", assessmentId).order("created_at"),
      admin
        .from("treatment_photos")
        .select("timing, treatment_sessions(session_number, treatment_types(name), clinics(name))")
        .eq("assessment_id", assessmentId)
        .maybeSingle(),
      admin.from("area_findings").select("area, concern, grade, spread, features, visibility, confidence").eq("assessment_id", assessmentId),
    ]);
  const link = visit as {
    timing: Timing;
    treatment_sessions: { session_number: number; treatment_types: { name: string } | null; clinics: { name: string } | null } | null;
  } | null;

  const supported = ENGINE_SUPPORTED[a.provider] ?? [];
  const shown = (metrics ?? []).flatMap((m) => {
    const reading = isShowable(m.metric_key, supported) ? readingOf(m) : null;
    return reading ? [{ key: m.metric_key as MetricKey, zone: m.zone as Zone | "whole", reading }] : [];
  });

  let face: ReportData["face"] = null;
  if (image) {
    const file = await admin.storage.from("assessment-images").download(image.storage_path);
    if (file.data) {
      const photo = Buffer.from(await file.data.arrayBuffer());
      const meta = await sharp(photo).metadata();
      const W = meta.width ?? 1;
      const H = meta.height ?? 1;
      const zones = (regions ?? []) as { zone: Zone; outline: Pt[][] }[];
      const c = faceCrop(zones.flatMap((r) => r.outline));
      const left = Math.round(c.x0 * W);
      const top = Math.round(c.y0 * H);
      const width = Math.max(1, Math.round((c.x1 - c.x0) * W));
      const height = Math.max(1, Math.round((c.y1 - c.y0) * H));
      const jpeg = await sharp(photo)
        .extract({ left, top, width: Math.min(width, W - left), height: Math.min(height, H - top) })
        .resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer({ resolveWithObject: true });
      const to = ([x, y]: Pt): Pt => [(x * W - left) / width, (y * H - top) / height];
      face = {
        jpeg: jpeg.data,
        width: jpeg.info.width,
        height: jpeg.info.height,
        regions: zones.map((r) => ({ zone: r.zone, outline: r.outline.map((shape) => shape.map(to)) })),
      };
    }
  }

  const capture = a.capture_quality as { source?: string };
  return {
    assessmentId,
    customerId: a.customer_id,
    customerCode: customer?.customer_code ?? "",
    reportNumber: a.report_number,
    assessmentNumber: a.assessment_number,
    assessedAt: a.assessed_at,
    fullName: a.full_name_at_assessment,
    age: a.age_at_assessment,
    mainConcerns: profile?.main_concerns ?? [],
    selfSkinType: profile?.skin_type ?? null,
    findings: (found ?? []) as RegionFinding[],
    engine: { id: a.provider, name: ENGINE_NAMES[a.provider] ?? a.provider, version: a.provider_model_version, isDemo: a.is_demo },
    captureSource: capture.source === "upload" ? "upload" : "camera",
    overall: a.overall_score === null ? null : Number(a.overall_score),
    readings: shown.some((m) => m.reading.level) ? "levels" : "scores",
    metrics: shown.filter((m) => m.zone === "whole").map((m) => ({ key: m.key, reading: m.reading })),
    zoneMetrics: shown.filter((m) => m.zone !== "whole").map((m) => ({ zone: m.zone as Zone, key: m.key, reading: m.reading })),
    photoNotes: photoCautions(photoNotesFrom(a.provider_result)),
    face,
    notes: (notes ?? []).map((n) => ({ note: n.note, createdAt: n.created_at })),
    treatment: link?.treatment_sessions
      ? {
          name: link.treatment_sessions.treatment_types?.name ?? "Treatment",
          session: link.treatment_sessions.session_number,
          timing: link.timing,
          clinic: link.treatment_sessions.clinics?.name ?? "Clinic",
        }
      : null,
  };
}
