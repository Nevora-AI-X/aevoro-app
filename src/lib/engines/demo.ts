import type { MetricKey, Zone } from "@/lib/metrics";
import { DERM_AREAS } from "@/lib/face-areas";
import { SIGN_FEATURES, SIGNS_BY_AREA, type RegionFinding } from "./regions";
import { EngineUnavailableError, type EngineInput, type EngineResult, type SkinEngine } from "./types";

/**
 * DEMO DATA engine for building and testing. It does NOT analyse skin.
 * Its numbers come from the photo's fingerprint, so the same photo gives the same
 * numbers, and every result it makes is stored and shown as DEMO DATA.
 */
const SUPPORTED = [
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

const ZONE_METRICS: [MetricKey, Zone][] = [
  ["lines", "forehead"],
  ["pores", "nose"],
  ["pores", "left_cheek"],
  ["pores", "right_cheek"],
  ["redness", "left_cheek"],
  ["redness", "right_cheek"],
  ["breakouts", "chin"],
  ["dark_circles", "under_eyes"],
];

function seeded(hex: string) {
  let a = parseInt(hex.slice(0, 8), 16) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const demoEngine: SkinEngine = {
  id: "demo",
  name: "AEVORO demo engine (DEMO DATA)",
  modelVersion: "demo-1",
  isDemo: true,
  metered: false,
  readings: "scores",
  supportedMetrics: SUPPORTED,
  async analyze(input: EngineInput, signal: AbortSignal): Promise<EngineResult> {
    // Lets tests and staff rehearse an outage: nothing must be saved when this happens.
    if (process.env.AEVORO_DEMO_ENGINE === "down") throw new EngineUnavailableError();
    await new Promise((resolve) => setTimeout(resolve, 600));
    if (signal.aborted) throw new EngineUnavailableError("The demo engine timed out");

    const next = seeded(input.sha256);
    const value = () => Math.round((45 + next() * 45) * 10) / 10;
    const whole = SUPPORTED.map((key) => ({ key, zone: "whole" as const, score: value(), providerLabel: `demo_${key}` }));
    // Zone numbers stay close to the whole-face number, so the demo reads consistently.
    const near = (key: MetricKey) => {
      const base = whole.find((m) => m.key === key)!.score;
      return Math.round(Math.min(100, Math.max(0, base + (next() - 0.5) * 14)) * 10) / 10;
    };
    const zoned = ZONE_METRICS.filter(([, zone]) => input.zones[zone]).map(([key, zone]) => ({
      key,
      zone,
      score: near(key),
      providerLabel: `demo_${key}_${zone}`,
    }));
    // Region findings in the DERM IQ format, also DEMO DATA: made-up grades for the regions the
    // photo checks found, so screens and reports can be built and tested end to end.
    const regionFindings: RegionFinding[] = DERM_AREAS.filter((area) => input.areas?.[area]?.length).flatMap((area) =>
      SIGNS_BY_AREA[area].map((concern) => {
        const grade = Math.min(4, Math.floor(next() * 4.6));
        const options: readonly string[] = SIGN_FEATURES[concern];
        const features = grade ? options.filter(() => next() < 0.3).slice(0, 2) : [];
        return {
          area,
          concern,
          grade,
          spread: grade === 0 ? ("none" as const) : grade === 1 ? ("single" as const) : grade >= 4 ? ("widespread" as const) : ("scattered" as const),
          features,
          visibility: "full" as const,
          confidence: "high" as const,
        };
      }),
    );

    const regions = (Object.entries(input.zones) as [Zone, EngineInput["zones"][Zone]][])
      .filter(([, outline]) => outline && outline.length)
      .map(([zone, outline]) => ({ zone, outline: outline! }));

    return {
      overall: null,
      metrics: [...whole, ...zoned],
      regions,
      raw: {
        engine: "demo",
        demo: true,
        note: "DEMO DATA: not a skin analysis",
        seed: input.sha256.slice(0, 8),
        region_findings: regionFindings,
        referrals: [],
      },
    };
  },
};
