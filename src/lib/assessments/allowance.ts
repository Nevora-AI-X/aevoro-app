import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Midnight on the 1st of this month in Malaysia (UTC+8 all year), as an ISO time. */
export function monthStartInMalaysia(now = new Date()) {
  const local = new Date(now.getTime() + 8 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 8 * 3_600_000).toISOString();
}

/**
 * For the scan page: how many AI analyses this client has left this month, and whether new AI
 * analyses are paused because the app's monthly spending cap is reached. The scan itself checks
 * again in the database before any paid call.
 */
export async function aiAllowance(customerId: string) {
  const admin = createAdminClient();
  const [{ data: refusal }, { data: setting }, { count }] = await Promise.all([
    admin.rpc("ai_allowance", { p_customer: customerId, p_self: true }),
    admin.from("retention_settings").select("value").eq("key", "monthly_ai_scan_limit").maybeSingle(),
    admin
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", customerId)
      .eq("source", "self")
      .eq("outcome", "ok")
      .gte("created_at", monthStartInMalaysia()),
  ]);
  const limit = setting?.value ?? 5;
  return {
    paused: refusal === "budget",
    limit,
    left: refusal === "monthly_limit" ? 0 : Math.max(0, limit - (count ?? 0)),
  };
}
