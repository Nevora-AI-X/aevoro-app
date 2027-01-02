import { retrying } from "@/lib/retry";
import { callFunction } from "@/lib/server-functions";
import type { ScanRefusal,ScanResult } from "./scan-result";

/** What the scan function answers. */
type Answer = { ok: true; id: string } | { ok: false; reason: ScanRefusal };

/** Sends a photo for analysis. `href` says where to go next, `messages` puts each refusal into words. */
export async function sendScan(form: FormData, messages: Record<ScanRefusal, string>, href: (id: string) => string): Promise<ScanResult> {
  // Only 503 is sent again: it means nothing was started, so a scan is never recorded or paid for twice.
  const res = await retrying(() => callFunction("scan", form), [503]).catch(() => null);
  const answer: Answer = res?.ok ? await res.json() : { ok: false, reason: "save_failed" };
  if (answer.ok) return { ok: true, id: answer.id, href: href(answer.id) };
  const { reason } = answer;
  return { ok: false, reason, message: messages[reason], retry: reason === "engine_unavailable" || reason === "save_failed" };
}

export type ScanStatus = { isDemo: boolean; allowance: { paused: boolean; limit: number; left: number } | null };

/** Which engine is connected, and what the client has left this month. */
export async function scanStatus(): Promise<ScanStatus> {
  const res = await callFunction("account", { action: "scan-status" });
  if (!res.ok) throw new Error(`Scan status ${res.status}`);
  return res.json();
}
