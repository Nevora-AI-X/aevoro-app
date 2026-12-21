import type { Answer, Interpretation } from "@/lib/interpret/engine";
import type { FactorTopic } from "@/lib/knowledge/types";
import { CONCERN_CHOICES, QUESTION_BY_KEY, QUESTIONS, type Question } from "./bank";

/** At most this many questions per sitting, so the questionnaire stays short. */
export const MAX_QUESTIONS = 12;

/**
 * The questions worth asking this client, in order: what matters to them first, then questions
 * for their highest-priority concerns, health questions only with consent. Nobody gets every
 * question; a client with no concern groups gets only the questions asked of everyone.
 */
export function selectQuestions(result: Pick<Interpretation, "concerns">, opts: { healthConsent: boolean }): Question[] {
  const order = result.concerns.map((c) => c.module);
  const allowed = QUESTIONS.filter((q) => opts.healthConsent || !q.health);
  const fixed = allowed.filter((q) => q.askFor === "always");
  // Take turns between the client's concerns (most noticeable first) so every concern gets its
  // own questions. Within a concern, safety (health) questions come first, then the most
  // targeted ones (asked for fewer concerns).
  const queues = order.map((m) =>
    allowed
      .filter((q) => q.askFor !== "always" && (q.askFor as string[]).includes(m))
      .sort((a, b) => Number(!!b.health) - Number(!!a.health) || a.askFor.length - b.askFor.length),
  );
  const room = Math.max(0, MAX_QUESTIONS - fixed.length);
  const forConcerns: Question[] = [];
  while (forConcerns.length < room && queues.some((q) => q.length)) {
    for (const queue of queues) {
      while (queue.length && forConcerns.includes(queue[0])) queue.shift();
      const next = queue.shift();
      if (next && forConcerns.length < room) forConcerns.push(next);
    }
  }
  // What matters to the client first, then their concerns' questions, then health and safety.
  const first = fixed.filter((q) => q.section === "concerns");
  const last = fixed.filter((q) => q.section !== "concerns");
  return [...first, ...forConcerns, ...last];
}

export type StoredAnswer = { value: string | string[] };

const STRENGTH: Record<Answer, number> = { no: 0, unsure: 1, yes: 2 };

/**
 * What the answers mean for each factor topic. When two answers touch one topic, the stronger one
 * counts ("yes" over "unsure" over "no"): one sign of a factor is enough to keep it in view.
 * Unknown questions and options are ignored.
 */
export function topicsFrom(answers: Record<string, StoredAnswer>): Partial<Record<FactorTopic, Answer>> {
  const out: Partial<Record<FactorTopic, Answer>> = {};
  for (const [key, a] of Object.entries(answers)) {
    const q = QUESTION_BY_KEY.get(key);
    if (!q) continue;
    for (const value of [a.value].flat()) {
      const topics = q.options.find((o) => o.value === value)?.topics ?? {};
      for (const [topic, answer] of Object.entries(topics) as [FactorTopic, Answer][]) {
        const before = out[topic];
        if (!before || STRENGTH[answer] > STRENGTH[before]) out[topic] = answer;
      }
    }
  }
  return out;
}

/** The concern groups the client named (at most three, known groups only). */
export function concernsFrom(answers: Record<string, StoredAnswer>): string[] {
  const v = answers.main_concerns?.value;
  const known = new Set(CONCERN_CHOICES.map((c) => c.value));
  return [...new Set([v ?? []].flat())].filter((x) => known.has(x)).slice(0, 3);
}

/** Checks one submitted answer against the bank: known question, known options, one value unless multiple. */
export function validAnswer(key: string, value: unknown): StoredAnswer | null {
  const q = QUESTION_BY_KEY.get(key);
  if (!q) return null;
  const values = [value].flat().filter((v): v is string => typeof v === "string");
  if (!values.length || values.some((v) => !q.options.some((o) => o.value === v))) return null;
  if (!q.multiple) return values.length === 1 ? { value: values[0] } : null;
  const unique = [...new Set(values)];
  if (q.key === "main_concerns" && unique.length > 3) return null;
  if (unique.includes("none") && unique.length > 1) return null;
  return { value: unique };
}
