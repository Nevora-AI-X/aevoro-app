// DERM IQ region observations (phase 2): what an engine saw in each of the twelve face regions.
//
// The AI answers in a fixed format, never free text: for each sign in each region, a grade from
// 0 to 4 (or "unclear"), how far the sign spreads, and features picked from fixed lists. It names
// regions by the side of the PHOTO, because that is all it can see; the face points from the photo
// checks then say which side of the photo is the customer's right. Confidence is worked out here,
// from what the AI could see and the photo's conditions, never taken from the model.

import { z } from "zod";
import { DERM_AREAS, type AreaOutline, type DermArea } from "@/lib/face-areas";
import type { Level } from "@/lib/metrics";

/** Signs the AI may grade in a region. Only "flaking" is not also a whole-face measurement. */
export const REGION_SIGNS = [
  "lines",
  "pores",
  "texture",
  "breakouts",
  "redness",
  "spots_pigmentation",
  "evenness",
  "oiliness",
  "dark_circles",
  "eye_bags",
  "flaking",
] as const;
export type RegionSign = (typeof REGION_SIGNS)[number];

/** Features the AI may tick for a sign: what the sign looks like, never what causes it. */
export const SIGN_FEATURES = {
  lines: ["horizontal", "vertical", "fanning", "fine", "deeper_set"],
  pores: ["clustered", "with_blackheads"],
  texture: ["rough_looking", "small_bumps", "indented_marks", "uneven_surface"],
  breakouts: ["blackheads", "closed_bumps", "red_bumps", "marks_after_blemishes", "clustered"],
  redness: ["diffuse", "patchy", "around_blemishes", "fine_visible_vessels"],
  spots_pigmentation: ["small_spots", "larger_patches", "freckle_like", "marks_at_blemish_sites"],
  evenness: ["blotchy", "darker_than_surrounding", "lighter_than_surrounding"],
  oiliness: ["shine", "heavy_shine"],
  dark_circles: ["brownish", "bluish_purple", "shadow_from_hollow"],
  eye_bags: ["puffiness", "lower_lid_fold"],
  flaking: ["fine_flakes", "dry_looking_patches"],
} as const satisfies Record<RegionSign, readonly string[]>;

/** Which signs are graded in each region (customer's sides; both sides of a pair get the same list). */
export const SIGNS_BY_AREA: Record<DermArea, readonly RegionSign[]> = {
  forehead: ["lines", "texture", "breakouts", "oiliness", "spots_pigmentation", "evenness", "flaking"],
  glabella: ["lines", "redness", "breakouts", "oiliness"],
  right_temple: ["lines", "spots_pigmentation", "texture"],
  left_temple: ["lines", "spots_pigmentation", "texture"],
  right_under_eye: ["dark_circles", "eye_bags", "lines", "texture"],
  left_under_eye: ["dark_circles", "eye_bags", "lines", "texture"],
  nose: ["pores", "oiliness", "redness", "breakouts", "flaking"],
  right_cheek: ["pores", "redness", "spots_pigmentation", "texture", "breakouts", "evenness", "flaking"],
  left_cheek: ["pores", "redness", "spots_pigmentation", "texture", "breakouts", "evenness", "flaking"],
  perioral: ["lines", "spots_pigmentation", "texture", "breakouts", "redness", "flaking"],
  chin: ["breakouts", "texture", "oiliness", "pores", "redness"],
  jawline: ["breakouts", "texture", "spots_pigmentation", "redness"],
};

export const SPREADS = ["none", "single", "scattered", "widespread"] as const;
export type Spread = (typeof SPREADS)[number];
export const VISIBILITY = ["full", "partial", "hidden"] as const;
export type Visibility = (typeof VISIBILITY)[number];
export type Confidence = "low" | "medium" | "high";

/** Reasons the AI may give for "have this checked by a doctor". They never name a condition. */
export const REFERRAL_REASONS = [
  "mark_unlike_others",
  "irregular_or_multicoloured_mark",
  "bleeding_or_crusted",
  "open_or_sore_skin",
  "severe_redness_or_swelling",
] as const;
export type ReferralReason = (typeof REFERRAL_REASONS)[number];

/** How the AI names regions: by the side of the photo as it sees it. */
const PHOTO_REGIONS = {
  forehead: "forehead",
  glabella: "glabella",
  temple_image_left: "temple",
  temple_image_right: "temple",
  under_eye_image_left: "under_eye",
  under_eye_image_right: "under_eye",
  nose: "nose",
  cheek_image_left: "cheek",
  cheek_image_right: "cheek",
  perioral: "perioral",
  chin: "chin",
  jawline: "jawline",
} as const;
export type PhotoRegion = keyof typeof PHOTO_REGIONS;
export const PHOTO_REGION_KEYS = Object.keys(PHOTO_REGIONS) as PhotoRegion[];

const signsOfPhotoRegion = (r: PhotoRegion): readonly RegionSign[] => {
  const kind = PHOTO_REGIONS[r];
  return kind === "temple" || kind === "under_eye" || kind === "cheek" ? SIGNS_BY_AREA[`right_${kind}`] : SIGNS_BY_AREA[kind];
};

// Strings, so the structured-output schema stays a plain enum. Array lengths are capped in code,
// not in the schema, so one extra feature never makes a paid answer unreadable.
// Features are plain strings here: a list of allowed features for every sign in every region made
// the answer format too large for the API ("compiled grammar is too large"). regionFindings keeps
// only features from SIGN_FEATURES, so anything else the model writes is dropped, never shown.
const Grade = z.enum(["0", "1", "2", "3", "4", "unclear"]);
const SignAnswer = z.object({
  grade: Grade,
  spread: z.enum(SPREADS),
  features: z.array(z.string()),
});

function regionAnswer(r: PhotoRegion) {
  const signs = signsOfPhotoRegion(r);
  return z.object({
    visibility: z.enum(VISIBILITY),
    signs: z.object(Object.fromEntries(signs.map((s) => [s, SignAnswer])) as Record<string, typeof SignAnswer>),
  });
}

export const RegionObservations = z.object({
  redness_judgeable: z.enum(["yes", "limited"]),
  regions: z.object(Object.fromEntries(PHOTO_REGION_KEYS.map((r) => [r, regionAnswer(r)])) as Record<PhotoRegion, ReturnType<typeof regionAnswer>>),
  referrals: z.array(z.object({ region: z.enum(PHOTO_REGION_KEYS as [PhotoRegion, ...PhotoRegion[]]), reason: z.enum(REFERRAL_REASONS) })),
});
export type RegionObservationsAnswer = z.infer<typeof RegionObservations>;

/**
 * The same answer as the model writes it: lists instead of one fixed object per region and sign.
 * One object per region and sign made the answer format too large for the API ("compiled
 * grammar is too large"); a list of one region shape and one sign shape stays small.
 * fromWire turns it into RegionObservations, so everything after it is unchanged.
 */
export const RegionObservationsWire = z.object({
  redness_judgeable: z.enum(["yes", "limited"]),
  regions: z.array(
    z.object({
      region: z.enum(PHOTO_REGION_KEYS as [PhotoRegion, ...PhotoRegion[]]),
      visibility: z.enum(VISIBILITY),
      signs: z.array(z.object({ sign: z.enum(REGION_SIGNS), grade: Grade, spread: z.enum(SPREADS), features: z.array(z.string()) })),
    }),
  ),
  referrals: RegionObservations.shape.referrals,
});
export type RegionObservationsWireAnswer = z.infer<typeof RegionObservationsWire>;

/**
 * Lists to the fixed shape. A sign that doesn't belong to its region is dropped; a region or sign
 * the model left out counts as "unclear", never as clear skin.
 */
export function fromWire(wire: RegionObservationsWireAnswer): RegionObservationsAnswer {
  const regions = {} as RegionObservationsAnswer["regions"];
  for (const region of PHOTO_REGION_KEYS) {
    const reply = wire.regions.find((r) => r.region === region);
    const signs: Record<string, z.infer<typeof SignAnswer>> = {};
    for (const sign of signsOfPhotoRegion(region)) {
      const s = reply?.signs.find((x) => x.sign === sign);
      signs[sign] = s ? { grade: s.grade, spread: s.spread, features: s.features } : { grade: "unclear", spread: "none", features: [] };
    }
    (regions as Record<string, unknown>)[region] = { visibility: reply?.visibility ?? "full", signs };
  }
  return { redness_judgeable: wire.redness_judgeable, regions, referrals: wire.referrals };
}

/** The rules the AI reads for the region part of its answer. */
export const REGION_PROMPT = `Regions (image left and image right are the sides of the photo as you see it):
- forehead: above the brows, below the hairline
- glabella: between the brows
- temple_image_left / temple_image_right: beside the outer brow and the outer corner of the eye, out to the edge of the face (crow's feet show here)
- under_eye_image_left / under_eye_image_right: below the lower eyelid, down to the top of the cheek
- nose
- cheek_image_left / cheek_image_right
- perioral: around the mouth and lips
- chin
- jawline: along the lower edge of the face on both sides, between the cheeks and the chin

List every region once, each with its signs. For each region:
- visibility: full, partial (part hidden by hair, glasses, hands, shadow or the photo's edge) or hidden.
- For each sign listed for that region:
  grade, as a string: "0" = not visible; "1" = barely visible, only on a close look; "2" = clearly visible in a small part of the region; "3" = clearly visible over much of the region; "4" = pronounced across the region; "unclear" = you can't judge it (hidden, blurred, make-up or filter).
  spread: none (grade 0 or unclear), single (one spot or place), scattered (several separate places), widespread (most of the region).
  features: up to 3 from the list for that sign that describe what you see. Leave it empty when nothing fits or the grade is 0.

Extra signs for regions:
- eye_bags: puffiness below the eye
- flaking: visible flakes or dry-looking patches on the surface

redness_judgeable: "limited" when the lighting, a colour cast or the skin's natural colour make visible redness hard to judge fairly in this photo; otherwise "yes".

referrals: only when something looks like it should be checked by a doctor: a mark that looks unlike the others, a mark with an irregular edge or several colours, bleeding or crusting, open or sore skin, or severe redness or swelling. Give the region and the reason. Leave the list empty otherwise; most photos have none.`;

/** A region finding, as stored in area_findings. */
export type RegionFinding = {
  area: DermArea;
  concern: RegionSign;
  /** Null when the AI could not judge it (then confidence is always low). */
  grade: number | null;
  spread: Spread;
  features: string[];
  visibility: Visibility;
  confidence: Confidence;
};
export type RegionReferral = { area: DermArea; reason: ReferralReason };

/** The photo's conditions as the AI described them (same fields as the existing photo notes). */
export type PhotoConditions = {
  lighting: "even" | "uneven" | "dim" | "harsh";
  makeup: "none_seen" | "light" | "heavy" | "unsure";
  filter_or_retouching: "none_seen" | "possible" | "likely";
  focus: "sharp" | "soft";
};

const FINE_DETAIL = new Set<RegionSign>(["lines", "pores", "texture", "flaking"]);
const COLOUR = new Set<RegionSign>(["redness", "spots_pigmentation", "evenness", "dark_circles"]);

/**
 * How sure the finding is, from what the AI could see and the photo's conditions. It starts high
 * and drops one step for each thing that makes the sign harder to judge.
 */
export function confidenceOf(
  sign: RegionSign,
  visibility: Visibility,
  photo: PhotoConditions,
  rednessJudgeable: "yes" | "limited",
): Confidence {
  if (visibility === "hidden" || photo.filter_or_retouching === "likely") return "low";
  let drops = 0;
  if (visibility === "partial") drops++;
  if (photo.lighting !== "even" && (COLOUR.has(sign) || sign === "oiliness")) drops++;
  if (photo.lighting === "dim" || photo.lighting === "harsh") drops++;
  if (photo.focus === "soft" && FINE_DETAIL.has(sign)) drops++;
  if (photo.makeup === "heavy" && sign !== "eye_bags") drops += 2;
  else if (photo.makeup === "light" && (COLOUR.has(sign) || FINE_DETAIL.has(sign))) drops++;
  if (photo.filter_or_retouching === "possible") drops++;
  if (sign === "redness" && rednessJudgeable === "limited") drops++;
  return drops === 0 ? "high" : drops === 1 ? "medium" : "low";
}

/** Which side of the photo the customer's right side is on, from the face points. Unknown when they're missing. */
export function customerRightOnImage(
  areas: Partial<Record<DermArea, AreaOutline>> | undefined,
  zones?: Partial<Record<string, AreaOutline>>,
): "left" | "right" | null {
  const mid = (shapes?: AreaOutline) => {
    const xs = (shapes ?? []).flat().map((p) => p[0]);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined;
  };
  const r = mid(areas?.right_cheek) ?? mid(zones?.right_cheek);
  const l = mid(areas?.left_cheek) ?? mid(zones?.left_cheek);
  if (r === undefined || l === undefined || r === l) return null;
  return r < l ? "left" : "right";
}

/** The customer-side region for a region the AI named by its side of the photo. */
export function areaOf(region: PhotoRegion, rightOnImage: "left" | "right" | null): DermArea | null {
  const kind = PHOTO_REGIONS[region];
  if (kind !== "temple" && kind !== "under_eye" && kind !== "cheek") return kind;
  if (!rightOnImage) return null;
  const imageSide = region.endsWith("image_left") ? "left" : "right";
  return `${imageSide === rightOnImage ? "right" : "left"}_${kind}`;
}

/** Turns the AI's region answer into stored findings and referral flags. Unknown sides are left out. */
export function regionFindings(
  answer: RegionObservationsAnswer,
  photo: PhotoConditions,
  rightOnImage: "left" | "right" | null,
): { findings: RegionFinding[]; referrals: RegionReferral[] } {
  const findings: RegionFinding[] = [];
  for (const region of PHOTO_REGION_KEYS) {
    const area = areaOf(region, rightOnImage);
    const reply = answer.regions[region];
    if (!area || !reply) continue;
    for (const sign of SIGNS_BY_AREA[area]) {
      const s = reply.signs[sign];
      if (!s) continue;
      const judged = s.grade !== "unclear" && reply.visibility !== "hidden";
      const grade = judged ? Number(s.grade) : null;
      findings.push({
        area,
        concern: sign,
        grade,
        spread: grade ? s.spread : "none",
        features: grade ? [...new Set(s.features)].filter((f) => (SIGN_FEATURES[sign] as readonly string[]).includes(f)).slice(0, 3) : [],
        visibility: reply.visibility,
        confidence: grade === null ? "low" : confidenceOf(sign, reply.visibility, photo, answer.redness_judgeable),
      });
    }
  }
  const referrals: RegionReferral[] = [];
  for (const r of answer.referrals.slice(0, 6)) {
    const area = areaOf(r.region, rightOnImage);
    if (area && !referrals.some((x) => x.area === area && x.reason === r.reason)) referrals.push({ area, reason: r.reason });
  }
  return { findings, referrals };
}

/** The old three-step level for a 0-4 grade, so existing screens keep working. */
export function levelOfGrade(grade: number): Level {
  return grade <= 1 ? "few" : grade === 2 ? "some" : "more";
}

export const isDermArea = (v: unknown): v is DermArea => (DERM_AREAS as readonly unknown[]).includes(v);
