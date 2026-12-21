// The DERM IQ knowledge base: reviewed wording blocks that the interpretation engine assembles
// for each client. The AI never writes this text.
//
// The shapes match the database (knowledge_modules, knowledge_statements, knowledge_references),
// so approved content can be loaded there with its approval record. Selection data (which
// region, grade, feature or answer a block is for) is code, reviewed with the code; the wording
// is content, reviewed by the approving professional. Every block starts as a DRAFT and appears
// only in previews until a named professional approves its module.

import type { DermArea } from "@/lib/face-areas";
import type { RegionSign } from "@/lib/engines/regions";

export type EvidenceLevel =
  | "guideline"
  | "systematic_review"
  | "rct"
  | "cohort"
  | "case_series"
  | "expert_opinion"
  | "reference_text";

export type Reference = {
  key: string;
  source: "dermnet" | "aad" | "pubmed" | "ncbi" | "guideline" | "textbook" | "other";
  title: string;
  citation: string;
  url: string;
  evidence: EvidenceLevel;
  accessedOn: string;
};

export type StatementKind =
  | "definition"
  | "mechanism"
  | "visible_features"
  | "factors"
  | "differentials"
  | "questions"
  | "treatment_considerations"
  | "safety"
  | "referral"
  | "over_time"
  | "home_care"
  | "daily_impact"
  | "routine_step"
  | "lifestyle"
  | "coach_answer"
  | "progress";

/** Topics a contributing factor or a question belongs to, shared with the questionnaire. */
export type FactorTopic =
  | "uv"
  | "sunscreen"
  | "past_blemishes"
  | "hormonal"
  | "irritation"
  | "cleansing"
  | "product_suitability"
  | "heavy_products"
  | "diet"
  | "whey"
  | "stress"
  | "sleep"
  | "smoking"
  | "genetics"
  | "oil_activity"
  | "heat"
  | "environment"
  | "moisturising"
  | "anatomy"
  | "allergies"
  | "photoageing"
  | "friction"
  | "makeup";

/** When in the day a daily-impact block applies (the "How your skin may be affecting your daily routine" section). */
export type DaySlot = "morning" | "day" | "makeup" | "sun" | "evening" | "maintenance";

export type Statement = {
  key: string;
  audience: "client" | "staff";
  kind: StatementKind;
  /** Plain wording. {where} is replaced with the regions it applies to, in the client's words. */
  body: string;
  evidence: EvidenceLevel;
  refs: string[];
  /** Selection, used by the engine. Omitted fields match anything. */
  when?: {
    regions?: DermArea[];
    features?: string[];
    minGrade?: number;
    /** Only when the sign shows on both sides, or on several regions. */
    pattern?: "both_sides" | "one_side" | "several_regions";
  };
  topic?: FactorTopic;
  slot?: DaySlot;
  /** In a module with several signs, the sign this block is about ({where} then names only its regions). */
  sign?: RegionSign;
};

export type KnowledgeModule = {
  key: string;
  version: number;
  title: string;
  /** Region signs this module interprets. */
  signs: RegionSign[];
  status: "draft" | "approved";
  approvedBy?: string;
  approvedOn?: string;
  statements: Statement[];
};
