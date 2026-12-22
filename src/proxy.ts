import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

// Only the portal, the clinic and admin areas and sign-in pages. The marketing website in /public is left alone.
export const config = {
  matcher: [
    "/portal/:path*",
    "/clinic/:path*",
    "/admin/:path*",
    "/join/:path*",
    "/register",
    "/login/:path*",
    "/signup",
    "/check-email",
    "/forgot-password",
    "/reset-password",
    "/auth/:path*",
    "/privacy",
  ],
};
