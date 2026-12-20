import "server-only";
import { headers } from "next/headers";

/** This app's own address, for links in messages and emails (https://aevoro.netlify.app in production). */
export async function siteOrigin() {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}
