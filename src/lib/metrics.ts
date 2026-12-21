// Everything AEVORO may ever show about skin. The database refuses anything else
// (hydration, firmness, collagen and similar are blocked outright).
export const METRIC_KEYS = [
  "lines",
  "pores",
  "texture",
  "breakouts",
  "redness",
  "spots_pigmentation",
  "radiance",
  "evenness",
  "oiliness",
  "dark_circles",
  "eye_bags",
  "tear_trough",
  "skin_type",
  "skin_age",
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export const ZONES = ["forehead", "left_cheek", "right_cheek", "nose", "chin", "under_eyes"] as const;
export type Zone = (typeof ZONES)[number];

/** Skin age is optional and off unless the business turns it on. */
export const SHOW_SKIN_AGE = process.env.NEXT_PUBLIC_SHOW_SKIN_AGE === "true";

export const METRIC_INFO: Record<MetricKey, { label: string; about: string }> = {
  lines: { label: "Lines and wrinkles", about: "How visible fine lines and wrinkles are in the photo." },
  pores: { label: "Visible pores", about: "How visible pores are, mostly around the nose and cheeks." },
  texture: { label: "Texture", about: "How smooth the skin surface looks in the photo." },
  breakouts: { label: "Blemishes", about: "How many visible spots and blemishes the photo shows." },
  redness: { label: "Redness", about: "How much visible redness the photo shows." },
  spots_pigmentation: { label: "Spots and pigmentation", about: "How visible dark spots and uneven pigment are." },
  radiance: { label: "Radiance", about: "How bright and even the light looks across the skin." },
  evenness: { label: "Evenness of tone", about: "How even the skin tone looks across the face." },
  oiliness: { label: "Shine", about: "How much surface shine the photo shows." },
  dark_circles: { label: "Dark circles", about: "How visible darkness under the eyes is." },
  eye_bags: { label: "Eye bags", about: "How visible puffiness under the eyes is." },
  tear_trough: { label: "Tear trough", about: "How visible the hollow under the eyes is." },
  skin_type: { label: "Skin type", about: "The skin type the photo suggests." },
  skin_age: { label: "Skin age estimate", about: "An estimate from appearance only. It is not your real age." },
};

export const ZONE_LABEL: Record<Zone, string> = {
  forehead: "Forehead",
  left_cheek: "Left cheek",
  right_cheek: "Right cheek",
  nose: "Nose",
  chin: "Chin",
  under_eyes: "Under the eyes",
};

/** Which measurements a screen may show: only what the engine supports, and skin age only when enabled. */
export function isShowable(key: string, supported: readonly string[]): key is MetricKey {
  if (!(METRIC_KEYS as readonly string[]).includes(key)) return false;
  if (!supported.includes(key)) return false;
  if (key === "skin_age" && !SHOW_SKIN_AGE) return false;
  return true;
}

/** Plain words for a 0-100 score where higher means fewer visible signs. */
export function scoreBand(score: number) {
  if (score >= 75) return "Few visible signs";
  if (score >= 55) return "Some visible signs";
  return "More visible signs";
}

/** AI observations give a level, not a score: how visible a sign is in the photo. */
export const LEVELS = ["few", "some", "more"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = {
  few: "Few visible signs",
  some: "Some visible signs",
  more: "More visible signs",
};
export const LEVEL_SHORT: Record<Level, string> = { few: "Few", some: "Some", more: "More" };
export const isLevel = (v: unknown): v is Level => (LEVELS as readonly unknown[]).includes(v);

/** What one stored measurement says: a 0-100 score from a measuring engine, or an AI observation level. */
export type Reading = { score: number; level?: undefined } | { level: Level; score?: undefined };

export function readingOf(row: { score?: unknown; category?: unknown }): Reading | null {
  if (row.score !== null && row.score !== undefined && Number.isFinite(Number(row.score))) return { score: Number(row.score) };
  if (isLevel(row.category)) return { level: row.category };
  return null;
}

/** Plain words for any reading. */
export function readingBand(r: Reading) {
  return r.level ? LEVEL_LABEL[r.level] : scoreBand(r.score);
}

/** Short value for tables and lists: the rounded score, or the level word. */
export function readingValue(r: Reading) {
  return r.level ? LEVEL_SHORT[r.level] : String(Math.round(r.score));
}
