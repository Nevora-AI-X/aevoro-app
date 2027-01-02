import { CLAUDE_SIGNS, DEMO_SIGNS } from "./signs";

/** What people see as the engine's name, for every engine a stored analysis can come from. */
export const ENGINE_NAMES: Record<string, string> = {
  demo: "AEVORO demo engine (DEMO DATA)",
  claude: "Claude Haiku 5.5 by Anthropic (AI observations)",
  perfect_corp: "Perfect Corp AI Skin Analysis",
  haut_ai: "Haut.AI",
};

/** The only measurements each engine really produces. Nothing else is ever shown. */
export const ENGINE_SUPPORTED: Record<string, readonly string[]> = { demo: DEMO_SIGNS, claude: CLAUDE_SIGNS };
