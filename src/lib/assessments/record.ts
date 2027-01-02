import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getEngine } from "@/lib/engines";
import { EngineNoResultError, EngineUnavailableError, type EngineResult, type EngineUsage, type SkinEngine } from "@/lib/engines/types";
import { jpegSize, lightAndSharpness, readJpeg, writeJpeg } from "@/lib/jpeg";
import { BusyError, oneAtATime, type Turn } from "@/lib/one-at-a-time";
import { METRIC_KEYS } from "@/lib/metrics";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Timing } from "@/lib/treatments";
import type { CaptureReport } from "./capture";

export type ScanFailure =
  | "no_consent"
  | "no_transfer_consent"
  | "no_storage_consent"
  | "deleting"
  | "limit"
  | "bad_image"
  | "too_small"
  | "too_dark"
  | "too_bright"
  | "engine_unavailable"
  | "photo_unsuitable"
  | "monthly_limit"
  | "ai_paused"
  | "save_failed"
  | "visit_closed"
  | "not_shared";

export type ScanOutcome = { ok: true; id: string } | { ok: false; reason: ScanFailure };

const ENGINE_TIMEOUT_MS = 45_000;
const MIN_SIDE = 480;
const MAX_SIDE = 1600;
/** Call it when the request comes in, and pass the result to recordScan. */
export const scanTurn = oneAtATime();

/**
 * Unpacks the photo and packs it again as a new JPEG, upright, with EXIF, GPS and all other metadata gone.
 * The scan page always sends a JPEG of at most 1600 pixels a side, so anything else is refused before it is unpacked.
 */
export async function preparePhoto(input: Uint8Array) {
  const size = jpegSize(input);
  if (!size || Math.max(size.width, size.height) > MAX_SIDE) throw new Error("Not a photo from the scan page");
  const pixels = await readJpeg(input);
  const data = await writeJpeg(pixels, 90);
  const { brightness, sharpness } = lightAndSharpness(pixels);
  return {
    data,
    pixels,
    width: pixels.width,
    height: pixels.height,
    sha256: createHash("sha256").update(data).digest("hex"),
    brightness: Math.round(brightness * 10) / 10,
    sharpness: Math.round(sharpness * 100) / 100,
  };
}

/** Keeps only what the engine really supports and the database allows, with values in range. */
function cleanResult(engine: SkinEngine, result: EngineResult) {
  const allowed = new Set<string>(METRIC_KEYS);
  const supported = new Set<string>(engine.supportedMetrics);
  const inRange = (v: number | undefined, max: number) => (v === undefined || (Number.isFinite(v) && v >= 0 && v <= max) ? v : undefined);
  const metrics = result.metrics
    .filter((m) => allowed.has(m.key) && supported.has(m.key))
    .map((m) => ({
      metric_key: m.key,
      zone: m.zone ?? "whole",
      score: inRange(m.score, 100) ?? null,
      estimate: inRange(m.estimate, 120) ?? null,
      category: m.category?.slice(0, 40) ?? null,
      provider_label: m.providerLabel.slice(0, 80),
    }))
    .filter((m) => [m.score, m.estimate, m.category].filter((v) => v !== null).length === 1);
  const overall = result.overall !== null && result.overall >= 0 && result.overall <= 100 ? result.overall : null;
  return { metrics, overall, regions: result.regions.map((r) => ({ zone: r.zone, outline: r.outline })) };
}

/** Records what a paid call used, whatever its outcome, so the monthly cap counts real spending. */
async function logUsage(
  admin: ReturnType<typeof createAdminClient>,
  u: { customerId: string; source: "self" | "clinic"; outcome: "ok" | "unusable" | "refused" | "failed"; usage: EngineUsage },
) {
  const { data, error } = await admin
    .from("ai_usage")
    .insert({
      customer_id: u.customerId,
      source: u.source,
      model: u.usage.model,
      outcome: u.outcome,
      input_tokens: u.usage.inputTokens,
      output_tokens: u.usage.outputTokens,
      cost_usd: u.usage.costUsd,
    })
    .select("id")
    .single();
  if (error) console.error("AI usage could not be recorded", error.message);
  return data?.id ?? null;
}

function failureFrom(message: string): ScanFailure {
  if (/clinic sharing|not allowed/i.test(message)) return "not_shared";
  if (/treatment record is not active/i.test(message)) return "visit_closed";
  if (/overseas transfer/i.test(message)) return "no_transfer_consent";
  if (/consent to save/i.test(message)) return "no_storage_consent";
  if (/consent/i.test(message)) return "no_consent";
  if (/being deleted/i.test(message)) return "deleting";
  if (/limit/i.test(message)) return "limit";
  return "save_failed";
}

/**
 * One scan becomes one complete assessment, or nothing is saved.
 * Order: check the account, clean the photo, run the engine, store the photo,
 * then record everything in one database transaction. If any step fails, the
 * stored photo is removed and no assessment exists. Throws BusyError, with nothing
 * started, while another photo is being cleaned here.
 * The PDF is made afterwards in its own function call (functions/report.ts), so each stays within its processor time.
 */
export async function recordScan(
  {
    customerId,
    photo,
    capture,
    clinic,
  }: {
    customerId: string;
    photo: Uint8Array;
    capture: CaptureReport;
    /** A photo taken by a clinic professional for a treatment visit. */
    clinic?: { staffId: string; sessionId: string; timing: Timing };
  },
  deps: { engine?: SkinEngine; admin?: ReturnType<typeof createAdminClient>; turn?: Turn } = {},
): Promise<ScanOutcome> {
  const turn = deps.turn ?? scanTurn();
  const engine = deps.engine ?? getEngine();
  const admin = deps.admin ?? createAdminClient();

  // Cheap checks first, so the engine is never paid for a scan that can't be saved.
  const [{ data: customer }, { data: consent }, { data: transfer }, { data: storage }] = await Promise.all([
    admin.from("customers").select("status").eq("id", customerId).maybeSingle(),
    admin.rpc("has_consent", { target: customerId, kind: "image_processing" }),
    admin.rpc("has_consent", { target: customerId, kind: "overseas_transfer" }),
    admin.rpc("has_consent", { target: customerId, kind: "report_storage" }),
  ]);
  if (!customer) return { ok: false, reason: "save_failed" };
  if (customer.status !== "active") return { ok: false, reason: "deleting" };
  if (consent !== true) return { ok: false, reason: "no_consent" };
  // The photo goes to the AI service and storage outside Malaysia.
  if (transfer !== true) return { ok: false, reason: "no_transfer_consent" };
  // A client's own unsaved analysis is deleted after a day. A clinic's before and after photos are kept, so they need it.
  if (clinic && storage !== true) return { ok: false, reason: "no_storage_consent" };

  let prepared: Awaited<ReturnType<typeof preparePhoto>>;
  try {
    prepared = await turn(() => preparePhoto(photo));
  } catch (error) {
    if (error instanceof BusyError) throw error;
    return { ok: false, reason: "bad_image" };
  }
  if (Math.min(prepared.width, prepared.height) < MIN_SIDE) return { ok: false, reason: "too_small" };
  if (prepared.brightness < 40) return { ok: false, reason: "too_dark" };
  if (prepared.brightness > 230) return { ok: false, reason: "too_bright" };

  // A paid engine runs only within the client's monthly limit and the app's monthly spending cap.
  const source = clinic ? "clinic" : "self";
  if (engine.metered) {
    const { data: refusal, error } = await admin.rpc("ai_allowance", { p_customer: customerId, p_self: source === "self" });
    if (error) return { ok: false, reason: "engine_unavailable" };
    if (refusal === "monthly_limit") return { ok: false, reason: "monthly_limit" };
    if (refusal === "budget") return { ok: false, reason: "ai_paused" };
  }

  let result: EngineResult;
  try {
    result = await engine.analyze(
      { pixels: prepared.pixels, width: prepared.width, height: prepared.height, sha256: prepared.sha256, zones: capture.zones, areas: capture.areas?.shapes },
      AbortSignal.timeout(ENGINE_TIMEOUT_MS),
    );
  } catch (error) {
    if (error instanceof EngineNoResultError) {
      await logUsage(admin, { customerId, source, outcome: error.outcome, usage: error.usage });
      return { ok: false, reason: error.outcome === "failed" ? "engine_unavailable" : "photo_unsuitable" };
    }
    if (!(error instanceof EngineUnavailableError)) console.error("Skin engine error", error);
    return { ok: false, reason: "engine_unavailable" };
  }
  const usageId = result.usage ? await logUsage(admin, { customerId, source, outcome: "ok", usage: result.usage }) : null;
  const clean = cleanResult(engine, result);
  if (clean.metrics.length === 0) return { ok: false, reason: "engine_unavailable" };

  const path = `${customerId}/${randomUUID()}.jpg`;
  const upload = await admin.storage
    .from("assessment-images")
    .upload(path, prepared.data, { contentType: "image/jpeg", upsert: false });
  if (upload.error) return { ok: false, reason: "save_failed" };

  const scan = {
    p_provider: engine.id,
    p_model_version: engine.modelVersion,
    p_capture_quality: {
      ...capture,
      server: { brightness: prepared.brightness, sharpness: prepared.sharpness, width: prepared.width, height: prepared.height },
      location_data_removed: true,
    },
    p_image: { storage_path: path, width: prepared.width, height: prepared.height, sha256: prepared.sha256 },
    p_provider_result: result.raw,
    p_overall_score: clean.overall,
    p_metrics: clean.metrics,
    p_regions: clean.regions,
  };
  const { data: id, error } = clinic
    ? await admin.rpc("record_clinic_assessment", {
        ...scan,
        p_staff: clinic.staffId,
        p_session: clinic.sessionId,
        p_timing: clinic.timing,
      })
    : await admin.rpc("record_assessment", { ...scan, p_customer: customerId, p_created_by: customerId });
  if (error || typeof id !== "string") {
    await admin.storage.from("assessment-images").remove([path]);
    return { ok: false, reason: failureFrom(error?.message ?? "") };
  }

  if (usageId) await admin.from("ai_usage").update({ assessment_id: id }).eq("id", usageId);

  return { ok: true, id };
}
