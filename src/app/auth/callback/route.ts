import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/validation";

/** Finishes email confirmation and password-reset links (PKCE code exchange). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  // Supabase says so when the link was already used or is too old; then nothing was confirmed.
  // Otherwise the link was good but opened in another browser, so a sign-up confirmation still counts.
  const refused = !code || searchParams.has("error");
  const fallback = next === "/reset-password" ? "/forgot-password" : refused ? "/confirm-email?link=expired" : "/login?confirmed=1";
  return NextResponse.redirect(new URL(fallback, origin));
}
