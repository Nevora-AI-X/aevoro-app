// DRAFT content for the daily routine and lifestyle plan (phase 6). Wording is content for the
// approving professional to review; selection (which concern, which answer) is code.
//
// Rules this content keeps:
// - Product CATEGORIES only, never brands, prescription medicines or supplements.
// - Every step says why, what it may help with, how to use it, what not to combine it with, and
//   its precautions.
// - Lifestyle advice is general and only shown when the client's own answers point to it.

import type { EvidenceLevel, FactorTopic } from "@/lib/knowledge/types";

export const PLAN_STATUS = "draft" as const;
export const PLAN_VERSION = "plan-draft-1";

export type RoutineSlot = "morning" | "day" | "evening";

export type ProductStep = {
  key: string;
  /** Product category, in the client's words. */
  category: string;
  slots: RoutineSlot[];
  /** Concern groups (knowledge module keys) this step helps with; empty = the basics for everyone. */
  forModules: string[];
  why: string;
  benefit: string;
  how: string;
  /** Other step keys not to use at the same time. */
  notWith: string[];
  precautions: string;
  /** Short name for the Top 5 actions. */
  short: string;
  /** An "active": at most two are suggested, introduced one at a time. */
  active: boolean;
  /** Left out when the client says they are pregnant, trying or breastfeeding. */
  avoidInPregnancy?: boolean;
  /** Left out when the client says products often sting, burn or itch. */
  avoidIfReactive?: boolean;
  evidence: EvidenceLevel;
  refs: string[];
};

export const STEPS: ProductStep[] = [
  {
    key: "gentle_cleanser",
    short: "gentle cleanser",
    category: "Gentle, non-foaming cleanser",
    slots: ["morning", "evening"],
    forModules: [],
    why: "Removes sunscreen, make-up, oil and dirt without stripping the skin.",
    benefit: "Skin that is clean but does not feel tight afterwards.",
    how: "Use lukewarm water and your fingertips for about 30 seconds, then pat dry. In the morning a rinse with water is enough if your skin is dry.",
    notWith: [],
    precautions: "Avoid bar soap, scrubs and very hot water on the face.",
    active: false,
    evidence: "reference_text",
    refs: ["dry_skin_barrier_2018", "sensitive_skin_2017"],
  },
  {
    key: "moisturiser_light",
    short: "light moisturiser",
    category: "Light, oil-free moisturiser (gel or lotion)",
    slots: ["morning", "evening"],
    forModules: ["pores_shine", "blemishes"],
    why: "Keeps skin comfortable without adding heaviness where it already looks shiny.",
    benefit: "Comfortable skin with less shine from heavy products.",
    how: "A pea-sized amount over the whole face after cleansing or serum.",
    notWith: ["moisturiser_rich"],
    precautions: "Look for 'non-comedogenic' on the label.",
    active: false,
    evidence: "guideline",
    refs: ["acne_guideline_2024"],
  },
  {
    key: "moisturiser_rich",
    short: "richer moisturiser",
    category: "Richer moisturiser with ceramides or glycerin",
    slots: ["morning", "evening"],
    forModules: ["dryness", "redness", "lines", "texture"],
    why: "Helps the skin's surface hold on to water and feel smoother.",
    benefit: "Less tightness and flaking, a smoother look.",
    how: "Apply to slightly damp skin after cleansing. Use a little more in the evening.",
    notWith: ["moisturiser_light"],
    precautions: "Fragrance-free is the safer choice for skin that reacts easily.",
    active: false,
    evidence: "reference_text",
    refs: ["dry_skin_barrier_2018", "xeroderma_statpearls"],
  },
  {
    key: "sunscreen",
    short: "daily sunscreen",
    category: "Broad-spectrum sunscreen, SPF 30 or higher",
    slots: ["morning"],
    forModules: [],
    why: "Daylight is one of the main causes of uneven tone, spots and lines over time.",
    benefit: "Helps protect against new spots, uneven tone and earlier lines.",
    how: "The last step every morning, about two finger-lengths for the face and neck, even on cloudy days.",
    notWith: [],
    precautions: "Tinted sunscreens also block visible light, which can matter for pigment patches.",
    active: false,
    evidence: "rct",
    refs: ["sunscreen_aging_rct_2013", "tinted_sunscreen_review"],
  },
  {
    key: "sunscreen_reapply",
    short: "sunscreen top-up",
    category: "Sunscreen top-up (lotion, stick or powder)",
    slots: ["day"],
    forModules: ["pigmentation", "tone", "lines"],
    why: "Sunscreen wears off with time, sweat and touching your face.",
    benefit: "Keeps protection going through the day.",
    how: "Every two hours when you are outdoors, and after sweating or swimming.",
    notWith: [],
    precautions: "A powder or stick can go over make-up.",
    active: false,
    evidence: "reference_text",
    refs: ["photoaging_review_2001"],
  },
  {
    key: "niacinamide",
    short: "niacinamide serum",
    category: "Niacinamide serum",
    slots: ["morning", "evening"],
    forModules: ["pores_shine", "tone", "pigmentation", "redness", "blemishes"],
    why: "A vitamin B3 ingredient that is usually well tolerated.",
    benefit: "May help with a more even look, visible shine and the look of pores.",
    how: "A few drops after cleansing, before moisturiser.",
    notWith: [],
    precautions: "Start with a lower strength if your skin reacts easily.",
    active: true,
    evidence: "rct",
    refs: ["niacinamide_aging_2005"],
  },
  {
    key: "vitamin_c",
    short: "vitamin C serum in the morning",
    category: "Vitamin C serum",
    slots: ["morning"],
    forModules: ["tone", "pigmentation", "lines"],
    why: "An antioxidant that works alongside sunscreen in the daytime.",
    benefit: "May help with dullness and uneven tone.",
    how: "A few drops in the morning after cleansing, under moisturiser and sunscreen.",
    notWith: ["exfoliant"],
    precautions: "Can tingle. Keep it closed and away from light. Stop if it stings for long.",
    active: true,
    avoidIfReactive: true,
    evidence: "reference_text",
    refs: ["vitamin_c_dermatology_2013"],
  },
  {
    key: "retinol",
    short: "retinol two or three evenings a week",
    category: "Retinol (over-the-counter retinoid) for the evening",
    slots: ["evening"],
    forModules: ["lines", "texture", "pigmentation", "blemishes"],
    why: "Retinoids are among the best-studied ingredients for sun-related changes and clogged pores.",
    benefit: "May help with the look of fine lines, texture and uneven tone over several months.",
    how: "A pea-sized amount two or three evenings a week at first, after cleansing, then moisturiser.",
    notWith: ["exfoliant", "benzoyl"],
    precautions: "Can cause dryness and peeling at first. Use sunscreen every day. Not during pregnancy or breastfeeding.",
    active: true,
    avoidInPregnancy: true,
    avoidIfReactive: true,
    evidence: "reference_text",
    refs: ["retinoids_photodamage_2016", "acne_guideline_2024"],
  },
  {
    key: "exfoliant",
    short: "gentle exfoliant once or twice a week",
    category: "Gentle leave-on exfoliant (salicylic or lactic acid)",
    slots: ["evening"],
    forModules: ["pores_shine", "blemishes", "texture", "tone"],
    why: "Helps loosen dead skin cells on the surface and inside pores.",
    benefit: "May help with rough texture, blocked pores and dullness.",
    how: "One or two evenings a week, on clean dry skin, on nights you don't use retinol.",
    notWith: ["retinol", "vitamin_c"],
    precautions: "More is not better: stop if skin stings, peels or turns red. Use sunscreen every day.",
    active: true,
    avoidIfReactive: true,
    evidence: "guideline",
    refs: ["acne_guideline_2024", "pores_review_2016"],
  },
  {
    key: "benzoyl",
    short: "low-strength benzoyl peroxide on spots",
    category: "Benzoyl peroxide spot or wash (low strength)",
    slots: ["evening"],
    forModules: ["blemishes"],
    why: "A well-studied over-the-counter ingredient for breakouts.",
    benefit: "May help new spots settle faster.",
    how: "A thin layer on spots or as a short-contact wash, rinsed after one to two minutes.",
    notWith: ["retinol"],
    precautions: "Can bleach towels and pillowcases. Can dry the skin: start every other day.",
    active: true,
    avoidIfReactive: true,
    evidence: "guideline",
    refs: ["acne_guideline_2024"],
  },
  {
    key: "eye_care",
    short: "simple eye cream",
    category: "Simple eye cream or gel",
    slots: ["morning", "evening"],
    forModules: ["under_eye"],
    why: "The skin around the eyes is thin and dries easily.",
    benefit: "Comfortable, moisturised skin under the eyes. It won't change shadows from bone structure.",
    how: "Tap a small amount along the bone, not on the lid.",
    notWith: [],
    precautions: "Fragrance-free, especially if you have allergies or rub your eyes.",
    active: false,
    evidence: "expert_opinion",
    refs: ["periorbital_review_2016"],
  },
];

export const STEP_BY_KEY = new Map(STEPS.map((s) => [s.key, s]));

export type LifestyleTip = {
  key: string;
  topic: FactorTopic;
  title: string;
  text: string;
  evidence: EvidenceLevel;
  refs: string[];
};

/** General lifestyle tips, shown only for factors the client's own answers point to. No supplements. */
export const LIFESTYLE: LifestyleTip[] = [
  {
    key: "life_sun",
    topic: "uv",
    title: "Sun habits",
    text: "Seek shade in the middle of the day, wear a wide-brimmed hat outdoors and keep sunscreen with you.",
    evidence: "rct",
    refs: ["sunscreen_aging_rct_2013"],
  },
  {
    key: "life_sunscreen",
    topic: "sunscreen",
    title: "Daily sunscreen",
    text: "Make sunscreen part of every morning, like brushing your teeth, and keep a top-up in your bag.",
    evidence: "rct",
    refs: ["sunscreen_aging_rct_2013"],
  },
  {
    key: "life_sleep",
    topic: "sleep",
    title: "Sleep",
    text: "Aim for a regular bedtime and seven to nine hours. Tiredness can show in how the skin and under-eyes look.",
    evidence: "cohort",
    refs: ["sleep_face_2013"],
  },
  {
    key: "life_stress",
    topic: "stress",
    title: "Stress",
    text: "Stressful periods are linked with more breakouts in some people. Small daily habits that help you unwind can be part of skin care.",
    evidence: "cohort",
    refs: ["stress_acne_2003"],
  },
  {
    key: "life_smoking",
    topic: "smoking",
    title: "Smoke",
    text: "Smoke is linked with earlier lines and a duller look. If you smoke, support to stop is available from your doctor or pharmacist.",
    evidence: "reference_text",
    refs: ["smoking_skin_2010"],
  },
  {
    key: "life_diet",
    topic: "diet",
    title: "Food",
    text: "In some people, frequent sugary foods and drinks are linked with more breakouts. Swapping some for wholegrains, vegetables and fruit is a simple step to try.",
    evidence: "rct",
    refs: ["low_gl_acne_rct_2007"],
  },
  {
    key: "life_whey",
    topic: "whey",
    title: "Protein shakes",
    text: "Whey protein shakes have been linked with breakouts in some people. You could talk to your skin professional about whether to pause them for a while.",
    evidence: "case_series",
    refs: ["whey_acne_2013"],
  },
  {
    key: "life_heat",
    topic: "heat",
    title: "Heat",
    text: "Heat and hot drinks can bring on flushing in some people. Cooling down after exercise and keeping hot showers short may help.",
    evidence: "reference_text",
    refs: ["rosacea_statpearls"],
  },
  {
    key: "life_cleansing",
    topic: "cleansing",
    title: "Cleansing",
    text: "Swap soap or strong foaming washes for a gentle cleanser. Tight skin after washing is a sign the cleanser is too strong.",
    evidence: "reference_text",
    refs: ["dry_skin_barrier_2018"],
  },
  {
    key: "life_irritation",
    topic: "irritation",
    title: "Fewer, gentler products",
    text: "Use fewer products for a few weeks and add new ones one at a time, so you can tell what your skin likes.",
    evidence: "reference_text",
    refs: ["sensitive_skin_2017"],
  },
  {
    key: "life_heavy",
    topic: "heavy_products",
    title: "Lighter products",
    text: "Try lighter, non-comedogenic products and remove long-wear make-up fully at night.",
    evidence: "guideline",
    refs: ["acne_guideline_2024"],
  },
  {
    key: "life_moisturising",
    topic: "moisturising",
    title: "Moisturise daily",
    text: "Moisturise every morning and evening, straight after washing, while skin is still slightly damp.",
    evidence: "reference_text",
    refs: ["dry_skin_barrier_2018"],
  },
];
