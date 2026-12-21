// DERM IQ interpretation engine (phase 4).
//
// Turns one assessment's region findings into the report's interpretation: per concern,
// A. what the scan saw, B. skin science, C. possible everyday impact, D. possible contributing
// factors, E. consultation questions, F. care priority; plus the region summary, the daily routine
// section, the therapist section and the P1/P2/P3 priority matrix.
//
// It is deterministic: the same findings, answers and knowledge always give the same result.
// Every sentence is either a plain restatement of a finding (grade, spread, features, regions) or
// a reviewed knowledge block. Nothing is invented, nothing is stated as a cause, and no treatment
// is ever chosen from the scan.

import { DERM_AREA_LABEL, DERM_AREAS, PAIRED_AREAS, type DermArea } from "@/lib/face-areas";
import type { Confidence, PhotoConditions, RegionFinding, RegionReferral, RegionSign } from "@/lib/engines/regions";
import { MODULES } from "@/lib/knowledge";
import { REFERENCE_BY_KEY } from "@/lib/knowledge/references";
import type { DaySlot, FactorTopic, KnowledgeModule, Statement } from "@/lib/knowledge/types";

export type Answer = "yes" | "no" | "unsure";

export type InterpretInput = {
  findings: RegionFinding[];
  referrals: RegionReferral[];
  photo: PhotoConditions | null;
  rednessJudgeable?: "yes" | "limited";
  /** Concern groups (knowledge module keys) the client said matter most to them. */
  clientConcerns?: string[];
  /** The client's answers by topic: "yes" means the client confirmed this applies to them. */
  answers?: Partial<Record<FactorTopic, Answer>>;
  /** Defaults to the built-in draft modules. */
  modules?: KnowledgeModule[];
};

export type Block = { key: string; text: string; evidence: Statement["evidence"]; refs: string[] };

/** The four kinds of statement the brief asks to keep apart. */
export type FactorStatus = "client_confirmed" | "client_ruled_out" | "to_check";
export type Factor = Block & { topic: Statement["topic"]; status: FactorStatus };

export type RegionDetail = {
  area: DermArea;
  label: string;
  grade: number;
  spread: RegionFinding["spread"];
  features: string[];
  confidence: Confidence;
};

export type Priority = "P1" | "P2" | "P3";

export type Concern = {
  module: string;
  title: string;
  priority: Priority;
  priorityReasons: string[];
  /** A. Visual observation. */
  observation: {
    summary: string;
    distribution: "localised" | "a few areas" | "widespread";
    regions: RegionDetail[];
    confidence: Confidence;
    confidenceNote: string | null;
  };
  /** B. Skin science (general, never measured in this client). */
  science: Block[];
  /** C. Possible everyday impact, by time of day. */
  impact: (Block & { slot: DaySlot })[];
  /** D. Possible contributing factors, kept apart from what was seen. */
  factors: Factor[];
  /** E. Two to four consultation questions. */
  questions: Block[];
  /** F. Care priority: client care focus, plus therapist-only considerations. */
  care: Block[];
  staff: { considerations: Block[]; safety: Block[]; possibilities: Block[]; referral: Block[] };
};

export type Interpretation = {
  /** True while any module used is a draft: such text may appear in previews only. */
  draft: boolean;
  overview: { area: DermArea; label: string; visibility: RegionFinding["visibility"]; notable: string[]; unclear: string[]; healthyLooking: boolean }[];
  concerns: Concern[];
  summary: {
    mostNoticeable: string[];
    healthyLooking: string[];
    needsAttention: string[];
    sideDifferences: string[];
    sideNote: string | null;
    multiRegion: string[];
    relationships: string[];
    consultationPriorities: string[];
  };
  daily: Record<DaySlot, Block[]>;
  therapist: {
    questions: { key: string; text: string; concern: string; topic?: string }[];
    standardChecks: string[];
    furtherAssessment: string[];
  };
  medicalCheck: { area: DermArea; label: string; reason: string }[];
  photoLimits: string[];
};

/** A sign counts as a concern from grade 2 (clearly visible); grade 1 is mentioned in the overview only. */
const CONCERN_GRADE = 2;

const AREA_WORDS: Record<DermArea, string> = {
  forehead: "forehead",
  glabella: "the area between your brows",
  right_temple: "right temple",
  left_temple: "left temple",
  right_under_eye: "under your right eye",
  left_under_eye: "under your left eye",
  nose: "nose",
  right_cheek: "right cheek",
  left_cheek: "left cheek",
  perioral: "the area around your mouth",
  chin: "chin",
  jawline: "jawline",
};

/** The region as a noun: "of the {noun}". */
const REGION_NOUN: Record<DermArea, string> = {
  forehead: "forehead",
  glabella: "area between the brows",
  right_temple: "right temple",
  left_temple: "left temple",
  right_under_eye: "area under the right eye",
  left_under_eye: "area under the left eye",
  nose: "nose",
  right_cheek: "right cheek",
  left_cheek: "left cheek",
  perioral: "area around the mouth",
  chin: "chin",
  jawline: "jawline",
};
/** The 0-4 grade in plain words, the same scale the AI is given. */
const gradePhrase = (grade: number, area: DermArea) =>
  [
    `not visible on the ${REGION_NOUN[area]}`,
    `barely visible on the ${REGION_NOUN[area]}`,
    `visible in a small part of the ${REGION_NOUN[area]}`,
    `clearly visible over much of the ${REGION_NOUN[area]}`,
    `pronounced across the ${REGION_NOUN[area]}`,
  ][grade];
const GRADE_SHORT = ["not visible", "barely visible", "slight", "clear", "pronounced"];
const SPREAD_WORDS = { none: "", single: "in one spot", scattered: "in several places", widespread: "across most of the area" } as const;

export const SIGN_LABEL: Record<RegionSign, string> = {
  lines: "fine lines",
  pores: "visible pores",
  texture: "uneven texture",
  breakouts: "blemishes",
  redness: "redness",
  spots_pigmentation: "spots and pigmentation",
  evenness: "uneven tone",
  oiliness: "shine",
  dark_circles: "under-eye darkness",
  eye_bags: "under-eye puffiness",
  flaking: "flaking",
};

/** Feature words come from the module's visible_features blocks, matched by feature name. */
const FEATURE_BLOCK: Record<string, string> = {
  small_spots: "pig_f_small_spots",
  larger_patches: "pig_f_larger_patches",
  freckle_like: "pig_f_freckle_like",
  marks_at_blemish_sites: "pig_f_blemish_sites",
  blackheads: "blm_f_blackheads",
  closed_bumps: "blm_f_closed",
  red_bumps: "blm_f_red",
  marks_after_blemishes: "blm_f_marks",
  clustered: "blm_f_clustered",
  horizontal: "lin_f_horizontal",
  vertical: "lin_f_vertical",
  fanning: "lin_f_fanning",
  fine: "lin_f_fine",
  deeper_set: "lin_f_deeper",
  with_blackheads: "por_f_blackheads",
  shine: "oil_f_shine",
  heavy_shine: "oil_f_heavy",
  diffuse: "red_f_diffuse",
  patchy: "red_f_patchy",
  around_blemishes: "red_f_blemishes",
  fine_visible_vessels: "red_f_vessels",
  fine_flakes: "dry_f_flakes",
  dry_looking_patches: "dry_f_patches",
  brownish: "eye_f_brown",
  bluish_purple: "eye_f_blue",
  shadow_from_hollow: "eye_f_shadow",
  puffiness: "eye_f_puff",
  lower_lid_fold: "eye_f_fold",
  blotchy: "ton_f_blotchy",
  darker_than_surrounding: "ton_f_darker",
  lighter_than_surrounding: "ton_f_lighter",
  rough_looking: "tex_f_rough",
  small_bumps: "tex_f_bumps",
  indented_marks: "tex_f_indented",
  uneven_surface: "tex_f_uneven",
};
// "clustered" is also a pore feature; pores use their own block.
const PORE_CLUSTER = "por_f_clustered";

const REFERRAL_WORDS: Record<RegionReferral["reason"], string> = {
  mark_unlike_others: "a mark that looks different from the others",
  irregular_or_multicoloured_mark: "a mark with an irregular edge or several colours",
  bleeding_or_crusted: "an area that looks crusted or as if it has bled",
  open_or_sore_skin: "an area of open or sore-looking skin",
  severe_redness_or_swelling: "strong redness or swelling",
};

const SLOTS: DaySlot[] = ["morning", "day", "makeup", "sun", "evening", "maintenance"];

export function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "your forehead and right cheek", in the client's own words. */
export function whereWords(areas: DermArea[]): string {
  const set = new Set(areas);
  const words: string[] = [];
  for (const a of DERM_AREAS) {
    if (!set.has(a)) continue;
    const pair = PAIRED_AREAS.find(([r, l]) => r === a || l === a);
    if (pair && set.has(pair[0]) && set.has(pair[1])) {
      if (a !== pair[0]) continue;
      words.push(a === "right_under_eye" ? "under both eyes" : a === "right_cheek" ? "both cheeks" : "both temples");
    } else words.push(AREA_WORDS[a]);
  }
  const plain = words.filter((w) => !w.startsWith("the ") && !w.startsWith("under "));
  const other = words.filter((w) => w.startsWith("the ") || w.startsWith("under "));
  return listWords([...plain.map((w, i) => (i === 0 ? `your ${w}` : w)), ...other]);
}

const rankConfidence: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };

function matches(s: Statement, ctx: { areas: DermArea[]; features: Set<string>; maxGrade: number; pattern: Set<string> }) {
  const w = s.when;
  if (!w) return true;
  if (w.regions && !w.regions.some((r) => ctx.areas.includes(r))) return false;
  if (w.features && !w.features.some((f) => ctx.features.has(f))) return false;
  if (w.minGrade !== undefined && ctx.maxGrade < w.minGrade) return false;
  if (w.pattern && !ctx.pattern.has(w.pattern)) return false;
  return true;
}

const block = (s: Statement, where: string | ((s: Statement) => string)): Block => ({
  key: s.key,
  text: s.body.replaceAll("{where}", typeof where === "string" ? where : where(s)),
  evidence: s.evidence,
  refs: s.refs,
});

/** Capitalises the first letter of a sentence built from parts. */
const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function photoLimits(input: InterpretInput): string[] {
  const out: string[] = [];
  const p = input.photo;
  if (p?.lighting === "uneven") out.push("The light was uneven, so colour-based findings (redness, pigment, tone, under-eye darkness) are less certain.");
  if (p?.lighting === "dim") out.push("The photo was dim, so fine detail and colour are less certain.");
  if (p?.lighting === "harsh") out.push("The light was harsh, which can exaggerate shine and texture and hide colour differences.");
  if (p?.makeup === "light") out.push("Light make-up may hide some colour and fine detail.");
  if (p?.makeup === "heavy") out.push("Make-up covers much of the skin, so most findings are uncertain. A bare-skin photo will give a clearer picture.");
  if (p?.filter_or_retouching === "possible") out.push("The photo may have been filtered or retouched, which can smooth texture and change colour.");
  if (p?.filter_or_retouching === "likely") out.push("The photo looks filtered or retouched, so its findings should not be relied on.");
  if (p?.focus === "soft") out.push("The photo is slightly soft, so fine lines, pores and texture may be under-read.");
  if (input.rednessJudgeable === "limited") out.push("Redness was hard to judge fairly in this photo, because of the light or colour balance. Your therapist will look in person.");
  const hidden = [...new Set(input.findings.filter((f) => f.visibility === "hidden").map((f) => f.area))];
  const partial = [...new Set(input.findings.filter((f) => f.visibility === "partial").map((f) => f.area))];
  if (hidden.length) out.push(`Not visible in the photo: ${listWords(hidden.map((a) => DERM_AREA_LABEL[a].toLowerCase()))}.`);
  if (partial.length) out.push(`Partly hidden: ${listWords(partial.map((a) => DERM_AREA_LABEL[a].toLowerCase()))}.`);
  out.push("A photo shows the surface only. It cannot show what is happening deeper in the skin, and a change between two photos can come from the light, the camera or make-up as well as the skin.");
  return out;
}

function concernFor(module: KnowledgeModule, input: InterpretInput): Concern | null {
  const own = input.findings.filter((f) => module.signs.includes(f.concern) && f.grade !== null);
  const shown = own.filter((f) => (f.grade ?? 0) >= CONCERN_GRADE).sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0));
  if (!shown.length) return null;

  const areas = [...new Set(shown.map((f) => f.area))];
  const features = new Set(shown.flatMap((f) => f.features));
  const maxGrade = Math.max(...shown.map((f) => f.grade ?? 0));
  const pattern = new Set<string>();
  if (areas.length >= 3) pattern.add("several_regions");
  for (const [r, l] of PAIRED_AREAS) {
    if (areas.includes(r) && areas.includes(l)) pattern.add("both_sides");
    else if (areas.includes(r) !== areas.includes(l)) pattern.add("one_side");
  }
  const ctx = { areas, features, maxGrade, pattern };
  // {where} names the regions of the block's own sign when it has one, else all of the concern's.
  const where = (s: Statement) => {
    const own = s.sign ? [...new Set(shown.filter((f) => f.concern === s.sign).map((f) => f.area))] : areas;
    return whereWords(own.length ? own : areas);
  };
  const signsShown = new Set(shown.map((f) => f.concern));
  const pick = (kind: Statement["kind"], audience: Statement["audience"] = "client") =>
    module.statements.filter((s) => s.kind === kind && s.audience === audience && (!s.sign || signsShown.has(s.sign)) && matches(s, ctx));

  // A. What was seen: one line per sign, strongest first, with features from the reviewed words.
  const bySign = new Map<RegionSign, RegionFinding[]>();
  for (const f of shown) bySign.set(f.concern, [...(bySign.get(f.concern) ?? []), f]);
  const featureWords = (f: RegionFinding) =>
    f.features
      .map((name) => (f.concern === "pores" && name === "clustered" ? PORE_CLUSTER : FEATURE_BLOCK[name]))
      .map((key) => module.statements.find((s) => s.key === key)?.body)
      .filter((t): t is string => Boolean(t));
  const lines = [...bySign.entries()].map(([sign, list]) => {
    const parts = list.map((f) => {
      const spread = SPREAD_WORDS[f.spread];
      return `${gradePhrase(f.grade ?? 0, f.area)}${spread ? ` (${spread})` : ""}`;
    });
    const looks = [...new Set(list.flatMap(featureWords))];
    return `${sentence(SIGN_LABEL[sign])}: ${listWords(parts)}${looks.length ? `, showing as ${listWords(looks)}` : ""}.`;
  });
  const distribution = areas.length === 1 ? "localised" : areas.length <= 3 ? "a few areas" : "widespread";
  const confidence = shown.reduce<Confidence>((lo, f) => (rankConfidence[f.confidence] < rankConfidence[lo] ? f.confidence : lo), "high");
  const unsure = shown.filter((f) => f.confidence !== "high").map((f) => DERM_AREA_LABEL[f.area].toLowerCase());
  const confidenceNote = unsure.length
    ? `Less certain for ${listWords([...new Set(unsure)])}, because of the photo (see "About this photo").`
    : null;

  // D. Factors: the client's own answers decide the label; nothing is ever confirmed from the photo.
  const answers = input.answers ?? {};
  const factors: Factor[] = pick("factors")
    .map((s) => {
      const a = s.topic ? answers[s.topic] : undefined;
      const status: FactorStatus = a === "yes" ? "client_confirmed" : a === "no" ? "client_ruled_out" : "to_check";
      return { ...block(s, where), topic: s.topic, status };
    })
    .filter((f) => f.status !== "client_ruled_out")
    .sort((a, b) => Number(b.status === "client_confirmed") - Number(a.status === "client_confirmed"));

  // E. Questions: unanswered topics first, two to four.
  const questions = pick("questions")
    .sort((a, b) => Number(Boolean(a.topic && answers[a.topic])) - Number(Boolean(b.topic && answers[b.topic])))
    .slice(0, 4)
    .map((s) => block(s, where));

  const concern: Concern = {
    module: module.key,
    title: module.title,
    priority: "P3",
    priorityReasons: [],
    observation: {
      summary: lines.join(" "),
      distribution,
      regions: shown.map((f) => ({ area: f.area, label: DERM_AREA_LABEL[f.area], grade: f.grade ?? 0, spread: f.spread, features: f.features, confidence: f.confidence })),
      confidence,
      confidenceNote,
    },
    science: pick("mechanism").map((s) => block(s, where)),
    impact: pick("daily_impact").map((s) => ({ ...block(s, where), slot: s.slot! })),
    factors,
    questions,
    care: pick("home_care").map((s) => block(s, where)),
    staff: {
      considerations: pick("treatment_considerations", "staff").map((s) => block(s, where)),
      safety: pick("safety", "staff").map((s) => block(s, where)),
      possibilities: pick("differentials", "staff").map((s) => block(s, where)),
      referral: pick("referral", "staff").map((s) => block(s, where)),
    },
  };
  return concern;
}

/**
 * P1/P2/P3 from severity, how far it spreads, the client's own concerns, confidence and safety.
 * Never from the grade alone, and never a treatment choice.
 */
function prioritise(c: Concern, input: InterpretInput) {
  const reasons: string[] = [];
  const regions = c.observation.regions;
  const max = Math.max(...regions.map((r) => r.grade));
  const wide = regions.filter((r) => r.spread === "widespread").length;
  let score = max + (c.observation.distribution === "widespread" ? 1 : 0) + (wide ? 0.5 : 0);
  if (max >= 3) reasons.push(max === 4 ? "pronounced in at least one area" : "clearly visible over much of an area");
  if (c.observation.distribution === "widespread") reasons.push("seen in four or more areas");
  if (input.clientConcerns?.includes(c.module)) {
    score += 1.5;
    reasons.push("the client named this as a concern");
  }
  if (c.observation.confidence === "low") {
    score -= 1;
    reasons.push("lower confidence: confirm in person first");
  }
  const safety = (c.module === "redness" || c.module === "blemishes" || c.module === "dryness") && max >= 3;
  if (safety) reasons.push("calm and assess the skin before any active treatment");
  const flagged = input.referrals.some((r) => regions.some((g) => g.area === r.area));
  if (flagged) reasons.push("an area here was flagged for a medical check");
  c.priority = flagged || safety || score >= 4.5 ? "P1" : score >= 3 ? "P2" : "P3";
  if (!reasons.length) reasons.push(c.priority === "P3" ? "mild and limited: monitor" : "visible in more than one place");
  c.priorityReasons = reasons;
}

const RELATIONSHIPS: { needs: [RegionSign, RegionSign]; sameArea: boolean; text: (where: string) => string }[] = [
  { needs: ["oiliness", "pores"], sameArea: true, text: (w) => `Shine and visible pores appear together on ${w}. Both are linked with active oil glands, so care for one often considers the other.` },
  { needs: ["breakouts", "spots_pigmentation"], sameArea: true, text: (w) => `Blemishes and darker marks appear in the same areas (${w}). Marks can follow blemishes, which is worth checking in consultation.` },
  { needs: ["redness", "flaking"], sameArea: true, text: (w) => `Redness and flaking appear together on ${w}, which can go with skin that is easily irritated. Worth discussing before any active product or treatment.` },
  { needs: ["breakouts", "texture"], sameArea: true, text: (w) => `Blemishes and uneven texture appear together on ${w}. Small bumps or marks can be part of the same picture.` },
  { needs: ["dark_circles", "eye_bags"], sameArea: false, text: () => "Under-eye darkness and puffiness are both visible. Shadows from puffiness can add to how dark the area looks." },
  { needs: ["breakouts", "redness"], sameArea: true, text: (w) => `Blemishes and redness appear together on ${w}; redness around blemishes is common while they heal.` },
];

export function interpret(input: InterpretInput): Interpretation {
  const modules = input.modules ?? MODULES;
  const graded = input.findings.filter((f) => f.grade !== null);
  const g = (f: RegionFinding) => f.grade ?? 0;

  const concerns = modules.map((m) => concernFor(m, input)).filter((c): c is Concern => c !== null);
  for (const c of concerns) prioritise(c, input);
  const order: Record<Priority, number> = { P1: 0, P2: 1, P3: 2 };
  concerns.sort((a, b) => order[a.priority] - order[b.priority] || Math.max(...b.observation.regions.map((r) => r.grade)) - Math.max(...a.observation.regions.map((r) => r.grade)));

  // Overview: every region the scan covered.
  const areas = [...new Set(input.findings.map((f) => f.area))];
  const overview = areas.map((area) => {
    const own = input.findings.filter((f) => f.area === area);
    const notable = own.filter((f) => g(f) >= 1 && f.grade !== null).sort((a, b) => g(b) - g(a)).map((f) => `${SIGN_LABEL[f.concern]} (${GRADE_SHORT[g(f)]})`);
    const unclear = own.filter((f) => f.grade === null).map((f) => SIGN_LABEL[f.concern]);
    const visibility = own[0]?.visibility ?? "full";
    return { area, label: DERM_AREA_LABEL[area], visibility, notable, unclear, healthyLooking: visibility !== "hidden" && own.every((f) => f.grade !== null && g(f) <= 1) };
  });

  // Summary.
  const weight = (f: RegionFinding) => g(f) + (f.spread === "widespread" ? 0.5 : 0) - (f.confidence === "low" ? 1 : 0);
  // The three strongest signs, each with the regions where it is at its strongest.
  const strongest = graded.filter((f) => g(f) >= CONCERN_GRADE).sort((a, b) => weight(b) - weight(a));
  const topSigns = [...new Set(strongest.map((f) => f.concern))].slice(0, 3);
  const mostNoticeable = topSigns.map((sign) => {
    const own = strongest.filter((f) => f.concern === sign);
    const top = own.filter((f) => g(f) === g(own[0])).map((f) => f.area);
    const where = whereWords(top).replace(/^your /, "the ").replaceAll("your ", "").replace(/^the both /, "both ");
    return `${sentence(SIGN_LABEL[sign])} ${where.startsWith("under ") ? "" : "on "}${where}`;
  });
  const healthyLooking = overview.filter((o) => o.healthyLooking).map((o) => o.label);
  const needsAttention = [
    ...new Set([
      ...graded.filter((f) => g(f) >= 3).map((f) => DERM_AREA_LABEL[f.area]),
      ...input.referrals.map((r) => DERM_AREA_LABEL[r.area]),
    ]),
  ];
  const sideDifferences: string[] = [];
  for (const [r, l] of PAIRED_AREAS) {
    for (const fr of graded.filter((f) => f.area === r)) {
      const fl = graded.find((f) => f.area === l && f.concern === fr.concern);
      if (!fl || fr.confidence === "low" || fl.confidence === "low") continue;
      if (Math.abs(g(fr) - g(fl)) >= 2) {
        const [more, less] = g(fr) > g(fl) ? [r, l] : [l, r];
        sideDifferences.push(`${sentence(SIGN_LABEL[fr.concern])}: more visible on the ${DERM_AREA_LABEL[more].toLowerCase()} than the ${DERM_AREA_LABEL[less].toLowerCase()}.`);
      }
    }
  }
  const multiRegion: string[] = [];
  for (const c of concerns) {
    if (c.observation.regions.length >= 3) multiRegion.push(`${c.title}: seen in ${c.observation.regions.length} areas (${listWords([...new Set(c.observation.regions.map((r) => r.label.toLowerCase()))])}).`);
  }
  const relationships: string[] = [];
  for (const rel of RELATIONSHIPS) {
    const [a, b] = rel.needs;
    const fa = graded.filter((f) => f.concern === a && g(f) >= CONCERN_GRADE);
    const fb = graded.filter((f) => f.concern === b && g(f) >= CONCERN_GRADE);
    if (!fa.length || !fb.length) continue;
    if (rel.sameArea) {
      const shared = [...new Set(fa.map((f) => f.area))].filter((area) => fb.some((f) => f.area === area));
      if (shared.length) relationships.push(rel.text(whereWords(shared)));
    } else relationships.push(rel.text(""));
  }
  const sideNote = sideDifferences.length
    ? "One-sided differences can come from the light in the photo, or from everyday habits such as sleeping on one side, phone use or sun through a car window. Worth checking in person."
    : null;
  const consultationPriorities = concerns.filter((c) => c.priority === "P1").map((c) => `${c.title}: ${c.priorityReasons.join("; ")}.`);

  // Daily routine section: each block once, in time-of-day order.
  const daily = Object.fromEntries(SLOTS.map((s) => [s, [] as Block[]])) as Record<DaySlot, Block[]>;
  for (const c of concerns) for (const b of c.impact) if (!daily[b.slot].some((x) => x.key === b.key)) daily[b.slot].push(b);

  // Therapist section.
  const questions = concerns.flatMap((c) => c.questions.map((q) => ({ key: q.key, text: q.text, concern: c.title, topic: modules.flatMap((m) => m.statements).find((s) => s.key === q.key)?.topic })));
  const standardChecks = [
    "Skin history: how long these concerns have been present and whether they are changing.",
    "Previous treatments, with dates (peels, lasers, microneedling, injections, prescription creams).",
    "Current products and active ingredients (retinoids, acids, benzoyl peroxide, vitamin C).",
    "Known sensitivities and allergies, including to skincare, make-up, latex or anaesthetic creams.",
    "Possible contraindications: pregnancy or breastfeeding, isotretinoin in the last 6 to 12 months, active infection or cold sores, recent sunburn, keloid or poor healing, blood-thinning medicines, and any condition under a doctor's care.",
    "The client's own goals and which concern matters most to them.",
  ];
  const furtherAssessment = [
    ...input.referrals.map((r) => `${DERM_AREA_LABEL[r.area]}: ${REFERRAL_WORDS[r.reason]} (medical check advised).`),
    ...overview.filter((o) => o.unclear.length).map((o) => `${o.label}: could not judge ${listWords(o.unclear)} from the photo.`),
    ...concerns.flatMap((c) => c.observation.regions.filter((r) => r.confidence === "low").map((r) => `${r.label}: ${c.title.toLowerCase()} seen with low confidence; confirm in person.`)),
  ];

  const medicalCheck = input.referrals.map((r) => ({ area: r.area, label: DERM_AREA_LABEL[r.area], reason: REFERRAL_WORDS[r.reason] }));

  const used = new Set(concerns.map((c) => c.module));
  return {
    draft: modules.some((m) => used.has(m.key) && m.status !== "approved"),
    overview,
    concerns,
    summary: { mostNoticeable, healthyLooking, needsAttention, sideDifferences, sideNote, multiRegion, relationships, consultationPriorities },
    daily,
    therapist: { questions, standardChecks, furtherAssessment },
    medicalCheck,
    photoLimits: photoLimits(input),
  };
}

/** Every reference a result relies on, for the report's reference list. */
export function referencesOf(result: Interpretation) {
  const keys = new Set<string>();
  for (const c of result.concerns) {
    for (const b of [...c.science, ...c.impact, ...c.factors, ...c.questions, ...c.care, ...c.staff.considerations, ...c.staff.safety, ...c.staff.possibilities, ...c.staff.referral]) {
      for (const r of b.refs) keys.add(r);
    }
  }
  return [...keys].map((k) => REFERENCE_BY_KEY.get(k)!).filter(Boolean);
}
