import type { MetricKey, Zone } from "@/lib/metrics";

/** A point in the photo, as fractions of its width and height (0 to 1). */
export type Point = [number, number];
/** One zone can be several shapes, for example both under-eye areas. */
export type ZoneOutline = Point[][];

export type EngineInput = {
  /** JPEG with all metadata removed. */
  image: Buffer;
  width: number;
  height: number;
  sha256: string;
  /** Face zones found by the capture checks, used by engines that don't return their own map. */
  zones: Partial<Record<Zone, ZoneOutline>>;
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

export type EngineResult = {
  /** Only when the engine itself provides one. AEVORA never makes up an overall score. */
  overall: number | null;
  metrics: EngineMetric[];
  regions: { zone: Zone; outline: ZoneOutline }[];
  raw: Record<string, unknown>;
};

export interface SkinEngine {
  id: "demo" | "perfect_corp" | "haut_ai";
  name: string;
  modelVersion: string;
  isDemo: boolean;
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
