// Comparing two skin analyses of the same person.
//
// Scores from two photos are only set side by side as a change when the photos
// were taken in similar conditions and read by the same engine version. Otherwise
// the pair is marked "not comparable" and no change is shown, because a
// difference could come from the photo rather than the skin.

import { METRIC_INFO, type MetricKey } from "./metrics";
import type { Timing } from "./treatments";

export type CaptureInfo = {
  source?: string;
  measures?: { yaw?: number; pitch?: number; faceWidth?: number; brightness?: number };
  server?: { brightness?: number };
};

export type ComparePhoto = {
  id: string;
  provider: string;
  modelVersion: string;
  assessedAt: string;
  capture: CaptureInfo;
  timing: Timing | null;
  metrics: { key: MetricKey; score: number }[];
};

export type CompareRow = { key: MetricKey; label: string; a: number | null; b: number | null; change: number | null };

export type Comparison = {
  comparable: boolean;
  /** Why the scores can't be compared. Empty when they can. */
  reasons: string[];
  /** Things to keep in mind even when they can. */
  cautions: string[];
  rows: CompareRow[];
  daysApart: number;
};

/** How far apart two photos may be before they stop being comparable. */
export const LIMITS = {
  /** Mean brightness of the stored photo, 0 to 255. */
  brightness: 25,
  /** Head turn left or right, in degrees. */
  yaw: 10,
  /** Head tilt up or down, in degrees. */
  pitch: 15,
  /** Face width as a share of the photo width. */
  faceWidth: 0.12,
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const brightness = (c: CaptureInfo) => num(c.server?.brightness) ?? num(c.measures?.brightness);

/** Compares an earlier analysis (a) with a later one (b). */
export function compareAssessments(a: ComparePhoto, b: ComparePhoto): Comparison {
  const reasons: string[] = [];
  const cautions: string[] = [];

  if (a.id === b.id) reasons.push("These are the same analysis. Choose two different ones.");
  if (a.provider !== b.provider || a.modelVersion !== b.modelVersion) {
    reasons.push("The photos were read by different versions of the skin analysis engine, so their scores can't be compared.");
  }

  const [ba, bb] = [brightness(a.capture), brightness(b.capture)];
  const [ya, yb] = [num(a.capture.measures?.yaw), num(b.capture.measures?.yaw)];
  const [pa, pb] = [num(a.capture.measures?.pitch), num(b.capture.measures?.pitch)];
  const [wa, wb] = [num(a.capture.measures?.faceWidth), num(b.capture.measures?.faceWidth)];

  if (ba === undefined || bb === undefined || ya === undefined || yb === undefined || pa === undefined || pb === undefined) {
    reasons.push("The photo conditions weren't recorded for one of the photos, so a fair comparison can't be checked.");
  } else {
    if (Math.abs(ba - bb) > LIMITS.brightness) reasons.push("The light was very different in the two photos.");
    if (Math.abs(ya - yb) > LIMITS.yaw) reasons.push("The head was turned differently in the two photos.");
    if (Math.abs(pa - pb) > LIMITS.pitch) reasons.push("The head was tilted differently in the two photos.");
  }

  if (wa !== undefined && wb !== undefined && Math.abs(wa - wb) > LIMITS.faceWidth) {
    cautions.push("The face was closer to the camera in one photo, so fine detail may look different.");
  }
  const uploads = [a, b].filter((p) => p.capture.source === "upload").length;
  if (uploads === 2) cautions.push("Both photos were chosen from a device, so they may come from different cameras.");
  else if (uploads === 1) cautions.push("One photo was chosen from a device, so it may come from a different camera.");
  if (a.timing === "after" || b.timing === "after") {
    cautions.push(
      "A photo taken straight after a treatment can show short-term changes, so it may look different from a photo taken on another day.",
    );
  }

  const comparable = reasons.length === 0;
  const keys = [...new Set([...a.metrics, ...b.metrics].map((m) => m.key))].sort(
    (x, y) => Object.keys(METRIC_INFO).indexOf(x) - Object.keys(METRIC_INFO).indexOf(y),
  );
  const score = (p: ComparePhoto, key: MetricKey) => {
    const m = p.metrics.find((x) => x.key === key);
    return m ? Math.round(m.score) : null;
  };
  const rows = keys.map((key) => {
    const [sa, sb] = [score(a, key), score(b, key)];
    return {
      key,
      label: METRIC_INFO[key].label,
      a: sa,
      b: sb,
      change: comparable && sa !== null && sb !== null ? sb - sa : null,
    };
  });

  const daysApart = Math.round(Math.abs(Date.parse(b.assessedAt) - Date.parse(a.assessedAt)) / 86_400_000);
  return { comparable, reasons, cautions, rows, daysApart };
}

/** A change in score, written without implying better or worse. */
export function changeText(change: number | null) {
  if (change === null) return "—";
  if (change === 0) return "0";
  return change > 0 ? `+${change}` : `−${Math.abs(change)}`;
}
