import "server-only";
import { demoEngine } from "./demo";
import type { SkinEngine } from "./types";

/**
 * The one place that chooses the skin analysis engine. Real engines (Perfect Corp first,
 * Haut.AI as the alternative) are added here once their accounts and contracts exist,
 * written against their published documentation only.
 */
export function getEngine(): SkinEngine {
  const chosen = process.env.SKIN_ENGINE ?? "demo";
  switch (chosen) {
    case "demo":
      return demoEngine;
    default:
      throw new Error(`Skin engine "${chosen}" is not connected yet`);
  }
}

export const ENGINE_NAMES: Record<string, string> = {
  demo: demoEngine.name,
  perfect_corp: "Perfect Corp AI Skin Analysis",
  haut_ai: "Haut.AI",
};

export const ENGINE_SUPPORTED: Record<string, readonly string[]> = {
  demo: demoEngine.supportedMetrics,
};
