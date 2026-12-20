import "server-only";
import { claudeEngine } from "./claude";
import { demoEngine } from "./demo";
import type { SkinEngine } from "./types";

/**
 * The one place that chooses the skin analysis engine. Claude (Anthropic) runs once an
 * ANTHROPIC_API_KEY is set in the hosting settings; until then the DEMO DATA engine runs.
 * SKIN_ENGINE=demo or SKIN_ENGINE=claude overrides that choice.
 */
export function getEngine(): SkinEngine {
  const chosen = process.env.SKIN_ENGINE || (process.env.ANTHROPIC_API_KEY ? "claude" : "demo");
  switch (chosen) {
    case "demo":
      return demoEngine;
    case "claude":
      return claudeEngine;
    default:
      throw new Error(`Skin engine "${chosen}" is not connected`);
  }
}

export const ENGINE_NAMES: Record<string, string> = {
  demo: demoEngine.name,
  claude: claudeEngine.name,
  perfect_corp: "Perfect Corp AI Skin Analysis",
  haut_ai: "Haut.AI",
};

export const ENGINE_SUPPORTED: Record<string, readonly string[]> = {
  demo: demoEngine.supportedMetrics,
  claude: claudeEngine.supportedMetrics,
};
