import type { EvidenceLevel, Statement, StatementKind } from "../types";

type Extra = Pick<Statement, "when" | "topic" | "slot" | "sign">;

/** A wording block the client may read. */
export const client = (key: string, kind: StatementKind, body: string, evidence: EvidenceLevel, refs: string[], extra: Extra = {}): Statement => ({
  key,
  audience: "client",
  kind,
  body,
  evidence,
  refs,
  ...extra,
});

/** A wording block for the therapist only (may name conditions to consider, never as a diagnosis). */
export const staff = (key: string, kind: StatementKind, body: string, evidence: EvidenceLevel, refs: string[], extra: Extra = {}): Statement => ({
  key,
  audience: "staff",
  kind,
  body,
  evidence,
  refs,
  ...extra,
});
