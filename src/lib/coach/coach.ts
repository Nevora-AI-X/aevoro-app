// Phase 9: the VYRA Skin Coach. Answers a client's question with a REVIEWED answer block, filled
// in with that client's own results, routine and Top 5. No AI writes any answer: the person chose
// "coach uses approved answers" on 21 Dec 2026. Unknown questions get a fixed "ask your skin
// professional" reply; health and safety questions always point to a doctor or professional.
//
// The wording below is DRAFT content for the approving professional, like the knowledge base.

import type { Interpretation } from "@/lib/interpret/engine";
import type { Plan } from "@/lib/plan/build";

export const COACH_VERSION = "coach-draft-1";
export const COACH_STATUS = "draft" as const;

export type CoachContext = {
  result: Pick<Interpretation, "concerns" | "medicalCheck" | "daily">;
  plan: Plan;
  /** The Top 5 a professional saved, else null (then the suggested ones are not quoted). */
  savedTop5: string[] | null;
};

export type CoachAnswer = { key: string; question: string; paragraphs: string[]; safety: boolean };

type Entry = {
  key: string;
  /** The question as shown on a suggestion chip. */
  question: string;
  /** Words or phrases that point to this answer (lower case). */
  keywords: string[];
  answer: (c: CoachContext) => string[];
};

const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? ""));
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Questions about health, symptoms, medicines or diagnosis never get a skincare answer. */
const SAFETY_WORDS = [
  "pain", "painful", "hurt", "bleed", "bleeding", "itch", "itchy", "rash", "infect", "infection", "swollen", "swelling",
  "pus", "fever", "diagnose", "diagnosis", "disease", "cancer", "mole", "melanoma", "prescription", "prescribe",
  "medicine", "medication", "antibiotic", "pregnant", "pregnancy", "breastfeeding", "allergic reaction", "burning",
];

export const SAFETY_ANSWER: CoachAnswer = {
  key: "safety",
  question: "A health question",
  safety: true,
  paragraphs: [
    "This sounds like a question about your health, so the Skin Coach can't answer it. A photo and a routine guide can't tell what is going on.",
    "Please speak to a doctor or pharmacist. If you have a skin professional at AEVORO, let them know too. If a reaction is severe or spreading, or you feel unwell, get medical help straight away.",
  ],
};

export const FALLBACK_ANSWER: CoachAnswer = {
  key: "fallback",
  question: "Something else",
  safety: false,
  paragraphs: [
    "The Skin Coach only gives answers that a skin professional has reviewed, and it doesn't have one for this question yet.",
    "Please ask your skin professional at your next consultation. You can also try one of the suggested questions.",
  ],
};

export const ENTRIES: Entry[] = [
  {
    key: "focus_first",
    question: "What should I focus on first?",
    keywords: ["focus", "first", "start", "priority", "most important", "where do i begin"],
    answer: (c) => {
      const p1 = c.result.concerns.find((x) => x.priority === "P1") ?? c.result.concerns[0];
      return [
        p1 ? `From this scan, the main focus is ${lower(p1.title)}.` : "Nothing stood out clearly in this scan, so the focus is keeping a simple routine.",
        c.savedTop5?.length
          ? `Your skin professional's first action for you is: ${c.savedTop5[0]}`
          : "Your skin professional will set your Top 5 actions after reviewing your results.",
      ];
    },
  },
  {
    key: "morning",
    question: "What is my morning routine?",
    keywords: ["morning", "am routine", "before work", "wake"],
    answer: (c) => [
      `Your morning steps, in order: ${list(c.plan.routine.morning.map((s) => lower(s.category)))}.`,
      "Sunscreen always goes on last.",
    ],
  },
  {
    key: "evening",
    question: "What is my evening routine?",
    keywords: ["evening", "night", "pm routine", "bed", "before sleep"],
    answer: (c) => [
      `Your evening steps, in order: ${list(c.plan.routine.evening.map((s) => lower(s.category)))}.`,
      ...c.plan.routine.evening.filter((s) => s.active).map((s) => `${s.category}: ${s.how}`),
    ],
  },
  {
    key: "sunscreen",
    question: "How should I use sunscreen?",
    keywords: ["sunscreen", "spf", "sun cream", "sunblock", "reapply", "uv", "sun"],
    answer: () => [
      "Use a broad-spectrum SPF 30 or higher as the last step every morning, about two finger-lengths for the face and neck, even on cloudy days.",
      "Top it up every two hours when you are outdoors, and after sweating or swimming. A powder or stick can go over make-up.",
    ],
  },
  {
    key: "combine",
    question: "Which products shouldn't I use together?",
    keywords: ["together", "combine", "mix", "same time", "layer", "with retinol", "with vitamin"],
    answer: (c) => {
      const steps = Object.values(c.plan.routine).flat();
      const clashes = [...new Set(steps.flatMap((s) => s.notWith.filter((k) => steps.some((x) => x.key === k)).map((k) => `${lower(s.category)} and ${lower(steps.find((x) => x.key === k)!.category)}`)))];
      return clashes.length
        ? [`In your routine, don't use these at the same time: ${clashes.join("; ")}. Use them on different evenings, or one in the morning and one at night.`]
        : ["Nothing in your current routine needs to be kept apart. Add any new active product one at a time, and ask your skin professional first."];
    },
  },
  {
    key: "new_product",
    question: "How do I add a new product?",
    keywords: ["new product", "add", "introduce", "patch test", "try a", "start using"],
    answer: () => [
      "Add one new product at a time and wait two to four weeks before adding another, so you can tell what your skin likes.",
      "Try it first on a small area, such as near the jawline, for a few days. Stop if it stings, burns or itches for long.",
    ],
  },
  {
    key: "how_long",
    question: "When will I see a change?",
    keywords: ["how long", "when will", "results", "see a change", "weeks", "working"],
    answer: () => [
      "Skin renews itself slowly, so most changes take weeks to months to show, and some signs change very little.",
      "Take your next scan in 8 to 12 weeks, in the same place and light, facing the camera without make-up, so the photos can be fairly compared.",
    ],
  },
  {
    key: "makeup",
    question: "How does my skin affect my make-up?",
    keywords: ["makeup", "make-up", "foundation", "concealer", "powder"],
    answer: (c) =>
      c.result.daily.makeup.length
        ? c.result.daily.makeup.map((b) => b.text)
        : ["Nothing in this scan points to a particular make-up issue. Remove make-up fully every night."],
  },
  {
    key: "why",
    question: "Why does my main concern happen?",
    keywords: ["why", "cause", "reason", "what makes"],
    answer: (c) => {
      const top = c.result.concerns[0];
      return top
        ? [`${top.title}: ${top.science[0]?.text ?? "there are many possible reasons."}`, "Only your own answers can show what may play a part for you. Your skin professional can talk this through with you."]
        : ["Nothing stood out clearly in this scan."];
    },
  },
  {
    key: "lifestyle",
    question: "Does my lifestyle affect my skin?",
    keywords: ["lifestyle", "diet", "food", "sleep", "stress", "smoke", "smoking", "water", "exercise"],
    answer: (c) =>
      c.plan.lifestyle.forYou.length
        ? [`From your answers, these may be worth looking at: ${list(c.plan.lifestyle.forYou.map((t) => lower(t.title)))}.`, ...c.plan.lifestyle.forYou.map((t) => t.text)]
        : ["A photo can't show your habits, so the Skin Coach only talks about lifestyle when your answers point to it. Answer the optional questions with your analysis to add this."],
  },
  {
    key: "vyra",
    question: "Is VYRA right for me?",
    keywords: ["vyra", "treatment", "device", "facial", "procedure", "laser", "peel", "microneedling"],
    answer: () => [
      "Only a skin professional can decide whether a treatment, including VYRA, suits you, after a consultation. The app and the Skin Coach never recommend treatments from a photo.",
      "You can book a consultation with your clinic and bring your report.",
    ],
  },
  {
    key: "scan_tips",
    question: "How do I take a good scan photo?",
    keywords: ["photo", "picture", "selfie", "scan", "camera", "light"],
    answer: () => [
      "Face a window in soft daylight, with no make-up, hair away from your face and glasses off. Hold the phone at eye level and keep your whole face in the frame.",
      "Use the same place and time of day each time, so your scans can be compared fairly.",
    ],
  },
];

/** The answer to a client's question: safety first, then the best keyword match, else the fallback. */
export function answerQuestion(question: string, c: CoachContext): CoachAnswer {
  const q = ` ${question.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ")} `;
  if (c.result.medicalCheck.length && /\b(mark|spot|area|doctor)\b/.test(q)) return SAFETY_ANSWER;
  if (SAFETY_WORDS.some((w) => q.includes(` ${w}`))) return SAFETY_ANSWER;
  let best: Entry | null = null;
  let bestScore = 0;
  for (const e of ENTRIES) {
    const score = e.keywords.reduce((n, k) => n + (q.includes(` ${k}`) ? k.split(" ").length : 0), 0);
    if (score > bestScore) [best, bestScore] = [e, score];
  }
  if (!best) return FALLBACK_ANSWER;
  return { key: best.key, question: best.question, paragraphs: best.answer(c).filter(Boolean), safety: false };
}

/** Suggestion chips: the questions most useful to this client. */
export function suggestedQuestions(c: CoachContext): string[] {
  const keys = ["focus_first", "morning", "evening", "sunscreen", "how_long", "vyra"];
  if (c.plan.lifestyle.forYou.length) keys.splice(3, 0, "lifestyle");
  if (c.result.daily.makeup.length) keys.push("makeup");
  return keys.map((k) => ENTRIES.find((e) => e.key === k)!.question);
}
