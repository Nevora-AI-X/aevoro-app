// The knowledge modules the interpretation engine reads. All DRAFT until a named professional
// approves them; drafts appear only in previews, never in a real client report.

import type { RegionSign } from "@/lib/engines/regions";
import { blemishes } from "./draft/blemishes";
import { dryness } from "./draft/dryness";
import { lines } from "./draft/lines";
import { pigmentation } from "./draft/pigmentation";
import { poresShine } from "./draft/pores-shine";
import { redness } from "./draft/redness";
import { texture } from "./draft/texture";
import { tone } from "./draft/tone";
import { underEye } from "./draft/under-eye";
import { REFERENCE_BY_KEY } from "./references";
import type { EvidenceLevel, KnowledgeModule, Statement } from "./types";

export const MODULES: KnowledgeModule[] = [pigmentation, blemishes, lines, poresShine, redness, dryness, underEye, tone, texture];

export function moduleFor(sign: RegionSign): KnowledgeModule | undefined {
  return MODULES.find((m) => m.signs.includes(sign));
}

/** Same words the database refuses in client wording. */
export const CONDITION_NAMES = /(melasma|rosacea|eczema|dermatitis|psoriasis|melanoma|carcinoma|cancer|lupus|acne vulgaris)/i;

/** Wording that would present general skin science as a measurement of this client. */
const MEASURED_CLAIM =
  /\b(your|the client's)\s+(collagen|elastin|hydration|moisture level|barrier|sebum|oil level|hormones?|pigment depth)\b|\b(we|this scan|the scan|vyra)\s+(measured|measures|detected low|detected high)\b/i;

/** Words that turn a possible factor into a stated cause or blame. */
const CAUSE_CLAIM = /\b(caused by|is due to|because you|you are doing|your fault)\b/i;

const RANK: EvidenceLevel[] = ["expert_opinion", "reference_text", "case_series", "cohort", "rct", "systematic_review", "guideline"];

/**
 * Problems that would stop a module being approved or used. The tests require an empty list;
 * the review sheet shows the same checks to the approving professional.
 */
export function knowledgeProblems(modules: KnowledgeModule[] = MODULES): string[] {
  const problems: string[] = [];
  const keys = new Set<string>();
  const signs = new Set<string>();
  for (const m of modules) {
    for (const s of m.signs) {
      if (signs.has(s)) problems.push(`${s} is in two modules`);
      signs.add(s);
    }
    for (const kind of ["mechanism", "factors", "questions", "home_care", "daily_impact"] as const) {
      if (!m.statements.some((s) => s.kind === kind && s.audience === "client")) problems.push(`${m.key}: no client ${kind}`);
    }
    for (const s of m.statements) problems.push(...statementProblems(m.key, s, keys));
  }
  return problems;
}

function statementProblems(module: string, s: Statement, keys: Set<string>): string[] {
  const out: string[] = [];
  const at = `${module}.${s.key}`;
  if (!/^[a-z][a-z0-9_]{2,60}$/.test(s.key)) out.push(`${at}: bad key`);
  if (keys.has(s.key)) out.push(`${at}: duplicate key`);
  keys.add(s.key);
  if (s.body.length < 10 || s.body.length > 2000) out.push(`${at}: length`);
  if (s.refs.length === 0) out.push(`${at}: no reference`);
  const refs = s.refs.map((k) => REFERENCE_BY_KEY.get(k));
  if (refs.some((r) => !r)) out.push(`${at}: unknown reference`);
  const strongest = Math.max(...refs.map((r) => (r ? RANK.indexOf(r.evidence) : -1)));
  if (RANK.indexOf(s.evidence) > strongest) out.push(`${at}: evidence stronger than its references`);
  if (s.audience === "client") {
    if (CONDITION_NAMES.test(s.body)) out.push(`${at}: names a condition`);
    if (s.kind === "differentials" || s.kind === "referral") out.push(`${at}: staff-only kind`);
    if (MEASURED_CLAIM.test(s.body)) out.push(`${at}: reads as a measurement`);
    if (CAUSE_CLAIM.test(s.body)) out.push(`${at}: states a cause`);
  }
  if (s.kind === "daily_impact" && !s.slot) out.push(`${at}: daily impact without a time of day`);
  if (s.kind === "factors" && !s.topic) out.push(`${at}: factor without a topic`);
  if (/microneedl/i.test(s.body) && s.audience === "client") out.push(`${at}: names a procedure to the client`);
  return out;
}
