import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { z } from "zod";
import { faceCrop } from "@/lib/face-crop";
import type { MetricKey, Zone } from "@/lib/metrics";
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
 * visible it is in this photo (few, some or more visible signs), or "unclear". There is no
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

/** Which signs are asked for in each area of the facial map. Cheeks are named by the side of the photo. */
const AREAS = {
  forehead: ["lines", "texture", "breakouts", "oiliness", "spots_pigmentation"],
  under_eyes: ["dark_circles", "lines"],
  nose: ["pores", "oiliness", "redness", "breakouts"],
  cheek_image_left: ["pores", "redness", "spots_pigmentation", "texture", "breakouts"],
  cheek_image_right: ["pores", "redness", "spots_pigmentation", "texture", "breakouts"],
  chin: ["breakouts", "texture", "oiliness"],
} as const satisfies Record<string, readonly Sign[]>;
type Area = keyof typeof AREAS;

const Answer = z.enum(["few", "some", "more", "unclear"]);
const signs = <K extends Sign>(keys: readonly K[]) =>
  z.object(Object.fromEntries(keys.map((k) => [k, Answer])) as Record<K, typeof Answer>);

export const Observations = z.object({
  photo: z.object({
    one_real_face: z.boolean(),
    lighting: z.enum(["even", "uneven", "dim", "harsh"]),
    makeup: z.enum(["none_seen", "light", "heavy", "unsure"]),
    filter_or_retouching: z.enum(["none_seen", "possible", "likely"]),
    focus: z.enum(["sharp", "soft"]),
  }),
  whole_face: signs(CLAUDE_SIGNS),
  areas: z.object({
    forehead: signs(AREAS.forehead),
    under_eyes: signs(AREAS.under_eyes),
    nose: signs(AREAS.nose),
    cheek_image_left: signs(AREAS.cheek_image_left),
    cheek_image_right: signs(AREAS.cheek_image_right),
    chin: signs(AREAS.chin),
  }),
});
export type ObservationsAnswer = z.infer<typeof Observations>;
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
- lighting, makeup, filter_or_retouching and focus: what you see in this photo.`;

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

/** Which of the facial map's cheek zones is on each side of the photo, from where the zones are. */
export function cheekZones(zones: EngineInput["zones"]): Partial<Record<Area, Zone>> {
  const middle = (zone: Zone) => {
    const xs = (zones[zone] ?? []).flat().map((p) => p[0]);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined;
  };
  const [l, r] = [middle("left_cheek"), middle("right_cheek")];
  if (l === undefined || r === undefined || l === r) return {};
  return l < r
    ? { cheek_image_left: "left_cheek", cheek_image_right: "right_cheek" }
    : { cheek_image_left: "right_cheek", cheek_image_right: "left_cheek" };
}

/** Turns the model's answer into stored metrics: "unclear" and areas missing from the map are left out. */
export function toMetrics(answer: ObservationsAnswer, zones: EngineInput["zones"]): EngineMetric[] {
  const metrics: EngineMetric[] = [];
  for (const sign of CLAUDE_SIGNS) {
    const level = answer.whole_face[sign];
    if (level !== "unclear") metrics.push({ key: sign, zone: "whole", category: level, providerLabel: `claude_${sign}` });
  }
  const zoneOf: Partial<Record<Area, Zone>> = {
    forehead: "forehead",
    under_eyes: "under_eyes",
    nose: "nose",
    chin: "chin",
    ...cheekZones(zones),
  };
  for (const area of Object.keys(AREAS) as Area[]) {
    const zone = zoneOf[area];
    if (!zone || !zones[zone]?.length) continue;
    for (const [sign, level] of Object.entries(answer.areas[area]) as [Sign, z.infer<typeof Answer>][]) {
      if (level !== "unclear") metrics.push({ key: sign, zone, category: level, providerLabel: `claude_${area}_${sign}` });
    }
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
      const sent = await anthropic()
        .messages.create(
          {
            model: CLAUDE_MODEL,
            max_tokens: 4000,
            thinking: { type: "adaptive" },
            output_config: { effort: "low", format: zodOutputFormat(Observations) },
            system: SYSTEM,
            messages: [
              {
                role: "user",
                content: [
                  { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.data.toString("base64") } },
                  { type: "text", text: "Describe the visible skin in this photo." },
                ],
              },
            ],
          },
          { signal },
        )
        .withResponse();
      reply = sent.data as typeof reply;
      requestId = sent.request_id;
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
      answer = Observations.parse(JSON.parse(text));
    } catch {
      console.error("Claude answer could not be read", { stop: reply.stop_reason, requestId });
      throw new EngineNoResultError("failed", usage);
    }
    if (!answer.photo.one_real_face) throw new EngineNoResultError("unusable", usage);

    const metrics = toMetrics(answer, input.zones);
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
        areas: answer.areas,
      },
    };
  },
};
