import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Shared by the server functions that run on Supabase (Edge Functions). They hold every step that needs
// the full-access key: the pages themselves are plain files and only ever act as the signed-in person.

declare const Deno: { serve(handle: (req: Request) => Promise<Response>): void };

const env = process.env;

/** The addresses the app is served from. Browsers refuse answers to any other site. */
const ORIGINS = (env.APP_ORIGINS || "https://aevoro.netlify.app").split(",").map((o) => o.trim());

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  return {
    Vary: "Origin",
    ...(origin && ORIGINS.includes(origin)
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-region",
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Expose-Headers": "content-disposition, x-report-fingerprint",
          "Access-Control-Max-Age": "86400",
        }
      : {}),
  };
}

export const json = (status: number, body: unknown) => Response.json(body, { status });

/** Answers browsers' permission checks, and gives every answer the headers a private answer needs. */
export function serve(handle: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    let res: Response;
    if (req.method === "OPTIONS") res = new Response(null, { status: 204 });
    else if (req.method !== "POST") res = json(405, { error: "method" });
    else {
      try {
        res = await handle(req);
      } catch (e) {
        console.error("Request failed:", e instanceof Error ? e.message : "unknown error");
        res = json(500, { error: "failed" });
      }
    }
    for (const [name, value] of Object.entries(cors(req))) res.headers.set(name, value);
    if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "private, no-store");
    return res;
  });
}

export type Caller = { id: string; email: string; token: string; db: SupabaseClient };

/**
 * The signed-in person behind a request, or null. `db` acts as them, so row-level security applies.
 * An account with two-step sign-in counts only once this session has passed it.
 */
export async function callerOf(req: Request): Promise<Caller | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  const keys = JSON.parse(env.SUPABASE_PUBLISHABLE_KEYS || "{}") as { default?: string };
  const db = createClient(env.SUPABASE_URL!, (keys.default ?? env.SUPABASE_ANON_KEY)!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  // Asks the sign-in service, so a signed-out or deleted account is refused at once.
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  const twoStep = (data.user.factors ?? []).some((f) => f.status === "verified");
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { aal?: string };
  if (twoStep && claims.aal !== "aal2") return null;
  return { id: data.user.id, email: data.user.email ?? "", token, db };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
