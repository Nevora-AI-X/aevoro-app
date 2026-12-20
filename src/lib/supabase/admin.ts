import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Full-access client for trusted server steps only (recording a scan, signing photo links).
 * Never import this into a Client Component, and check the customer's identity first.
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
