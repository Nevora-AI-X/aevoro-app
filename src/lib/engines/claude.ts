import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { z } from "zod";
import { faceCrop } from "@/lib/face-crop";
import type { MetricKey, Zone } from "@/lib/metrics";
import {
  customerRightOnImage,
  fromWire,
  RegionObservationsWire,
  levelOfGrade,
  REGION_PROMPT,
  RegionObservations,
  regionFindings,
  type RegionFinding,
} from "./regions";
import {
  EngineNoResultError,
  EngineUnavailableError,
  type EngineInput,
  type EngineMetric,
  type EngineResult,
  type EngineUsage,
  type SkinEngine,
} from "./types";

/**
 * AI observations from Claude Haiku 5.5 (Anthropic), the engine the business chose for every scan.
 *
 * The model looks at a crop of the face and answers in a fixed format: for each sign, how
 * visible it is in this photo (few, some or more visible signs), or "unclear", and for each of
 * the twelve DERM IQ face regions a grade from 0 to 4 with its spread and features from fixed
 * lists (see ./regions). There is no
 * free text, so it cannot name conditions, diagnose or suggest treatments, and every word the
 * customer reads is AEVORO's own. It never sees the customer's name, age or any other detail.
 * Its levels are observations, not measurements, so they are shown as levels, never as scores.
 */

export const CLAUDE_MODEL = "claude-haiku-5-5";

/** US dollars per million tokens for Claude Haiku 5.5, prompts up to 100K tokens (pricing page, 20 Dec 2026). */
const PRICE_PER_MTOK = { input: 0.1, output: 0.5 };
/** Size limit of the face crop sent: enough for pores and fine lines, about 2,000 image tokens. */
const MAX_WIDTH = 1120;
const MAX_HEIGHT = 1400;

export const CLAUDE_SIGNS = [
  "lines",
  "pores",
  "texture",
  "breakouts",
  "redness",
  "spots_pigmentation",
  "radiance",
  "evenness",
  "oiliness",
  "dark_circles",
] as const satisfies readonly MetricKey[];
type Sign = (typeof CLAUDE_SIGNS)[number];

const Answer = z.enum(["few", "some", "more", "unclear"]);
const signs = <K extends Sign>(keys: readonly K[]) =>
  z.object(Object.fromEntries(keys.map((k) => [k, Answer])) as Record<K, typeof Answer>);

export const Observations = RegionObservations.extend({
  photo: z.object({
    one_real_face: z.boolean(),
    lighting: z.enum(["even", "uneven", "dim", "harsh"]),
    makeup: z.enum(["none_seen", "light", "heavy", "unsure"]),
    filter_or_retouching: z.enum(["none_seen", "possible", "likely"]),
    focus: z.enum(["sharp", "soft"]),
  }),
  whole_face: signs(CLAUDE_SIGNS),
});
export type ObservationsAnswer = z.infer<typeof Observations>;

/** What the model is asked to write: the same answer, with regions and signs as lists (see RegionObservationsWire). */
export const ObservationsWire = RegionObservationsWire.extend({
  photo: Observations.shape.photo,
  whole_face: Observations.shape.whole_face,
});

/** Reads the model's answer: the list format, turned into the fixed one and checked against it. */
export function readAnswer(json: unknown): ObservationsAnswer {
  const wire = ObservationsWire.parse(json);
  return Observations.parse({ ...fromWire(wire), photo: wire.photo, whole_face: wire.whole_face });
}
export type PhotoNotes = ObservationsAnswer["photo"];

const SYSTEM = `You describe the visible appearance of facial skin in one photo for AEVORO, a skincare company. Your answer is shown to the person as "AI observations" next to a map of their face.

Rules:
- Describe only what is visible in this photo. This is not a medical assessment: there is no place in the format for diagnoses, conditions or treatments.
- For each sign, give one level for how visible it is in this photo:
  few = not visible, or barely visible
  some = clearly visible in small areas
  more = clearly visible over larger areas, or pronounced
- Answer "unclear" when you can't judge a sign: the area is hidden (hair, glasses, hands, a mask, deep shadow), blurred or outside the photo, or make-up or a filter stops you judging it.
- Keep the same standard for every photo, so two photos of the same person in similar conditions can be compared.
- Natural skin colour is never a sign. Judge the sign itself, the same way for every age, sex and skin tone.
- "Image left" and "image right" are the sides of the photo as you see it.

Signs:
- lines: fine lines and wrinkles
- pores: visible pores
- texture: uneven or rough-looking surface texture
- breakouts: blemishes such as spots, bumps or marks
- redness: visible redness
- spots_pigmentation: dark spots and patches of uneven pigment
- radiance: dull-looking skin, lack of glow
- evenness: uneven skin tone across the face
- oiliness: surface shine
- dark_circles: darkness under the eyes

Photo:
- one_real_face: true only if the photo shows exactly one real human face, photographed live: not a drawing, a screen, a printed photo, a mask or a doll.
- lighting, makeup, filter_or_retouching and focus: what you see in this photo.

${REGION_PROMPT}

Features, where the name is not plain: fanning = lines spreading out from the corner of the eye; deeper_set = lines that look deep rather than fine; closed_bumps = small skin-coloured bumps; marks_after_blemishes and marks_at_blemish_sites = flat marks where blemishes were; fine_visible_vessels = fine red lines; shadow_from_hollow = darkness that comes from a hollow, not from the skin's colour.`;

/** Said when the answer format can't be enforced by the API: the same format, as a JSON schema. */
const PLAIN_JSON = `Answer with one JSON object and nothing else: no words before or after it, no code fence. It must match this JSON schema exactly, with every key present:
${JSON.stringify(z.toJSONSchema(ObservationsWire))}`;

/** The JSON object in a reply, without anything around it. */
export function jsonPart(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}

async function ask(image: Buffer, enforceFormat: boolean, signal: AbortSignal) {
  const sent = await anthropic()
    .messages.create(
      {
        model: CLAUDE_MODEL,
        max_tokens: 8000,
        thinking: { type: "adaptive" },
        output_config: enforceFormat ? { effort: "low", format: zodOutputFormat(ObservationsWire) } : { effort: "low" },
        system: enforceFormat ? SYSTEM : `${SYSTEM}\n\n${PLAIN_JSON}`,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.toString("base64") } },
              { type: "text", text: "Describe the visible skin in this photo." },
            ],
          },
        ],
      },
      { signal },
    )
    .withResponse();
  return { reply: sent.data as Awaited<ReturnType<Anthropic["messages"]["create"]>>, requestId: sent.request_id };
}

let client: Anthropic | null = null;
function anthropic() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new EngineUnavailableError("ANTHROPIC_API_KEY is not set");
  client ??= new Anthropic({ apiKey, baseURL: process.env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2 });
  return client;
}

export function costOf(inputTokens: number, outputTokens: number) {
  return Math.round(((inputTokens * PRICE_PER_MTOK.input + outputTokens * PRICE_PER_MTOK.output) / 1_000_000) * 1e6) / 1e6;
}

/** The face part of the photo, smaller, as a new JPEG with no metadata. */
async function faceImage(input: EngineInput) {
  const c = faceCrop(Object.values(input.zones).flatMap((outline) => outline ?? []));
  const left = Math.min(input.width - 1, Math.round(c.x0 * input.width));
  const top = Math.min(input.height - 1, Math.round(c.y0 * input.height));
  const width = Math.max(1, Math.min(input.width - left, Math.round((c.x1 - c.x0) * input.width)));
  const height = Math.max(1, Math.min(input.height - top, Math.round((c.y1 - c.y0) * input.height)));
  const { data, info } = await sharp(input.image)
    .extract({ left, top, width, height })
    .resize({ width: MAX_WIDTH, height: MAX_HEIGHT, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Region grades for the facial map's older zones: under the eyes takes the more visible side. */
const ZONE_OF_AREA: Partial<Record<RegionFinding["area"], Zone>> = {
  forehead: "forehead",
  nose: "nose",
  chin: "chin",
  right_cheek: "right_cheek",
  left_cheek: "left_cheek",
  right_under_eye: "under_eyes",
  left_under_eye: "under_eyes",
};

/**
 * Turns the model's answer into stored metrics: the whole face as levels, plus each zone of the
 * facial map from the region grades. "Unclear" and zones missing from the map are left out.
 */
export function toMetrics(answer: ObservationsAnswer, zones: EngineInput["zones"], findings: RegionFinding[]): EngineMetric[] {
  const metrics: EngineMetric[] = [];
  for (const sign of CLAUDE_SIGNS) {
    const level = answer.whole_face[sign];
    if (level !== "unclear") metrics.push({ key: sign, zone: "whole", category: level, providerLabel: `claude_${sign}` });
  }
  const worst = new Map<string, { zone: Zone; key: Sign; grade: number; area: string }>();
  for (const f of findings) {
    const zone = ZONE_OF_AREA[f.area];
    if (!zone || f.grade === null || !zones[zone]?.length || !(CLAUDE_SIGNS as readonly string[]).includes(f.concern)) continue;
    const id = `${zone}:${f.concern}`;
    const before = worst.get(id);
    if (!before || f.grade > before.grade) worst.set(id, { zone, key: f.concern as Sign, grade: f.grade, area: f.area });
  }
  for (const w of worst.values()) {
    metrics.push({ key: w.key, zone: w.zone, category: levelOfGrade(w.grade), providerLabel: `claude_${w.area}_${w.key}` });
  }
  return metrics;
}

export const claudeEngine: SkinEngine = {
  id: "claude",
  name: "Claude Haiku 5.5 by Anthropic (AI observations)",
  modelVersion: CLAUDE_MODEL,
  isDemo: false,
  metered: true,
  readings: "levels",
  supportedMetrics: CLAUDE_SIGNS,
  async analyze(input: EngineInput, signal: AbortSignal): Promise<EngineResult> {
    const image = await faceImage(input);
    let reply: Awaited<ReturnType<Anthropic["messages"]["create"]>>;
    let requestId: string | null | undefined;
    try {
      try {
        ({ reply, requestId } = await ask(image.data, true, signal));
      } catch (error) {
        // If the API refuses the answer format itself (a 400 such as "compiled grammar is too
        // large"), ask once more without it. The answer is then checked against the same format
        // in code, so nothing outside it can reach a customer. A refused request is not billed.
        if (!(error instanceof Anthropic.BadRequestError)) throw error;
        console.error("Claude refused the answer format, asking again without it", error.message);
        ({ reply, requestId } = await ask(image.data, false, signal));
      }
    } catch (error) {
      if (error instanceof EngineUnavailableError) throw error;
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        console.error("The Anthropic API key was refused. Check ANTHROPIC_API_KEY in the hosting settings.");
      } else if (!(error instanceof Anthropic.APIUserAbortError)) {
        console.error("Claude request failed", error instanceof Error ? error.message : error);
      }
      throw new EngineUnavailableError("Claude did not answer");
    }

    if (!("usage" in reply)) throw new EngineUnavailableError("Claude did not answer");
    const usage: EngineUsage = {
      model: CLAUDE_MODEL,
      inputTokens: reply.usage.input_tokens,
      outputTokens: reply.usage.output_tokens,
      costUsd: costOf(reply.usage.input_tokens, reply.usage.output_tokens),
    };
    if (reply.stop_reason === "refusal") throw new EngineNoResultError("refused", usage);

    const text = reply.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
    let answer: ObservationsAnswer;
    try {
      answer = readAnswer(JSON.parse(jsonPart(text)));
    } catch {
      console.error("Claude answer could not be read", { stop: reply.stop_reason, requestId });
      throw new EngineNoResultError("failed", usage);
    }
    if (!answer.photo.one_real_face) throw new EngineNoResultError("unusable", usage);

    const { findings, referrals } = regionFindings(answer, answer.photo, customerRightOnImage(input.areas, input.zones));
    const metrics = toMetrics(answer, input.zones, findings);
    if (!metrics.some((m) => m.zone === "whole")) throw new EngineNoResultError("unusable", usage);

    const regions = (Object.entries(input.zones) as [Zone, EngineInput["zones"][Zone]][])
      .filter(([, outline]) => outline && outline.length)
      .map(([zone, outline]) => ({ zone, outline: outline! }));

    return {
      overall: null,
      metrics,
      regions,
      usage,
      raw: {
        engine: "claude",
        model: CLAUDE_MODEL,
        request_id: requestId ?? null,
        image_sent: { width: image.width, height: image.height },
        usage: { input_tokens: usage.inputTokens, output_tokens: usage.outputTokens, cost_usd: usage.costUsd },
        photo: answer.photo,
        whole_face: answer.whole_face,
        regions: answer.regions,
        redness_judgeable: answer.redness_judgeable,
        // What the database keeps per region (area_findings and referral_flags), customer's sides.
        region_findings: findings,
        referrals,
      },
    };
  },
};
