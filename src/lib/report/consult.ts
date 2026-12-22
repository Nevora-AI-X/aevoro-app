/**
 * The everyday VYRA report in a skin consultant's words.
 *
 * Every sentence here is written in advance and reviewed; nothing is generated per client by an AI
 * model. Personal reports come from choosing and combining these sentences with what was actually
 * seen: how visible each sign is, where it is, what it looks like (features from fixed lists), the
 * client's own concerns and skin type, and what the photo itself allowed.
 *
 * Rules kept here (see tests/unit/consult.test.ts):
 * - Higher scores mean FEWER visible signs; levels say how visible a sign is ("more" = more visible).
 *   Both are turned into one tier (0 = few, 1 = some, 2 = more visible) before any word is chosen.
 * - Only what a photo can show: no condition names, no diagnosis, and nothing presented as measured
 *   (hydration, oil production, collagen or pigment depth are never claimed).
 * - Possible reasons are always worded as possibilities.
 * - Care advice is general, short and says why; never a product, a dose or a treatment.
 */
import type { RegionFinding } from "@/lib/engines/regions";
import type { DermArea } from "@/lib/face-areas";
import { METRIC_INFO, type MetricKey, type Reading, type Zone } from "@/lib/metrics";

/**
 * Clients see this wording only while it is approved by a named person.
 * Approved by AEVORO's owner on 2026-12-22 after reviewing old vs new samples.
 * Any wording change needs a new version and a new approval.
 */
export const CONSULT_VERSION = "vyra-consult-1";
export const CONSULT_STATUS = "approved" as "draft" | "approved";
export const CONSULT_APPROVED_BY: string | null = "AEVORO owner";
export const CONSULT_APPROVED_ON = "2026-12-22";

export type Tier = 0 | 1 | 2;
export const TIER_WORD: Record<Tier, string> = { 0: "Few visible signs", 1: "Some visible signs", 2: "More visible signs" };

/** One tier for any reading. A score runs 0-100 with higher = fewer visible signs (scoreBand). */
export function tierOf(r: Reading): Tier {
  if (r.level) return r.level === "more" ? 2 : r.level === "some" ? 1 : 0;
  return r.score >= 75 ? 0 : r.score >= 55 ? 1 : 2;
}
const tierOfGrade = (g: number): Tier => (g >= 3 ? 2 : g >= 2 ? 1 : 0);

export type ConsultInput = {
  metrics: { key: MetricKey; reading: Reading }[];
  zoneMetrics: { zone: Zone; key: MetricKey; reading: Reading }[];
  /** DERM IQ region grades, when the engine gave them. Preferred over zone readings. */
  findings?: RegionFinding[];
  /** What the client said matters to them (profile main_concerns). */
  mainConcerns?: string[];
  /** The skin type the client chose themselves, if any. Never guessed. */
  selfSkinType?: string | null;
  /** Notes about the photo (light, make-up, focus) that limit what it shows. */
  photoNotes?: string[];
};

/** A care step. "why" is left empty where an earlier sign already gave the same step its reason. */
type Care = { key: string; text: string; why: string };
export type SignReport = {
  key: MetricKey;
  label: string;
  tier: Tier;
  tierWord: string;
  where: string | null;
  observation: string;
  meaning: string;
  impact: string;
  care: Care[];
  clientConcern: boolean;
};
export type RegionReport = { key: string; label: string; text: string; tier: Tier };
export type ConsultReport = {
  version: string;
  status: "draft" | "approved";
  summary: { overview: string; strengths: string[]; concerns: string[]; attention: string[]; priorities: Care[]; photoNote: string | null };
  signs: SignReport[];
  regions: RegionReport[];
};

// ---------------------------------------------------------------------------------------------
// Care advice: one reviewed list, each with the reason it matters.

const CARE: Record<string, Care> = {
  spf: { key: "spf", text: "Use a broad-spectrum SPF 30 to 50 every morning, and reapply when you are outdoors", why: "Daylight is one of the most common reasons lines, dark marks and uneven tone become more noticeable over time." },
  gentle_cleanse: { key: "gentle_cleanse", text: "Keep to a gentle cleanser, morning and evening", why: "Harsh or frequent washing can leave skin tight and irritated, which often makes shine, redness and texture look worse." },
  moisturise: { key: "moisturise", text: "Moisturise daily with a texture that suits your skin", why: "A comfortable, well-cared-for surface reflects light more evenly and makes fine lines and roughness less obvious." },
  light_moisturiser: { key: "light_moisturiser", text: "Choose a light, non-greasy moisturiser rather than skipping it", why: "Skipping moisturiser rarely reduces shine, and a light texture keeps the skin comfortable without feeling heavy." },
  no_over_exfoliate: { key: "no_over_exfoliate", text: "Exfoliate gently and not more than two or three times a week", why: "Too much scrubbing or acid use can roughen the surface and bring on redness instead of smoothing it." },
  no_picking: { key: "no_picking", text: "Avoid picking or squeezing spots", why: "Picking makes a blemish last longer and can leave a mark that stays for weeks after the spot has gone." },
  one_new_product: { key: "one_new_product", text: "Introduce one new product at a time, a few weeks apart", why: "It lets you see what suits your skin, and makes it easy to tell which product is the cause if your skin reacts." },
  review_products: { key: "review_products", text: "Review products that sting, burn or leave your skin tight", why: "Fragrance-heavy or very active products are a common reason for visible redness, and simpler routines are often calmer." },
  sleep_eyes: { key: "sleep_eyes", text: "Be gentle around the eyes and keep regular sleep where you can", why: "The under-eye skin is thin and responds quickly to rubbing, tiredness and late nights." },
  consult: { key: "consult", text: "Ask your skin consultant to check this in person", why: "Some signs have more than one possible cause, and the right care depends on which one it is, which a photo can't settle." },
};

// ---------------------------------------------------------------------------------------------
// Where a sign shows: region grades when we have them, else the zones of the facial map.

const AREA_WORD: Record<DermArea, string> = {
  forehead: "the forehead",
  glabella: "between the brows",
  right_temple: "the right temple",
  left_temple: "the left temple",
  right_under_eye: "under the right eye",
  left_under_eye: "under the left eye",
  nose: "the nose",
  right_cheek: "the right cheek",
  left_cheek: "the left cheek",
  perioral: "around the mouth",
  chin: "the chin",
  jawline: "the jawline",
};
const ZONE_WORD: Record<Zone, string> = {
  forehead: "the forehead",
  nose: "the nose",
  right_cheek: "the right cheek",
  left_cheek: "the left cheek",
  chin: "the chin",
  under_eyes: "under the eyes",
};
/** Region signs that feed each whole-face sign. */
const REGION_SIGNS_FOR: Partial<Record<MetricKey, string[]>> = {
  lines: ["lines"],
  pores: ["pores"],
  texture: ["texture", "flaking"],
  breakouts: ["breakouts"],
  redness: ["redness"],
  spots_pigmentation: ["spots_pigmentation"],
  evenness: ["evenness"],
  oiliness: ["oiliness"],
  dark_circles: ["dark_circles"],
  eye_bags: ["eye_bags"],
};

function joinWords(items: string[]) {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Pairs read better as one place: "both cheeks", "under both eyes". */
function placeWords(places: string[]) {
  const set = new Set(places);
  const pair = (a: string, b: string, both: string) => {
    if (set.has(a) && set.has(b)) {
      set.delete(a);
      set.delete(b);
      set.add(both);
    }
  };
  pair("the right cheek", "the left cheek", "both cheeks");
  pair("under the right eye", "under the left eye", "under both eyes");
  pair("the right temple", "the left temple", "both temples");
  return joinWords([...set]);
}

type Seen = { where: string | null; features: Set<string>; spread: boolean };

function seenFor(key: MetricKey, input: ConsultInput): Seen {
  const signs = REGION_SIGNS_FOR[key];
  if (input.findings?.length && signs) {
    const shown = input.findings
      .filter((f) => signs.includes(f.concern) && f.grade !== null && f.grade >= 2)
      .sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0));
    const areas = [...new Set(shown.map((f) => f.area))];
    return {
      where: areas.length ? placeWords(areas.slice(0, 4).map((a) => AREA_WORD[a])) : null,
      features: new Set(shown.flatMap((f) => f.features)),
      spread: areas.length >= 4 || shown.some((f) => f.spread === "widespread"),
    };
  }
  const zones = input.zoneMetrics.filter((z) => z.key === key && tierOf(z.reading) >= 1).map((z) => ZONE_WORD[z.zone]);
  return { where: zones.length ? placeWords(zones) : null, features: new Set(), spread: zones.length >= 3 };
}

// ---------------------------------------------------------------------------------------------
// The words for each sign. Each is written on its own, so reports don't repeat one pattern.

type Ctx = { tier: Tier; at: string; where: string | null; f: Set<string>; spread: boolean; type?: string | null };
type Words = {
  observation: (c: Ctx) => string;
  meaning: (c: Ctx) => string;
  impact: (c: Ctx) => string;
  care: (c: Ctx) => string[];
};

const at = (where: string | null, fallback: string) => (where ? where : fallback);
/** "on the nose", but "under both eyes", "between the brows", "around the mouth". */
const loc = (where: string) => (/^(under|between|around)\b/.test(where) ? where : `on ${where}`);

const WORDS: Partial<Record<MetricKey, Words>> = {
  lines: {
    observation: (c) =>
      c.tier === 2
        ? `Lines are clearly noticeable${c.where ? ` ${loc(c.at)}` : " in several areas"}${c.f.has("deeper_set") ? ", and some look set rather than fine" : ""}.`
        : c.tier === 1
          ? `A few fine lines are visible${c.where ? ` ${loc(c.at)}` : ""}${c.f.has("fanning") ? ", fanning out from the corners of the eyes" : c.f.has("horizontal") ? ", running horizontally" : ""}.`
          : "Lines are barely visible, and the skin looks smooth in the analysed areas.",
    meaning: (c) =>
      c.tier === 0
        ? "There is little here that needs attention beyond keeping up good daily habits."
        : c.f.has("deeper_set")
          ? "Set lines tend to stay visible when the face is relaxed, while finer lines show mostly with expression. A photo can't fully tell the two apart."
          : "Fine lines like these usually follow the way the face moves, and they show more when the skin feels dry or after a lot of time in the sun.",
    impact: (c) =>
      c.tier === 0 ? "Your skin should look smooth in most light." : "They can make the skin look less smooth, especially in strong side light or close up.",
    care: (c) => (c.tier === 0 ? ["spf"] : ["spf", "moisturise"]),
  },
  pores: {
    observation: (c) =>
      c.tier === 0
        ? "Pores are fine and hard to see, which gives the surface a refined look."
        : `Pores are ${c.tier === 2 ? "clearly visible" : "visible"} ${c.where ? loc(c.at) : "on the centre of the face"}${c.f.has("with_blackheads") ? ", with some dark plugs in them" : ""}.`,
    meaning: (c) =>
      c.tier === 0
        ? "This usually comes with a balanced, even surface."
        : "Pore size is largely natural, but pores look bigger when they fill with oil and dead skin, which is common on the nose and inner cheeks.",
    impact: (c) =>
      c.tier === 0 ? "Make-up and the skin itself should sit smoothly." : "They can make the skin look less smooth up close, and make-up may settle into them.",
    care: (c) => (c.tier === 0 ? [] : ["gentle_cleanse", "no_over_exfoliate"]),
  },
  texture: {
    observation: (c) =>
      c.tier === 0
        ? "The surface looks smooth and even."
        : `The surface shows ${c.tier === 2 ? "clear" : "some"} unevenness${c.where ? ` ${loc(c.at)}` : ""}${c.f.has("small_bumps") ? ", with small bumps" : c.f.has("indented_marks") ? ", including small dips in the skin" : c.f.has("fine_flakes") || c.f.has("dry_looking_patches") ? ", with some dry-looking patches" : ""}.`,
    meaning: (c) =>
      c.tier === 0
        ? "An even surface reflects light well, which helps the skin look fresh."
        : c.f.has("indented_marks")
          ? "Small dips often remain where earlier blemishes healed. They change slowly, so it helps to look at them with your consultant."
          : "Roughness often comes from a build-up of dead skin or from skin that feels dry, and it usually responds to a steady, gentle routine.",
    impact: (c) => (c.tier === 0 ? "Make-up should go on evenly." : "It can make the skin feel less soft and catch the light unevenly."),
    care: (c) => (c.tier === 0 ? [] : c.f.has("indented_marks") ? ["moisturise", "consult"] : ["moisturise", "no_over_exfoliate"]),
  },
  breakouts: {
    observation: (c) =>
      c.tier === 0
        ? "Very few blemishes are visible."
        : `${c.tier === 2 ? "Several" : "A few"} blemishes are visible${c.where ? ` ${loc(c.at)}` : ""}${c.f.has("closed_bumps") ? ", mostly small closed bumps" : c.f.has("red_bumps") ? ", some of them red" : c.f.has("marks_after_blemishes") ? ", along with flat marks where earlier spots were" : ""}.`,
    meaning: (c) =>
      c.tier === 0
        ? "The skin looks clear at the moment."
        : "Spots come and go for many reasons, such as oil, blocked pores, products, stress or hormonal changes. Where they cluster can be a useful clue to talk about with your consultant.",
    impact: (c) =>
      c.tier === 0 ? "Your complexion should look even." : "Blemishes, and the marks they can leave behind, may make the complexion look less even.",
    care: (c) => (c.tier === 0 ? [] : c.tier === 2 ? ["no_picking", "gentle_cleanse", "consult"] : ["no_picking", "gentle_cleanse"]),
  },
  redness: {
    observation: (c) =>
      c.tier === 0
        ? "Little visible redness shows in this photo."
        : `${c.tier === 2 ? "Clear" : "Some"} redness is visible${c.where ? ` ${loc(c.at)}` : ""}${c.f.has("fine_visible_vessels") ? ", including fine red lines" : c.f.has("around_blemishes") ? ", mostly around blemishes" : c.f.has("patchy") ? ", in patches" : ""}.`,
    meaning: (c) =>
      c.tier === 0
        ? "The complexion looks calm."
        : "Redness can come from sensitivity, a product that doesn't suit you, heat, sun or simply how close blood vessels sit to the surface. Light and camera colour also affect how red skin looks in a photo.",
    impact: (c) =>
      c.tier === 0 ? "Your skin tone should look even." : "It can make the complexion look less even, and the skin may feel warm or sensitive at times.",
    care: (c) => (c.tier === 0 ? [] : c.tier === 2 || c.f.has("fine_visible_vessels") ? ["review_products", "spf", "consult"] : ["review_products", "spf"]),
  },
  spots_pigmentation: {
    observation: (c) =>
      c.tier === 0
        ? "Very few dark spots are visible."
        : `${c.f.has("larger_patches") ? "Patches of darker pigment" : "Dark spots"} are ${c.tier === 2 ? "clearly" : ""} visible${c.where ? ` ${loc(c.at)}` : " across the face"}${c.f.has("marks_at_blemish_sites") ? ", some where blemishes used to be" : ""}.`.replace("are  visible", "are visible"),
    meaning: (c) =>
      c.tier === 0
        ? "Your tone looks clear in the analysed areas."
        : c.f.has("marks_at_blemish_sites")
          ? "Marks left by earlier blemishes usually fade slowly, and daylight can keep them darker for longer."
          : "Dark spots and patches are most often linked with daylight over the years, and they tend to darken again without daily protection.",
    impact: (c) =>
      c.tier === 0 ? "Your complexion should look even without make-up." : "They can make the complexion look uneven, and are often more noticeable without make-up.",
    care: (c) => (c.tier === 0 ? ["spf"] : c.f.has("larger_patches") ? ["spf", "one_new_product", "consult"] : ["spf", "one_new_product"]),
  },
  radiance: {
    observation: (c) =>
      c.tier === 0
        ? "The skin reflects light well and looks fresh."
        : c.tier === 2
          ? "The skin looks noticeably dull in this photo, with little natural glow."
          : "The complexion looks a little dull in places, with uneven brightness.",
    meaning: (c) =>
      c.tier === 0
        ? "Healthy-looking brightness usually comes from a smooth, well-cared-for surface."
        : "Dullness often follows a rough surface, tiredness or skin that feels dry, and the light in a photo plays a part too.",
    impact: (c) => (c.tier === 0 ? "Your skin should look healthy and rested." : "It can make the skin look tired or less fresh than it feels."),
    care: (c) => (c.tier === 0 ? [] : ["moisturise", "spf"]),
  },
  evenness: {
    observation: (c) =>
      c.tier === 0
        ? "The skin tone looks even across the face."
        : `The tone is ${c.tier === 2 ? "clearly" : "slightly"} uneven${c.where ? `, most of all ${loc(c.at)}` : ""}${c.f.has("blotchy") ? ", with a blotchy look" : ""}.`,
    meaning: (c) =>
      c.tier === 0
        ? "An even tone is one of the clearest signs of skin in good balance."
        : "Uneven tone usually builds up from a mix of pigment, redness and daylight, so it improves most with steady, everyday protection.",
    impact: (c) => (c.tier === 0 ? "You may need little make-up to even things out." : "It can make the complexion look patchy, especially in daylight."),
    care: (c) => (c.tier === 0 ? [] : ["spf", "one_new_product"]),
  },
  oiliness: {
    observation: (c) =>
      c.tier === 0
        ? "There is little surface shine."
        : `${c.tier === 2 || c.f.has("heavy_shine") ? "Clear" : "Some"} surface shine shows${c.where ? ` ${loc(c.at)}` : " on the centre of the face"}.`,
    meaning: (c) =>
      c.tier === 0
        ? "The skin looks balanced, not oily."
        : `The forehead, nose and chin naturally make more oil than the rest of the face${c.type === "oily" || c.type === "combination" ? `, which fits the ${c.type} skin you described` : ""}. A photo can't measure oil, so how your skin feels during the day matters too.`,
    impact: (c) =>
      c.tier === 0 ? "Make-up should stay in place well." : "Shine can build up over the day and may make pores look more visible.",
    care: (c) => (c.tier === 0 ? [] : ["gentle_cleanse", "light_moisturiser"]),
  },
  dark_circles: {
    observation: (c) =>
      c.tier === 0
        ? "The under-eye area looks bright, with little darkness."
        : `${c.tier === 2 ? "Clear" : "Some"} darkness shows under the eyes${c.f.has("shadow_from_hollow") ? ", partly from shadow in a natural hollow" : c.f.has("bluish_purple") ? ", with a bluish tone" : c.f.has("brownish") ? ", with a brownish tone" : ""}.`,
    meaning: (c) =>
      c.tier === 0
        ? "The eye area looks rested."
        : "Under-eye darkness can come from pigment, from blood vessels showing through thin skin, or from shadow cast by the shape of the area, and each needs different care.",
    impact: (c) => (c.tier === 0 ? "You should look rested in photos." : "It can give a tired look even when you feel rested."),
    care: (c) => (c.tier === 0 ? [] : c.tier === 2 ? ["sleep_eyes", "spf", "consult"] : ["sleep_eyes", "spf"]),
  },
  eye_bags: {
    observation: (c) =>
      c.tier === 0 ? "Little puffiness shows under the eyes." : `${c.tier === 2 ? "Clear" : "Some"} puffiness shows under the eyes.`,
    meaning: (c) =>
      c.tier === 0
        ? "The lower lids look smooth."
        : "Puffiness often changes through the day with sleep, salt and allergies, while a fixed fold tends to follow the natural shape of the face.",
    impact: (c) => (c.tier === 0 ? "The eye area should look fresh." : "It can make the eyes look tired, often most in the morning."),
    care: (c) => (c.tier === 0 ? [] : ["sleep_eyes"]),
  },
  tear_trough: {
    observation: (c) => (c.tier === 0 ? "The area under the eyes looks smooth." : `A ${c.tier === 2 ? "clear" : "slight"} hollow shows under the eyes.`),
    meaning: (c) => (c.tier === 0 ? "There is little shadowing under the eyes." : "This hollow mostly follows the natural shape of the face, and light from above deepens its shadow."),
    impact: (c) => (c.tier === 0 ? "The eye area should look even." : "Its shadow can look like darkness under the eyes."),
    care: (c) => (c.tier === 0 ? [] : ["consult"]),
  },
};

/** Client concerns (profile) that match each sign. */
const CONCERN_OF: Partial<Record<MetricKey, string>> = {
  lines: "lines",
  pores: "pores",
  spots_pigmentation: "pigmentation",
  redness: "redness",
  breakouts: "breakouts",
  texture: "texture",
  evenness: "uneven_tone",
  oiliness: "oiliness",
  dark_circles: "under_eye",
  eye_bags: "under_eye",
  tear_trough: "under_eye",
};

// ---------------------------------------------------------------------------------------------
// Regions: one short paragraph each, from the signs that region was checked for.

type RegionGroup = { key: string; label: string; areas: DermArea[]; zones: Zone[] };
const REGION_GROUPS: RegionGroup[] = [
  { key: "forehead", label: "Forehead", areas: ["forehead", "glabella"], zones: ["forehead"] },
  { key: "eyes", label: "Eye area", areas: ["right_under_eye", "left_under_eye", "right_temple", "left_temple"], zones: ["under_eyes"] },
  { key: "nose", label: "Nose", areas: ["nose"], zones: ["nose"] },
  { key: "right_cheek", label: "Right cheek", areas: ["right_cheek"], zones: ["right_cheek"] },
  { key: "left_cheek", label: "Left cheek", areas: ["left_cheek"], zones: ["left_cheek"] },
  { key: "mouth_chin", label: "Mouth, chin and jawline", areas: ["perioral", "chin", "jawline"], zones: ["chin"] },
];

/** Words for a sign inside a region sentence: clearly visible, mildly visible, and calm. */
const REGION_NOUN: Record<string, { strong: string; mild: string; calm: string }> = {
  lines: { strong: "noticeable fine lines", mild: "some fine lines", calm: "few lines" },
  pores: { strong: "clearly visible pores", mild: "some visible pores", calm: "fine pores" },
  texture: { strong: "noticeable unevenness", mild: "some unevenness", calm: "smooth texture" },
  flaking: { strong: "noticeable dry patches", mild: "a few dry-looking patches", calm: "no dry patches" },
  breakouts: { strong: "several blemishes", mild: "a few blemishes", calm: "few blemishes" },
  redness: { strong: "clear redness", mild: "some redness", calm: "little redness" },
  spots_pigmentation: { strong: "clear dark spots", mild: "some dark spots", calm: "few dark spots" },
  evenness: { strong: "a clearly uneven tone", mild: "a slightly uneven tone", calm: "an even tone" },
  oiliness: { strong: "clear shine", mild: "some shine", calm: "little shine" },
  dark_circles: { strong: "noticeable darkness", mild: "some darkness", calm: "little darkness" },
  eye_bags: { strong: "noticeable puffiness", mild: "slight puffiness", calm: "little puffiness" },
  radiance: { strong: "a dull look", mild: "slight dullness", calm: "good brightness" },
};

/** The one line of care each region ends on, for its most visible sign. */
const REGION_CARE: Record<string, string> = {
  lines: "Daily sun protection and a good moisturiser help keep this area smooth.",
  pores: "Gentle, regular cleansing helps keep this area clear without drying it out.",
  texture: "A steady routine with gentle exfoliation now and then usually helps smooth this area.",
  flaking: "A richer moisturiser here, and less scrubbing, should make it more comfortable.",
  breakouts: "Leaving spots here alone, and cleansing gently, helps them settle without marks.",
  redness: "Simple, fragrance-free products tend to suit this area best.",
  spots_pigmentation: "Sunscreen every day is the most useful step for this area.",
  evenness: "Sunscreen every day helps stop the tone here becoming more uneven.",
  oiliness: "A light moisturiser and gentle cleansing keep shine here in balance.",
  dark_circles: "Gentle care and good rest help, and your consultant can check the cause in person.",
  eye_bags: "Rest, and patting rather than rubbing products in, help this delicate area.",
};

function regionReports(input: ConsultInput): RegionReport[] {
  const out: RegionReport[] = [];
  for (const g of REGION_GROUPS) {
    const signs = new Map<string, Tier>();
    if (input.findings?.length) {
      for (const f of input.findings) {
        if (!g.areas.includes(f.area) || f.grade === null || f.visibility === "hidden") continue;
        signs.set(f.concern, Math.max(signs.get(f.concern) ?? 0, tierOfGrade(f.grade)) as Tier);
      }
    } else {
      for (const z of input.zoneMetrics) {
        if (!g.zones.includes(z.zone)) continue;
        signs.set(z.key, Math.max(signs.get(z.key) ?? 0, tierOf(z.reading)) as Tier);
      }
    }
    const known = [...signs.entries()].filter(([s]) => REGION_NOUN[s]);
    if (!known.length) continue;
    const seen = known.filter(([, t]) => t >= 1).sort((a, b) => b[1] - a[1]);
    const calm = known.filter(([, t]) => t === 0).map(([s]) => REGION_NOUN[s].calm);
    const tier = (seen[0]?.[1] ?? 0) as Tier;
    const name = g.label === "Eye area" ? "The eye area" : g.label === "Mouth, chin and jawline" ? "The lower face" : `The ${g.label.toLowerCase()}`;
    let text: string;
    if (!seen.length) {
      text = `${name} looks clear and balanced, with ${joinWords(calm.slice(0, 3))}. Keeping up your usual routine is enough here.`;
    } else {
      const words = seen.map(([sg, t]) => (t === 2 ? REGION_NOUN[sg].strong : REGION_NOUN[sg].mild));
      const parts: string[] = [`${name} shows ${joinWords(words)}.`];
      if (calm.length) parts.push(`Otherwise it has ${joinWords(calm.slice(0, 2))}.`);
      parts.push(REGION_CARE[seen[0][0]] ?? "");
      text = parts.filter(Boolean).join(" ");
    }
    out.push({ key: g.key, label: g.label, text, tier });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

const SIGN_SHORT: Partial<Record<MetricKey, string>> = {
  lines: "fine lines",
  pores: "visible pores",
  texture: "surface texture",
  breakouts: "blemishes",
  redness: "redness",
  spots_pigmentation: "dark spots",
  radiance: "dullness",
  evenness: "uneven tone",
  oiliness: "shine",
  dark_circles: "under-eye darkness",
  eye_bags: "under-eye puffiness",
  tear_trough: "under-eye hollows",
};
const STRENGTH: Partial<Record<MetricKey, string>> = {
  lines: "smooth skin with few lines",
  pores: "refined-looking pores",
  texture: "an even surface",
  breakouts: "few blemishes",
  redness: "a calm complexion",
  spots_pigmentation: "few dark spots",
  radiance: "good natural brightness",
  evenness: "an even tone",
  oiliness: "balanced shine",
  dark_circles: "a bright under-eye area",
  eye_bags: "smooth lower lids",
};

export function consultReport(input: ConsultInput): ConsultReport {
  const concerns = new Set(input.mainConcerns ?? []);
  const signs: SignReport[] = input.metrics.flatMap(({ key, reading }) => {
    const w = WORDS[key];
    if (!w) return [];
    const tier = tierOf(reading);
    const s = seenFor(key, input);
    const c: Ctx = { tier, at: at(s.where, ""), where: s.where, f: s.features, spread: s.spread, type: input.selfSkinType };
    return [
      {
        key,
        label: METRIC_INFO[key].label,
        tier,
        tierWord: TIER_WORD[tier],
        where: tier ? s.where : null,
        observation: w.observation(c),
        meaning: w.meaning(c),
        impact: w.impact(c),
        care: w.care(c).map((k) => CARE[k]),
        clientConcern: CONCERN_OF[key] ? concerns.has(CONCERN_OF[key]!) : false,
      },
    ];
  });

  // Most visible first; the client's own concerns first among equals.
  const ranked = [...signs].sort((a, b) => b.tier - a.tier || Number(b.clientConcern) - Number(a.clientConcern));
  // Each reason is given once, with the first sign that needs that step, so the report doesn't repeat itself.
  const explained = new Set<string>();
  const signsOut = ranked.map((s) => ({
    ...s,
    care: s.care.map((c) => {
      const first = !explained.has(c.key);
      explained.add(c.key);
      return first ? c : { ...c, why: "" };
    }),
  }));
  const visible = ranked.filter((s) => s.tier >= 1);
  const main = visible.filter((s) => s.tier === 2).length ? visible.filter((s) => s.tier === 2) : visible.slice(0, 2);
  const strengths = ranked.filter((s) => s.tier === 0 && STRENGTH[s.key]).map((s) => STRENGTH[s.key]!);
  const attention = visible.filter((s) => !main.includes(s)).map((s) => SIGN_SHORT[s.key] ?? s.label.toLowerCase());
  const askedButClear = signs.filter((s) => s.clientConcern && s.tier === 0).map((s) => SIGN_SHORT[s.key] ?? s.label.toLowerCase());

  // Three priorities: the care steps of the most visible signs, in order, each once.
  const priorities: Care[] = [];
  for (const s of visible)
    for (const c of s.care) {
      if (priorities.some((p) => p.key === c.key)) continue;
      // "Check this in person" needs to say what, once it stands on its own in the summary.
      priorities.push(c.key === "consult" ? { ...c, text: `Ask your skin consultant to check the ${SIGN_SHORT[s.key] ?? s.label.toLowerCase()} in person` } : c);
    }
  for (const k of ["spf", "gentle_cleanse", "moisturise"]) if (!priorities.some((p) => p.key === k)) priorities.push(CARE[k]);

  const short = (s: SignReport) => SIGN_SHORT[s.key] ?? s.label.toLowerCase();
  const places = new Set(main.map((s) => s.where));
  // One place for all: "visible pores and shine on the nose", not "pores on the nose and shine on the nose".
  const mainWords =
    places.size === 1 && main[0]?.where && main.length > 1
      ? [`${joinWords(main.map(short))} ${loc(main[0].where)}`]
      : main.map((s) => (s.where ? `${short(s)} ${loc(s.where)}` : short(s)));
  let overview: string;
  if (!visible.length) {
    overview = "Your skin looks clear and balanced in this photo, with no sign standing out. The aim now is to keep it that way with simple, consistent daily care.";
  } else if (visible.every((s) => s.tier === 1) && visible.length <= 3) {
    overview = `Your skin looks healthy overall, with a few mild points to look after: ${joinWords(mainWords.concat(attention).slice(0, 3))}. None of them stands out strongly in this photo.`;
  } else {
    const watch = attention.slice(0, 3);
    overview =
      `The main things your skin shows in this photo are ${joinWords(mainWords.slice(0, 3))}.` +
      (strengths.length ? ` On the positive side, it has ${joinWords(strengths.slice(0, 3))}.` : "") +
      (watch.length ? ` Milder points worth keeping an eye on are ${joinWords(watch)}.` : "");
  }
  if (askedButClear.length) overview += ` You mentioned ${joinWords(askedButClear)}, which look mild in this photo.`;

  const notes = input.photoNotes ?? [];
  return {
    version: CONSULT_VERSION,
    status: CONSULT_STATUS,
    summary: {
      overview,
      strengths: strengths.slice(0, 4),
      concerns: mainWords.slice(0, 3),
      attention: attention.slice(0, 4),
      priorities: priorities.slice(0, 3),
      photoNote: notes.length ? "Some conditions in this photo limit what it shows, so read the findings below as a guide rather than a final word." : null,
    },
    signs: signsOut,
    regions: regionReports(input),
  };
}

/** True when clients may see this wording; until then only staff and previews show it. */
export const consultIsLive = () => CONSULT_STATUS === "approved" && !!CONSULT_APPROVED_BY;
