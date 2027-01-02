import "server-only";
import { claudeEngine } from "./claude";
import { demoEngine } from "./demo";
import type { SkinEngine } from "./types";

/**
 * The one place that chooses the skin analysis engine. Claude (Anthropic) runs once an
 * ANTHROPIC_API_KEY is set for the server functions; until then the DEMO DATA engine runs.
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
