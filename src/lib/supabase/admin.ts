import "server-only";
import { createClient } from "@supabase/supabase-js";

/** The project's address and full-access key. Supabase gives both to its functions by itself. */
function settings() {
  const env = process.env;
  const keys = JSON.parse(env.SUPABASE_SECRET_KEYS || "{}") as { default?: string };
  return {
    url: (env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL)!,
    key: (env.SUPABASE_SECRET_KEY ?? keys.default ?? env.SUPABASE_SERVICE_ROLE_KEY)!,
  };
}

/**
 * Full-access client for the server functions only (recording a scan, signing photo links).
 * Check the person's identity first. It can't be imported into a page: the build refuses "server-only".
 */
export function createAdminClient() {
  const { url, key } = settings();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
