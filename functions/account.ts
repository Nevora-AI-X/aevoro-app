import { aiAllowance } from "@/lib/assessments/allowance";
import { carryOutDeletion, LegalHoldError } from "@/lib/deletion";
import { getEngine } from "@/lib/engines";
import { hashInviteToken } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";
import { passwordSchema } from "@/lib/validation";
import { callerOf, json, serve, UUID, type Caller } from "./shared";

type Input = Record<string, unknown>;

/** For the scan pages: which engine runs, and what the client has left this month. */
async function scanStatus(caller: Caller) {
  const engine = getEngine();
  const { data: customer } = await caller.db.from("customers").select("id").eq("id", caller.id).maybeSingle();
  const allowance = engine.metered && customer ? await aiAllowance(caller.id) : null;
  return json(200, { isDemo: engine.isDemo, allowance });
}

/** Five-minute private links to the photos of these analyses, only those the person may see. */
async function photoLinks(caller: Caller, input: Input) {
  const ids = Array.isArray(input.ids) ? input.ids.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 20) : [];
  // Row-level security decides which photos this returns.
  const { data } = await caller.db.from("assessment_images").select("assessment_id, storage_path").in("assessment_id", ids).eq("kind", "capture");
  const links: Record<string, string> = {};
  if (data?.length) {
    const { data: signed } = await createAdminClient().storage.from("assessment-images").createSignedUrls(data.map((i) => i.storage_path), 300);
    for (const s of signed ?? []) {
      const image = data.find((i) => i.storage_path === s.path);
      if (image && s.signedUrl) links[image.assessment_id] = publicPart(s.signedUrl);
    }
  }
  return json(200, { links });
}

/** The path of a storage link. The browser adds the project's public address, which can differ from the one used here. */
const publicPart = (url: string) => url.slice(new URL(url).origin.length);

/** One of the customer's own photos, as a download. */
async function photoFile(caller: Caller, input: Input) {
  const { data: image } = UUID.test(String(input.id))
    ? await caller.db
        .from("assessment_images")
        .select("storage_path, created_at, customers(customer_code)")
        .eq("id", input.id)
        .eq("customer_id", caller.id)
        .maybeSingle<{ storage_path: string; created_at: string; customers: { customer_code: string } }>()
    : { data: null };
  if (!image) return json(404, { error: "not_found" });
  const name = `${image.customers.customer_code}-photo-${image.created_at.slice(0, 10)}.jpg`;
  const { data, error } = await createAdminClient().storage.from("assessment-images").createSignedUrl(image.storage_path, 60);
  if (error) return json(503, { error: "unavailable" });
  return json(200, { link: publicPart(data.signedUrl), name });
}

/** Permanently carries out one deletion request: files, records, then the sign-in. Safe to call again. */
async function finishDeletion(caller: Caller, input: Input) {
  // The database checks the administrator's rights and two-step sign-in, and says which requests are open.
  const { data, error } = await caller.db.rpc("admin_deletion_requests");
  if (error || !(data as { id: string }[]).some((r) => r.id === input.id)) return json(404, { error: "closed" });
  try {
    await carryOutDeletion(createAdminClient(), String(input.id), caller.id);
    return json(200, { ok: true });
  } catch (e) {
    if (e instanceof LegalHoldError) return json(409, { error: "held" });
    console.error("Deletion not finished", input.id, e instanceof Error ? e.message : "unknown error");
    return json(500, { error: "unfinished" });
  }
}

const openInvite = (hash: string) =>
  createAdminClient().rpc("open_clinic_invite", { p_token_hash: hash }).maybeSingle<{ full_name: string; email: string; clinic_name: string }>();

/** Who a clinic's one-time link is for. No account is needed: the link itself is the proof. */
async function invite(input: Input) {
  const hash = await hashInviteToken(String(input.token));
  const { data } = hash ? await openInvite(hash) : { data: null };
  return data ? json(200, data) : json(404, { error: "gone" });
}

/** Creates the invited professional's sign-in with the password they chose. */
async function join(input: Input) {
  const password = passwordSchema.safeParse(input.password);
  if (!password.success) return json(400, { error: "password" });
  const hash = await hashInviteToken(String(input.token));
  const { data: open } = hash ? await openInvite(hash) : { data: null };
  if (!hash || !open) return json(404, { error: "gone" });

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({ email: open.email, password: password.data, email_confirm: true });
  if (error || !created.user) {
    return error?.code === "email_exists" ? json(409, { error: "email_exists" }) : json(500, { error: "failed" });
  }
  const { error: refused } = await admin.rpc("accept_clinic_invite", { p_token_hash: hash, p_user: created.user.id });
  if (refused) {
    // The link was used or cancelled in the meantime: leave no half-made account behind.
    await admin.auth.admin.deleteUser(created.user.id);
    return json(404, { error: "gone" });
  }
  return json(200, { email: open.email });
}

serve(async (req) => {
  const input = (await req.json().catch(() => ({}))) as Input;
  if (input.action === "invite") return invite(input);
  if (input.action === "join") return join(input);
  const caller = await callerOf(req);
  if (!caller) return json(401, { error: "sign_in" });
  switch (input.action) {
    case "scan-status":
      return scanStatus(caller);
    case "photo-links":
      return photoLinks(caller, input);
    case "photo-file":
      return photoFile(caller, input);
    case "finish-deletion":
      return finishDeletion(caller, input);
    default:
      return json(400, { error: "action" });
  }
});
