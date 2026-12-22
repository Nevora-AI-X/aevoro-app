// Phase 6: the client's daily routine, lifestyle plan and Top 5 actions, assembled from reviewed
// content (catalogue.ts) by fixed rules. Deterministic: the same findings and answers always give
// the same plan. No AI writes any of it, nothing is prescribed, and nothing about the client's
// habits is assumed: lifestyle tips appear only when the client's own answers point to them.

import type { Answer, Interpretation } from "@/lib/interpret/engine";
import type { FactorTopic } from "@/lib/knowledge/types";
import type { StoredAnswer } from "@/lib/questionnaire/select";
import { LIFESTYLE, PLAN_STATUS, PLAN_VERSION, STEP_BY_KEY, STEPS, type LifestyleTip, type ProductStep, type RoutineSlot } from "./catalogue";

/** At most this many active ingredients are suggested, so the routine stays gentle. */
export const MAX_ACTIVES = 2;

export type RoutineStep = ProductStep & { alreadyUsing: boolean };

export type Action = { key: string; text: string; why: string };

export type Plan = {
  status: typeof PLAN_STATUS;
  version: string;
  routine: Record<RoutineSlot, RoutineStep[]>;
  /** Safety notes shown above the routine. */
  notes: string[];
  lifestyle: { forYou: LifestyleTip[]; toDiscuss: LifestyleTip[] };
  top5: Action[];
};

/** Which actives suit each concern group, best first (reviewed with the content). */
const PREFERRED: Record<string, string[]> = {
  pigmentation: ["niacinamide", "vitamin_c", "retinol"],
  lines: ["retinol", "vitamin_c"],
  tone: ["vitamin_c", "niacinamide"],
  texture: ["exfoliant", "retinol"],
  pores_shine: ["niacinamide", "exfoliant"],
  blemishes: ["benzoyl", "exfoliant", "niacinamide"],
  redness: ["niacinamide"],
};

/** The client's current active products (care_actives), as step keys. */
const ACTIVE_ANSWER: Record<string, string> = { retinoid: "retinol", acids: "exfoliant", vitamin_c: "vitamin_c", benzoyl: "benzoyl" };

const one = (answers: Record<string, StoredAnswer>, key: string) => {
  const v = answers[key]?.value;
  return typeof v === "string" ? v : undefined;
};

export function buildPlan(input: {
  result: Pick<Interpretation, "concerns" | "medicalCheck">;
  answers?: Record<string, StoredAnswer>;
  topics?: Partial<Record<FactorTopic, Answer>>;
}): Plan {
  const answers = input.answers ?? {};
  const topics = input.topics ?? {};
  const rank = { P1: 0, P2: 1, P3: 2 } as const;
  const modules = [...input.result.concerns]
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank[a.c.priority] - rank[b.c.priority] || a.i - b.i)
    .map(({ c }) => c.module);
  const has = (...m: string[]) => m.some((x) => modules.includes(x));

  const pregnant = one(answers, "health_pregnancy") === "yes";
  const reactive = one(answers, "care_sting") === "often";
  const medicines = ["yes", "unsure"].includes(one(answers, "health_medicines") ?? "");
  const using = new Set([answers.care_actives?.value ?? []].flat().map((v) => ACTIVE_ANSWER[v]).filter(Boolean));

  const notes: string[] = [];
  if (input.result.medicalCheck.length)
    notes.push("Please have a doctor look at the area flagged in your report before you start any new active product.");
  if (pregnant)
    notes.push("Because you are pregnant, trying or breastfeeding, retinoids are left out. Check any new product with your doctor or midwife.");
  if (reactive)
    notes.push("Because products often sting or burn on your skin, stronger actives are left out. Start with the basics and add one product at a time.");
  if (medicines)
    notes.push("Because you take, or may take, medicines for your skin or health, check with your doctor or pharmacist before adding active products.");

  // The basics, for everyone.
  const chosen: ProductStep[] = [STEP_BY_KEY.get("gentle_cleanser")!];
  const dry = has("dryness", "redness", "lines", "texture") || topics.cleansing === "yes" || topics.moisturising === "yes";
  chosen.push(STEP_BY_KEY.get(dry ? "moisturiser_rich" : "moisturiser_light")!);
  chosen.push(STEP_BY_KEY.get("sunscreen")!);
  if (has("pigmentation", "tone", "lines") || topics.uv === "yes") chosen.push(STEP_BY_KEY.get("sunscreen_reapply")!);
  if (has("under_eye")) chosen.push(STEP_BY_KEY.get("eye_care")!);

  // Actives: what the client already uses first (never a second product of the same kind), then
  // the best match for their highest-priority concerns. Never two that clash.
  const allowed = (s: ProductStep) => !(pregnant && s.avoidInPregnancy) && !(reactive && s.avoidIfReactive);
  const actives: ProductStep[] = [];
  const clashes = (s: ProductStep) => actives.some((a) => a.notWith.includes(s.key) || s.notWith.includes(a.key));
  for (const key of using) {
    const s = STEP_BY_KEY.get(key)!;
    if (allowed(s) && !clashes(s) && actives.length < MAX_ACTIVES) actives.push(s);
  }
  // Without medical clearance (a flagged area, or medicines), only the client's own actives stay.
  // Otherwise take turns between the concerns, highest priority first, one active each.
  if (!input.result.medicalCheck.length && !medicines) {
    const queues = modules.map((m) => (PREFERRED[m] ?? []).map((k) => STEP_BY_KEY.get(k)!));
    for (let round = 0; round < 3 && actives.length < MAX_ACTIVES; round++) {
      for (const q of queues) {
        if (actives.length >= MAX_ACTIVES) break;
        if (q.some((s) => actives.includes(s)) && round === 0) continue;
        const s = q.find((x) => !actives.includes(x) && allowed(x) && !clashes(x));
        if (s) actives.push(s);
      }
    }
  }
  chosen.push(...actives);

  const routine = { morning: [], day: [], evening: [] } as Record<RoutineSlot, RoutineStep[]>;
  const order = (s: ProductStep) => STEPS.indexOf(s);
  const layer = ["gentle_cleanser", "vitamin_c", "niacinamide", "exfoliant", "retinol", "benzoyl", "eye_care", "moisturiser_light", "moisturiser_rich", "sunscreen"];
  for (const slot of ["morning", "day", "evening"] as RoutineSlot[]) {
    routine[slot] = chosen
      .filter((s) => s.slots.includes(slot))
      .sort((a, b) => (layer.indexOf(a.key) + 1 || 99) - (layer.indexOf(b.key) + 1 || 99) || order(a) - order(b))
      .map((s) => ({ ...s, alreadyUsing: using.has(s.key) }));
  }

  // Lifestyle: "yes" answers are tips for this client; "not sure" ones are for the consultation.
  const forYou = LIFESTYLE.filter((t) => topics[t.topic] === "yes");
  const toDiscuss = LIFESTYLE.filter((t) => topics[t.topic] === "unsure");

  const top5 = topActions({ result: input.result, actives, using, forYou, spfDaily: one(answers, "sun_daily_spf") === "daily" });
  return { status: PLAN_STATUS, version: PLAN_VERSION, routine, notes, lifestyle: { forYou, toDiscuss }, top5 };
}

function topActions(x: {
  result: Pick<Interpretation, "concerns" | "medicalCheck">;
  actives: ProductStep[];
  using: Set<string>;
  forYou: LifestyleTip[];
  spfDaily: boolean;
}): Action[] {
  const out: Action[] = [];
  const add = (a: Action) => {
    if (out.length < 5 && !out.some((o) => o.key === a.key)) out.push(a);
  };
  for (const m of x.result.medicalCheck)
    add({ key: `doctor_${m.area}`, text: `Have a doctor check the area on your ${m.label.toLowerCase()}.`, why: m.reason });
  add(
    x.spfDaily
      ? { key: "sunscreen", text: "Keep up your daily sunscreen, and top it up when you are outdoors.", why: "You already use it every day: it is the single most useful habit." }
      : { key: "sunscreen", text: "Use a broad-spectrum SPF 30+ sunscreen every morning.", why: "Daylight is one of the main causes of uneven tone, spots and lines over time." },
  );
  for (const s of x.actives)
    add(
      x.using.has(s.key)
        ? { key: s.key, text: `Keep using your ${s.short} as directed.`, why: s.benefit }
        : { key: s.key, text: `Consider adding a ${s.short}, one new product at a time.`, why: s.benefit },
    );
  for (const t of x.forYou) add({ key: t.key, text: t.text, why: `${t.title}: from your answers.` });
  add({ key: "gentle_routine", text: "Cleanse gently and moisturise every morning and evening.", why: "A simple, steady routine is the base for everything else." });
  const p1 = x.result.concerns.find((c) => c.priority === "P1");
  if (p1) add({ key: "consultation", text: `Talk to your skin professional about ${p1.title.toLowerCase()}.`, why: "It is the most noticeable concern in this photo." });
  add({ key: "review", text: "Take a new scan in 8 to 12 weeks in the same light to see how your skin is doing.", why: "Changes in skin take weeks to show." });
  return out;
}

/** Checks therapist-edited Top 5 text: 1 to 5 items, each 5 to 200 characters. Returns null when invalid. */
export function validTop5(items: unknown): string[] | null {
  if (!Array.isArray(items)) return null;
  const clean = items.map((i) => (typeof i === "string" ? i.trim().replace(/\s+/g, " ") : "")).filter(Boolean);
  if (clean.length < 1 || clean.length > 5 || clean.some((t) => t.length < 5 || t.length > 200)) return null;
  return clean;
}

/** True while any wording the insights use is still a draft (then only staff may see them). */
export function insightsAreDraft(r: { draft: boolean }, plan: { status: string }) {
  return r.draft || plan.status === "draft";
}
