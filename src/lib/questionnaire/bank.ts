// VYRA smart questionnaire (phase 5): optional follow-up questions chosen from each client's
// findings. Every question can be skipped. Answers only ever CONFIRM or RULE OUT a possible factor
// for the interpretation; nothing about diet, sleep, stress or smoking is ever guessed from a photo.
//
// Each option says what it means for a factor topic: "yes" = this possible factor applies to the
// client, "no" = it does not, "unsure" = still to check. Questions marked health are asked only
// after the client's separate consent to health information (the database also refuses them).

import type { Answer } from "@/lib/interpret/engine";
import type { FactorTopic } from "@/lib/knowledge/types";

export const FORM_VERSION = "vyra-q-1";

export type Section = "concerns" | "sun" | "sleep" | "skincare" | "diet" | "lifestyle" | "health";

export const SECTION_LABEL: Record<Section, string> = {
  concerns: "What matters to you",
  sun: "Sun",
  sleep: "Sleep",
  skincare: "Your skincare",
  diet: "Food and supplements",
  lifestyle: "Everyday life",
  health: "Health (only with your consent)",
};

export type Option = { value: string; label: string; topics?: Partial<Record<FactorTopic, Answer>> };

export type Question = {
  key: string;
  section: Section;
  text: string;
  /** Short reason shown under the question, so the client knows why it is asked. */
  why: string;
  options: Option[];
  multiple?: boolean;
  health?: boolean;
  /** Concern groups (knowledge module keys) that make this question relevant; "always" for everyone. */
  askFor: string[] | "always";
};

const yesNo = (yes: Partial<Record<FactorTopic, Answer>>, no: Partial<Record<FactorTopic, Answer>>): Option[] => [
  { value: "yes", label: "Yes", topics: yes },
  { value: "no", label: "No", topics: no },
  { value: "unsure", label: "Not sure" },
];

/** The concern groups a client can name, in their words. */
export const CONCERN_CHOICES: { value: string; label: string }[] = [
  { value: "pigmentation", label: "Spots and pigmentation" },
  { value: "blemishes", label: "Blemishes and breakouts" },
  { value: "lines", label: "Fine lines" },
  { value: "pores_shine", label: "Pores and shine" },
  { value: "redness", label: "Redness" },
  { value: "dryness", label: "Dryness or flaking" },
  { value: "under_eye", label: "Dark circles or puffiness" },
  { value: "tone", label: "Uneven tone or dullness" },
  { value: "texture", label: "Texture" },
];

export const QUESTIONS: Question[] = [
  {
    key: "main_concerns",
    section: "concerns",
    text: "Which of these matter most to you? Choose up to three.",
    why: "So your report puts what you care about first.",
    options: CONCERN_CHOICES,
    multiple: true,
    askFor: "always",
  },

  // Sun
  {
    key: "sun_daily_spf",
    section: "sun",
    text: "Do you apply sunscreen every morning?",
    why: "Daily sun protection is linked with pigment, lines and tone.",
    options: [
      { value: "daily", label: "Every day", topics: { sunscreen: "no" } },
      { value: "most_days", label: "Most days", topics: { sunscreen: "yes" } },
      { value: "rarely", label: "Rarely or never", topics: { sunscreen: "yes" } },
    ],
    askFor: ["pigmentation", "lines", "tone", "texture", "under_eye"],
  },
  {
    key: "sun_reapply",
    section: "sun",
    text: "When you are outdoors for a long time, do you reapply sunscreen?",
    why: "Sunscreen wears off with time, sweat and touching your face.",
    options: [
      { value: "usually", label: "Usually", topics: { sunscreen: "no" } },
      { value: "sometimes", label: "Sometimes", topics: { sunscreen: "yes" } },
      { value: "no", label: "No", topics: { sunscreen: "yes" } },
      { value: "not_outdoors", label: "I'm rarely outdoors for long" },
    ],
    askFor: ["pigmentation", "lines", "tone"],
  },
  {
    key: "sun_exposure",
    section: "sun",
    text: "How often are you in direct sun for more than 30 minutes?",
    why: "Time in the sun is one of the factors most strongly linked with skin changes.",
    options: [
      { value: "most_days", label: "Most days", topics: { uv: "yes" } },
      { value: "weekly", label: "A few times a week", topics: { uv: "yes" } },
      { value: "rarely", label: "Rarely", topics: { uv: "no" } },
    ],
    askFor: ["pigmentation", "lines", "tone", "texture", "redness", "pores_shine"],
  },

  // Sleep
  {
    key: "sleep_hours",
    section: "sleep",
    text: "About how many hours do you usually sleep?",
    why: "Short sleep has been linked with how tired the eyes and skin look.",
    options: [
      { value: "under_6", label: "Less than 6", topics: { sleep: "yes" } },
      { value: "6_7", label: "6 to 7", topics: { sleep: "unsure" } },
      { value: "7_plus", label: "7 or more", topics: { sleep: "no" } },
    ],
    askFor: ["under_eye", "blemishes"],
  },
  {
    key: "sleep_regular",
    section: "sleep",
    text: "Is your sleep usually regular, at similar times each night?",
    why: "Helps your therapist understand changes in your skin over time.",
    options: yesNo({ sleep: "no" }, { sleep: "yes" }),
    askFor: ["under_eye", "blemishes"],
  },

  // Skincare
  {
    key: "care_cleanser",
    section: "skincare",
    text: "Which best describes the cleanser you use most?",
    why: "Cleansing that is too strong, or too light, can affect breakouts, dryness and redness.",
    options: [
      { value: "gentle", label: "Gentle cream, gel or milk", topics: { cleansing: "no" } },
      { value: "foaming", label: "Foaming or 'deep clean'", topics: { cleansing: "unsure" } },
      { value: "soap", label: "Bar soap or body wash", topics: { cleansing: "yes" } },
      { value: "none", label: "Water only or none", topics: { cleansing: "unsure" } },
    ],
    askFor: ["blemishes", "dryness", "redness", "pores_shine"],
  },
  {
    key: "care_tight",
    section: "skincare",
    text: "Does your skin feel tight after cleansing?",
    why: "Tightness after washing can mean the cleanser is stronger than your skin likes.",
    options: [
      { value: "often", label: "Often", topics: { cleansing: "yes" } },
      { value: "sometimes", label: "Sometimes", topics: { cleansing: "unsure" } },
      { value: "never", label: "Never", topics: { cleansing: "no" } },
    ],
    askFor: ["dryness", "redness", "pores_shine", "lines"],
  },
  {
    key: "care_exfoliate",
    section: "skincare",
    text: "How often do you exfoliate (scrubs, acids, peels or brushes)?",
    why: "Exfoliating often can irritate some skin, which can show as redness, flaking or marks.",
    options: [
      { value: "daily", label: "Most days", topics: { irritation: "yes", product_suitability: "yes" } },
      { value: "weekly", label: "Once or twice a week", topics: { irritation: "unsure" } },
      { value: "rarely", label: "Rarely or never", topics: { irritation: "no" } },
    ],
    askFor: ["redness", "dryness", "texture", "pigmentation"],
  },
  {
    key: "care_actives",
    section: "skincare",
    text: "Which of these do you use now? Choose all that apply.",
    why: "So your routine never doubles up on strong ingredients.",
    options: [
      { value: "retinoid", label: "Retinol or another retinoid" },
      { value: "acids", label: "Exfoliating acids (AHA, BHA)" },
      { value: "vitamin_c", label: "Vitamin C" },
      { value: "benzoyl", label: "Benzoyl peroxide" },
      { value: "none", label: "None of these" },
    ],
    multiple: true,
    askFor: "always",
  },
  {
    key: "care_switch",
    section: "skincare",
    text: "Do you often change your skincare products?",
    why: "Frequent changes can make it hard to tell what suits your skin.",
    options: yesNo({ product_suitability: "yes" }, { product_suitability: "no" }),
    askFor: ["blemishes", "redness"],
  },
  {
    key: "care_moisturise",
    section: "skincare",
    text: "Do you use a moisturiser every day?",
    why: "A comfortable surface can change how lines, texture and tone look.",
    options: yesNo({ moisturising: "no" }, { moisturising: "yes" }),
    askFor: ["dryness", "lines", "texture", "tone", "redness"],
  },
  {
    key: "care_heavy",
    section: "skincare",
    text: "Do you use heavy creams, face oils or long-wear make-up on your face?",
    why: "Some heavy products can add to blocked pores in some people.",
    options: yesNo({ heavy_products: "yes" }, { heavy_products: "no" }),
    askFor: ["blemishes", "pores_shine", "texture"],
  },
  {
    key: "care_sting",
    section: "skincare",
    text: "Do any products sting, burn or itch when you apply them?",
    why: "This can be a sign of reactive skin, worth knowing before any new product.",
    options: [
      { value: "often", label: "Often", topics: { irritation: "yes" } },
      { value: "sometimes", label: "Sometimes", topics: { irritation: "unsure" } },
      { value: "never", label: "Never", topics: { irritation: "no" } },
    ],
    askFor: ["redness", "dryness"],
  },
  {
    key: "care_oily_midday",
    section: "skincare",
    text: "By the middle of the day, does your face feel oily?",
    why: "Helps your therapist understand how active your oil glands are.",
    options: yesNo({ oil_activity: "yes" }, { oil_activity: "no" }),
    askFor: ["pores_shine", "blemishes"],
  },

  // Diet
  {
    key: "diet_gi",
    section: "diet",
    text: "How often do you have sugary drinks, sweets, white bread or white rice?",
    why: "Some studies link these foods with breakouts in some people. The evidence is limited.",
    options: [
      { value: "most_days", label: "Most days", topics: { diet: "unsure" } },
      { value: "sometimes", label: "Sometimes" },
      { value: "rarely", label: "Rarely", topics: { diet: "no" } },
    ],
    askFor: ["blemishes"],
  },
  {
    key: "diet_link",
    section: "diet",
    text: "Have you noticed breakouts after certain foods?",
    why: "Only you can notice this; a photo cannot show it.",
    options: yesNo({ diet: "yes" }, { diet: "no" }),
    askFor: ["blemishes"],
  },
  {
    key: "diet_whey",
    section: "diet",
    text: "Do you take whey protein supplements?",
    why: "Whey protein has been linked with breakouts in some reports.",
    options: yesNo({ whey: "yes" }, { whey: "no" }),
    askFor: ["blemishes"],
  },

  // Everyday life
  {
    key: "life_smoke",
    section: "lifestyle",
    text: "Do you smoke, or are you often around smoke?",
    why: "Smoke exposure is associated with earlier lines and a duller look.",
    options: yesNo({ smoking: "yes" }, { smoking: "no" }),
    askFor: ["lines", "texture", "tone"],
  },
  {
    key: "life_stress",
    section: "lifestyle",
    text: "How has your stress been over the last month?",
    why: "Busy, stressful periods have been linked with breakouts and flushing in some people.",
    options: [
      { value: "high", label: "High", topics: { stress: "yes" } },
      { value: "moderate", label: "Moderate", topics: { stress: "unsure" } },
      { value: "low", label: "Low", topics: { stress: "no" } },
    ],
    askFor: ["blemishes", "redness"],
  },
  {
    key: "life_heat",
    section: "lifestyle",
    text: "Do heat, hot drinks, spicy food, alcohol or exercise make your face flush?",
    why: "Knowing your triggers helps plan care for redness.",
    options: yesNo({ heat: "yes" }, { heat: "no" }),
    askFor: ["redness"],
  },
  {
    key: "life_environment",
    section: "lifestyle",
    text: "Do you spend long hours in air-conditioning, traffic or polluted air?",
    why: "Dry indoor air and pollution can affect dryness, redness and tone.",
    options: yesNo({ environment: "yes" }, { environment: "no" }),
    askFor: ["redness", "dryness", "tone"],
  },
  {
    key: "life_exercise",
    section: "lifestyle",
    text: "Do you exercise most weeks?",
    why: "Exercise is good for you; we'll suggest how to care for your skin around it.",
    options: yesNo({}, {}),
    askFor: ["pores_shine", "redness", "blemishes"],
  },
  {
    key: "life_family",
    section: "lifestyle",
    text: "Do dark circles or pigment patches run in your family?",
    why: "Some under-eye darkness and pigment is inherited, not something you did.",
    options: yesNo({ genetics: "yes" }, { genetics: "no" }),
    askFor: ["under_eye", "pigmentation"],
  },

  // Health (only with consent to health information)
  {
    key: "health_allergies",
    section: "health",
    text: "Do you have hay fever or other allergies, or often rub your eyes?",
    why: "Allergies can affect the under-eye area and how reactive skin is.",
    options: yesNo({ allergies: "yes" }, { allergies: "no" }),
    health: true,
    askFor: ["under_eye", "redness"],
  },
  {
    key: "health_hormonal",
    section: "health",
    text: "Have you noticed your skin change with your menstrual cycle, pregnancy or contraception?",
    why: "Hormonal changes are commonly linked with breakouts and pigment patches.",
    options: [...yesNo({ hormonal: "yes" }, { hormonal: "no" }), { value: "not_applicable", label: "Doesn't apply to me", topics: { hormonal: "no" } }],
    health: true,
    askFor: ["blemishes", "pigmentation"],
  },
  {
    key: "health_pregnancy",
    section: "health",
    text: "Are you pregnant, trying to conceive or breastfeeding?",
    why: "Some skincare ingredients and treatments are avoided at these times.",
    options: [
      { value: "yes", label: "Yes" },
      { value: "no", label: "No" },
      { value: "not_applicable", label: "Doesn't apply to me" },
    ],
    health: true,
    askFor: "always",
  },
  {
    key: "health_medicines",
    section: "health",
    text: "Have you used a prescription skin treatment or acne tablet (such as isotretinoin) in the last 12 months?",
    why: "Some treatments make skin more fragile for months afterwards.",
    options: [
      { value: "yes", label: "Yes" },
      { value: "no", label: "No" },
      { value: "unsure", label: "Not sure" },
    ],
    health: true,
    askFor: "always",
  },
];

export const QUESTION_BY_KEY = new Map(QUESTIONS.map((q) => [q.key, q]));
