// Phase 8: the progress tracker. Follows each concern group across a client's scans.
//
// Rules it keeps:
// - A change is shown only between photos the existing comparison rules call comparable (same
//   engine version, similar light and head position, no heavy make-up or filter). Otherwise it
//   says why not, and shows no change: a difference could come from the photo, not the skin.
// - Only regions the AI could judge in BOTH photos are counted.
// - Changes in the client's answers are listed as things that happened alongside, never as the
//   cause: skin changes for many reasons.
// - It shows what the photos show ("less visible"), never "improved", "worse" or a score.

import { compareAssessments, type ComparePhoto } from "@/lib/compare";
import type { RegionFinding, RegionSign } from "@/lib/engines/regions";
import type { Answer } from "@/lib/interpret/engine";
import { moduleFor } from "@/lib/knowledge";
import type { FactorTopic } from "@/lib/knowledge/types";
import { LIFESTYLE } from "@/lib/plan/catalogue";
import { topicsFrom, type StoredAnswer } from "@/lib/questionnaire/select";

export type ProgressScan = {
  photo: ComparePhoto;
  findings: RegionFinding[];
  answers: Record<string, StoredAnswer>;
};

export type Direction = "less_visible" | "about_the_same" | "more_visible";

export type ConcernProgress = {
  module: string;
  title: string;
  /** Total grade of the signs, over regions judged in both scans. */
  before: number;
  after: number;
  /** How many region-sign pairs were judged in both. */
  regions: number;
  direction: Direction;
  text: string;
};

export type Progress = {
  baselineId: string | null;
  latestId: string;
  comparable: boolean;
  reasons: string[];
  cautions: string[];
  daysApart: number;
  concerns: ConcernProgress[];
  alongside: string[];
  note: string;
};

/** A total change smaller than this (in grade steps, 0-4 per region) reads as "about the same". */
export const MIN_CHANGE = 2;

export const PROGRESS_NOTE =
  "These are changes in what the photos show. Skin changes for many reasons, including the season, hormones, sleep and the photo itself, so AEVORO can't tell what caused them.";

const key = (f: RegionFinding) => `${f.area}:${f.concern}`;
const judged = (f: RegionFinding) => f.grade !== null && f.visibility !== "hidden";

function concernChanges(a: RegionFinding[], b: RegionFinding[]): ConcernProgress[] {
  const later = new Map(b.filter(judged).map((f) => [key(f), f]));
  const byModule = new Map<string, { title: string; before: number; after: number; regions: number }>();
  for (const f of a.filter(judged)) {
    const g = later.get(key(f));
    const m = moduleFor(f.concern as RegionSign);
    if (!g || !m) continue;
    const row = byModule.get(m.key) ?? { title: m.title, before: 0, after: 0, regions: 0 };
    row.before += f.grade!;
    row.after += g.grade!;
    row.regions++;
    byModule.set(m.key, row);
  }
  return [...byModule.entries()]
    .filter(([, r]) => r.before > 0 || r.after > 0)
    .map(([module, r]) => {
      const diff = r.after - r.before;
      const direction: Direction = diff <= -MIN_CHANGE ? "less_visible" : diff >= MIN_CHANGE ? "more_visible" : "about_the_same";
      const text =
        direction === "less_visible"
          ? `${r.title}: looks less visible in the latest photo.`
          : direction === "more_visible"
            ? `${r.title}: looks more visible in the latest photo.`
            : `${r.title}: looks about the same.`;
      return { module, title: r.title, before: r.before, after: r.after, regions: r.regions, direction, text };
    })
    .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before) || x.title.localeCompare(y.title));
}

/** What changed in the client's own answers between two scans, in plain words. */
export function answerChanges(before: Record<string, StoredAnswer>, after: Record<string, StoredAnswer>): string[] {
  const [a, b] = [topicsFrom(before), topicsFrom(after)];
  const out: string[] = [];
  for (const tip of LIFESTYLE) {
    const [x, y]: (Answer | undefined)[] = [a[tip.topic as FactorTopic], b[tip.topic as FactorTopic]];
    if (!x || !y || x === y || x === "unsure" || y === "unsure") continue;
    if (tip.topic === "sunscreen") out.push(y === "no" ? "You told us you now use sunscreen more regularly." : "You told us you use sunscreen less often than before.");
    else out.push(`Your answers about ${tip.title.toLowerCase()} changed between these scans.`);
  }
  return out;
}

/**
 * Progress from the earliest scan that can be fairly compared with the latest one.
 * Scans are in any order; the latest is the newest by date.
 */
export function trackProgress(scans: ProgressScan[]): Progress | null {
  if (scans.length < 2) return null;
  const sorted = [...scans].sort((x, y) => Date.parse(x.photo.assessedAt) - Date.parse(y.photo.assessedAt));
  const latest = sorted.at(-1)!;
  const earlier = sorted.slice(0, -1);
  const baseline = earlier.find((s) => compareAssessments(s.photo, latest.photo).comparable) ?? null;
  const pair = compareAssessments((baseline ?? earlier[0]).photo, latest.photo);
  return {
    baselineId: baseline?.photo.id ?? null,
    latestId: latest.photo.id,
    comparable: !!baseline,
    reasons: baseline ? [] : pair.reasons,
    cautions: pair.cautions,
    daysApart: pair.daysApart,
    concerns: baseline ? concernChanges(baseline.findings, latest.findings) : [],
    alongside: baseline ? answerChanges(baseline.answers, latest.answers) : [],
    note: PROGRESS_NOTE,
  };
}
