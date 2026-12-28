import type { MetricKey } from "@/lib/metrics";

/** The signs each engine can report. Kept apart from the engines so pages can name them without loading server code. */
export const DEMO_SIGNS = [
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
] as const satisfies readonly MetricKey[];

export const CLAUDE_SIGNS = [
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
] as const satisfies readonly MetricKey[];
