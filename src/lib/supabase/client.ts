import { createClient as connect, type SupabaseClient } from "@supabase/supabase-js";

/** Requests that never got a proper answer, with the time. A later answer to the same address clears it. */
const unanswered = new Map<string, number>();

/** Whether a database request made since this time failed to get through, for example on a weak connection. */
export const lostRequestSince = (time: number) => [...unanswered.values()].some((t) => t >= time);

const watchedFetch: typeof fetch = async (input, init) => {
  const address = String(input instanceof Request ? input.url : input);
  let status = 0;
  try {
    const answer = await fetch(input, init);
    status = answer.status;
    return answer;
  } finally {
    if (status === 0 || status >= 500) unanswered.set(address, Date.now());
    else unanswered.delete(address);
  }
};

let client: SupabaseClient | undefined;

/**
 * The browser's connection to Supabase. It always acts as the signed-in person, so row-level security
 * decides what it can reach. The sign-in is kept in the browser's own storage, not in a cookie, so it is
 * never sent to the company that hosts these pages.
 */
export function createClient() {
  client ??= connect(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { flowType: "pkce", detectSessionInUrl: false },
    global: { fetch: watchedFetch },
  });
  return client;
}
