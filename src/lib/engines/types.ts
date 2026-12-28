import type { AreaOutline,DermArea } from "@/lib/face-areas";
import type { Pixels } from "@/lib/jpeg";
import type { MetricKey,Zone } from "@/lib/metrics";

/** A point in the photo, as fractions of its width and height (0 to 1). */
export type Point = [number, number];
/** One zone can be several shapes, for example both under-eye areas. */
export type ZoneOutline = Point[][];

export type EngineInput = {
  /** The photo's pixels, upright. */
  pixels: Pixels;
  width: number;
  height: number;
  sha256: string;
  /** Face zones found by the capture checks, used by engines that don't return their own map. */
  zones: Partial<Record<Zone, ZoneOutline>>;
  /** The twelve DERM IQ regions from the photo checks, when the capture sent them. */
  areas?: Partial<Record<DermArea, AreaOutline>>;
};

export type EngineMetric = {
  key: MetricKey;
  zone?: Zone | "whole";
  /** 0 to 100, higher means fewer visible signs. */
  score?: number;
  estimate?: number;
  category?: string;
  /** The engine's own name for this measurement, kept for traceability. */
  providerLabel: string;
};

/** What one paid AI call used, for the monthly limits and the spending cap. */
export type EngineUsage = { model: string; inputTokens: number; outputTokens: number; costUsd: number };

export type EngineResult = {
  /** Only when the engine itself provides one. AEVORO never makes up an overall score. */
  overall: number | null;
  metrics: EngineMetric[];
  regions: { zone: Zone; outline: ZoneOutline }[];
  raw: Record<string, unknown>;
  /** Set by engines that charge per call. */
  usage?: EngineUsage;
};

export interface SkinEngine {
  id: "demo" | "perfect_corp" | "haut_ai" | "claude";
  name: string;
  modelVersion: string;
  isDemo: boolean;
  /** Each call costs money: the monthly limits and the spending cap apply before it runs. */
  metered: boolean;
  /** "scores" (0 to 100, measured) or "levels" (AI observations: few, some or more visible signs). */
  readings: "scores" | "levels";
  /** The only measurements this engine really produces. Nothing else is ever shown. */
  supportedMetrics: readonly MetricKey[];
  analyze(input: EngineInput, signal: AbortSignal): Promise<EngineResult>;
}

/** The engine could not be reached or did not answer in time. Nothing is saved. */
export class EngineUnavailableError extends Error {
  constructor(message = "The skin analysis engine is not responding") {
    super(message);
    this.name = "EngineUnavailableError";
  }
}

/**
 * The engine answered but gave no observations: the photo doesn't show one real face, the model
 * declined, or its answer couldn't be read. Nothing is saved, but the call was paid for, so its
 * usage is recorded.
 */
export class EngineNoResultError extends Error {
  constructor(
    readonly outcome: "unusable" | "refused" | "failed",
    readonly usage: EngineUsage,
  ) {
    super(
      outcome === "unusable"
        ? "The photo doesn't show one real face"
        : outcome === "refused"
          ? "The model declined the photo"
          : "The answer couldn't be read",
    );
    this.name = "EngineNoResultError";
  }
}
