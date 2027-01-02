import type { ScanFailure } from "./record";

/** Why the scan function saved nothing. The page turns it into words. */
export type ScanRefusal = ScanFailure | "age" | "capture" | "visit";

/** What a scan submission returns to the screen: where to go next, or a message to show. */
export type ScanResult =
  | { ok: true; id: string; href: string }
  | { ok: false; reason: string; message: string; retry: boolean };
