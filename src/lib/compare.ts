// Comparing two skin analyses of the same person.
//
// Results from two photos are only set side by side as a change when the photos
// were taken in similar conditions and read by the same engine version. Otherwise
// the pair is marked "not comparable" and no change is shown, because a
// difference could come from the photo rather than the skin.

import { LEVELS, METRIC_INFO, readingValue, type MetricKey, type Reading } from "./metrics";
import { notesBlockComparison, type PhotoNotes } from "./photo-notes";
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
  metrics: { key: MetricKey; reading: Reading }[];
  /** What the AI noticed about the photo itself, when the engine reports it. */
  notes?: PhotoNotes | null;
};

/** Values as shown: a rounded score or a level word. The change is written without judging it. */
export type CompareRow = { key: MetricKey; label: string; a: string | null; b: string | null; change: string | null };

export type Comparison = {
  comparable: boolean;
  /** Why the results can't be compared. Empty when they can. */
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
    reasons.push("The photos were read by different versions of the skin analysis engine, so their results can't be compared.");
  }
  if (notesBlockComparison(a.notes ?? null) || notesBlockComparison(b.notes ?? null)) {
    reasons.push("The AI noted heavy make-up or a filter in one of the photos, which hides skin detail.");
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
  const reading = (p: ComparePhoto, key: MetricKey) => p.metrics.find((x) => x.key === key)?.reading ?? null;
  const rows = keys.map((key) => {
    const [ra, rb] = [reading(a, key), reading(b, key)];
    return {
      key,
      label: METRIC_INFO[key].label,
      a: ra ? readingValue(ra) : null,
      b: rb ? readingValue(rb) : null,
      change: comparable && ra && rb ? changeBetween(ra, rb) : null,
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

/** The change from an earlier reading to a later one: score points, or a move between levels. */
export function changeBetween(a: Reading, b: Reading): string | null {
  if (a.level && b.level) {
    const step = LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level);
    return step === 0 ? "Same" : step < 0 ? "Fewer signs" : "More signs";
  }
  if (a.level === undefined && b.level === undefined) return changeText(Math.round(b.score) - Math.round(a.score));
  return null;
}
