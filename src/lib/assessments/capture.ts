import { z } from "zod";
import { ZONES } from "@/lib/metrics";
import { AREA_GEOMETRY, DERM_AREAS } from "@/lib/face-areas";

const coord = z.number().min(0).max(1);
const shape = z.array(z.tuple([coord, coord])).min(3).max(40);

/** What the browser's photo checks found. Stored with the assessment so reports can show photo quality. */
export const captureSchema = z.object({
  source: z.enum(["camera", "upload"]),
  faces: z.literal(1, { message: "Exactly one face must be in the photo" }),
  checks: z.object({
    centred: z.literal(true),
    lighting: z.literal(true),
    sharp: z.literal(true),
    straight: z.literal(true),
    eyesOpen: z.literal(true),
    unobstructed: z.literal(true),
  }),
  measures: z.object({
    brightness: z.number().min(0).max(255),
    sharpness: z.number().min(0).max(1_000_000),
    yaw: z.number().min(-90).max(90),
    pitch: z.number().min(-90).max(90),
    roll: z.number().min(-180).max(180),
    faceWidth: z.number().min(0).max(1),
  }),
  zones: z.partialRecord(z.enum(ZONES), z.array(shape).min(1).max(4)).default({}),
  /** DERM IQ face areas (geometry only). Optional so photos from older pages still work. */
  areas: z
    .object({
      geometry: z.literal(AREA_GEOMETRY),
      shapes: z.record(z.enum(DERM_AREAS), z.array(z.array(z.tuple([coord, coord])).min(3).max(40)).min(1).max(2)),
    })
    .optional(),
});

export type CaptureReport = z.infer<typeof captureSchema>;

/** Plain reasons shown to the customer when a photo can't be used. */
export const CAPTURE_PROBLEMS = {
  noFace: "We can't see a face. Face the camera with your whole face inside the oval.",
  manyFaces: "More than one face is in view. Make sure only you are in the photo.",
  tooFar: "Move a little closer so your face fills the oval.",
  tooClose: "Move back a little so your whole face fits in the oval.",
  offCentre: "Move your face into the middle of the oval.",
  tooDark: "It's too dark. Face a window or a soft light.",
  tooBright: "There's too much light on your face. Move away from direct sun or strong lamps.",
  uneven: "One side of your face is in shadow. Face the light straight on.",
  blurry: "The photo is blurry. Hold still, and wipe the camera lens.",
  turned: "Look straight at the camera, with your head level.",
  eyesClosed: "Keep your eyes open and look at the camera.",
  covered: "Your face is partly covered. Move your hands away from your face.",
} as const;
export type CaptureProblem = keyof typeof CAPTURE_PROBLEMS;
