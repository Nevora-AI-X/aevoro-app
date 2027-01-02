import { captureSchema } from "@/lib/assessments/capture";
import { recordScan, scanTurn } from "@/lib/assessments/record";
import type { ScanRefusal } from "@/lib/assessments/scan-result";
import { BusyError } from "@/lib/one-at-a-time";
import { retrying } from "@/lib/retry";
import { callerOf, json, serve, UUID, type Caller } from "./shared";

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;

const MAX_BYTES = 8 * 1024 * 1024;
const refuse = (reason: ScanRefusal) => json(200, { ok: false, reason });

/** Makes the PDF in its own call, which has its own processor time. If it fails, the PDF is made when it is first opened. */
function startReport(caller: Caller, id: string) {
  const send = () =>
    fetch(`${process.env.SUPABASE_URL}/functions/v1/report`, {
      method: "POST",
      headers: { Authorization: `Bearer ${caller.token}`, "Content-Type": "application/json", "x-region": "us-east-1" },
      body: JSON.stringify({ id, kind: "prepare" }),
    });
  const work = retrying(send, [503, 546])
    .then(async (r) => {
      await r.body?.cancel();
      if (!r.ok) console.error("Report could not be issued yet:", r.status);
    })
    .catch(() => console.error("Report could not be issued yet: no answer"));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work);
}

/** A client's own scan. The age is confirmed each time: a change becomes a new profile version first, so older reports keep theirs. */
async function own(caller: Caller, age: number) {
  const { data: profile } = await caller.db.from("current_profiles").select("*").eq("customer_id", caller.id).maybeSingle();
  if (!profile) return "save_failed" as const;
  if (age === profile.age_years) return null;
  const { error } = await caller.db.rpc("update_profile", {
    p_full_name: profile.full_name,
    p_age_years: age,
    p_mobile: profile.mobile,
    p_country: profile.country,
    p_main_concerns: profile.main_concerns,
    p_gender: profile.gender,
    p_skin_type: profile.skin_type,
    p_skincare_routine: profile.skincare_routine,
    p_sensitivities: profile.sensitivities,
    p_previous_treatments: profile.previous_treatments,
    p_notes: profile.notes,
  });
  return error ? ("save_failed" as const) : null;
}

serve(async (req) => {
  const turn = scanTurn();
  const caller = await callerOf(req);
  if (!caller) return json(401, { error: "sign_in" });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) return refuse("bad_image");
  const form = await req.formData();

  const age = Number(form.get("age"));
  if (!Number.isInteger(age) || age < 18 || age > 120) return refuse("age");
  const photo = form.get("photo");
  if (!(photo instanceof Blob) || photo.size === 0 || photo.size > MAX_BYTES || photo.type !== "image/jpeg") return refuse("bad_image");
  let capture;
  try {
    capture = captureSchema.parse(JSON.parse(String(form.get("capture") ?? "")));
  } catch {
    return refuse("capture");
  }

  let customerId = caller.id;
  let clinic: Parameters<typeof recordScan>[0]["clinic"];
  const session = form.get("session");
  if (session !== null) {
    // A photo taken by a clinic professional, before or after the treatment of this visit.
    const timing = form.get("timing");
    if (typeof session !== "string" || !UUID.test(session) || (timing !== "before" && timing !== "after")) return refuse("visit");
    const { data: staff } = await caller.db.from("clinic_users").select("id").eq("id", caller.id).maybeSingle();
    // Row-level security: the visit is found only if this professional may see the client.
    const { data: visit } = await caller.db.from("treatment_sessions").select("customer_id, status").eq("id", session).maybeSingle();
    if (!staff || !visit) return refuse("visit");
    if (visit.status !== "active") return refuse("visit_closed");
    const { error } = await caller.db.rpc("staff_confirm_age", { p_customer: visit.customer_id, p_age: age });
    if (error) return refuse("save_failed");
    customerId = visit.customer_id;
    clinic = { staffId: caller.id, sessionId: session, timing };
  } else {
    const problem = await own(caller, age);
    if (problem) return refuse(problem);
  }

  let outcome;
  try {
    outcome = await recordScan({ customerId, photo: new Uint8Array(await photo.arrayBuffer()), capture, clinic }, { turn });
  } catch (error) {
    // Nothing was saved or sent to the AI yet, so the page sends the photo again by itself.
    if (error instanceof BusyError) return json(503, { error: "busy" });
    throw error;
  }
  if (outcome.ok) startReport(caller, outcome.id);
  return json(200, outcome);
});
