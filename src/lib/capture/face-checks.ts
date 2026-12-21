// Photo checks that run in the customer's browser with MediaPipe Face Landmarker.
// They only judge whether a photo is usable (one face, centred, straight, sharp, well lit,
// nothing in front of it). They do not analyse skin.
import type { FaceLandmarker, FaceLandmarkerResult, HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { CaptureProblem, CaptureReport } from "@/lib/assessments/capture";
import type { Zone } from "@/lib/metrics";
import { AREA_GEOMETRY, areasFrom } from "@/lib/face-areas";

let loading: Promise<FaceLandmarker> | null = null;

/** Loads the face model from AEVORO's own site (no third-party CDN). Cached after the first call. */
export function loadFaceLandmarker() {
  loading ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
    const options = (delegate: "GPU" | "CPU") => ({
      baseOptions: { modelAssetPath: "/models/face_landmarker.task", delegate },
      runningMode: "VIDEO" as const,
      numFaces: 2,
      outputFaceBlendshapes: true,
    });
    try {
      return await FaceLandmarker.createFromOptions(fileset, options("GPU"));
    } catch {
      return await FaceLandmarker.createFromOptions(fileset, options("CPU"));
    }
  })();
  loading.catch(() => (loading = null));
  return loading;
}

let loadingHands: Promise<HandLandmarker> | null = null;

/** Loads MediaPipe's hand model, used only to spot hands in front of the face. Cached after the first call. */
export function loadHandLandmarker() {
  loadingHands ??= (async () => {
    const { HandLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
    const options = (delegate: "GPU" | "CPU") => ({
      baseOptions: { modelAssetPath: "/models/hand_landmarker.task", delegate },
      runningMode: "VIDEO" as const,
      numHands: 2,
    });
    try {
      return await HandLandmarker.createFromOptions(fileset, options("GPU"));
    } catch {
      return await HandLandmarker.createFromOptions(fileset, options("CPU"));
    }
  })();
  loadingHands.catch(() => (loadingHands = null));
  return loadingHands;
}

/** A box on the photo, as fractions of its width and height. */
export type Box = { minX: number; maxX: number; minY: number; maxY: number };

/** True when a hand overlaps the face (with a small margin around it), so it is in front of or touching the face. */
export function handCoversFace(face: Box, hand: Box, margin = 0.05): boolean {
  const w = face.maxX - face.minX;
  const h = face.maxY - face.minY;
  return (
    hand.minX < face.maxX + w * margin &&
    hand.maxX > face.minX - w * margin &&
    hand.minY < face.maxY + h * margin &&
    hand.maxY > face.minY - h * margin
  );
}

/** True when a hand is in the middle of the picture, where the face should be. */
export function handInMiddle(hand: Box): boolean {
  return hand.minX < 0.8 && hand.maxX > 0.2 && hand.minY < 0.9 && hand.maxY > 0.1;
}

// MediaPipe needs a later time stamp on every call to the same model.
const clocks = new WeakMap<object, number>();
function stamp(model: object) {
  const t = Math.max(performance.now(), (clocks.get(model) ?? 0) + 1);
  clocks.set(model, t);
  return t;
}

function findHands(hands: HandLandmarker, source: Source): Box[] {
  return hands.detectForVideo(source, stamp(hands)).landmarks.map((pts) => {
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  });
}

type Source = HTMLVideoElement | HTMLCanvasElement;
type Mode = "live" | "still" | "upload";

export type CheckOutcome = {
  problems: CaptureProblem[];
  report?: Omit<CaptureReport, "source">;
  centre?: [number, number];
};

const P = (lm: NormalizedLandmark[], i: number, w: number, h: number): [number, number] => [lm[i].x * w, lm[i].y * h];
const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function ellipse(c: [number, number], rx: number, ry: number, w: number, h: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    const x = Math.min(1, Math.max(0, (c[0] + rx * Math.cos(t)) / w));
    const y = Math.min(1, Math.max(0, (c[1] + ry * Math.sin(t)) / h));
    pts.push([Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
  }
  return pts;
}

/** Face zones as shapes on the photo, from the face landmarks. "Left" and "right" are the customer's own. */
function zonesFrom(lm: NormalizedLandmark[], w: number, h: number): Partial<Record<Zone, [number, number][][]>> {
  const faceW = dist(P(lm, 234, w, h), P(lm, 454, w, h));
  const rightEye = mid(P(lm, 33, w, h), P(lm, 133, w, h));
  const leftEye = mid(P(lm, 362, w, h), P(lm, 263, w, h));
  const below = (p: [number, number]): [number, number] => [p[0], p[1] + faceW * 0.075];
  const top = P(lm, 10, w, h);
  const brows = P(lm, 9, w, h);
  return {
    forehead: [ellipse(mid(top, brows), faceW * 0.27, Math.max(faceW * 0.07, dist(top, brows) * 0.42), w, h)],
    nose: [ellipse(mid(P(lm, 6, w, h), P(lm, 1, w, h)), faceW * 0.085, dist(P(lm, 6, w, h), P(lm, 1, w, h)) * 0.62, w, h)],
    right_cheek: [ellipse(P(lm, 50, w, h), faceW * 0.12, faceW * 0.1, w, h)],
    left_cheek: [ellipse(P(lm, 280, w, h), faceW * 0.12, faceW * 0.1, w, h)],
    chin: [ellipse(mid(P(lm, 17, w, h), P(lm, 152, w, h)), faceW * 0.13, faceW * 0.06, w, h)],
    under_eyes: [ellipse(below(rightEye), faceW * 0.09, faceW * 0.032, w, h), ellipse(below(leftEye), faceW * 0.09, faceW * 0.032, w, h)],
  };
}

const work = typeof document !== "undefined" ? document.createElement("canvas") : null;

/** Brightness, side-to-side balance and sharpness of the face area. */
function measureFace(source: Source, box: { x: number; y: number; w: number; h: number }, withSharpness: boolean) {
  const ctx = work!.getContext("2d", { willReadFrequently: true })!;
  const size = 192;
  work!.width = size;
  work!.height = size;
  ctx.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const grey = new Float32Array(size * size);
  let sum = 0;
  let left = 0;
  let right = 0;
  let clipped = 0;
  for (let i = 0; i < size * size; i++) {
    const v = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    grey[i] = v;
    sum += v;
    if (v > 248) clipped++;
    if (i % size < size / 2) left += v;
    else right += v;
  }
  const n = size * size;
  const brightness = sum / n;
  const balance = Math.abs(left - right) / (n / 2) / Math.max(brightness, 1);
  let sharpness = 0;
  if (withSharpness) {
    let s = 0;
    let s2 = 0;
    let count = 0;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const i = y * size + x;
        const lap = grey[i - size] + grey[i + size] + grey[i - 1] + grey[i + 1] - 4 * grey[i];
        s += lap;
        s2 += lap * lap;
        count++;
      }
    }
    sharpness = s2 / count - (s / count) ** 2;
  }
  return { brightness, balance, clipped: clipped / n, sharpness };
}

function blink(result: FaceLandmarkerResult) {
  const cats = result.faceBlendshapes?.[0]?.categories ?? [];
  const score = (name: string) => cats.find((c) => c.categoryName === name)?.score ?? 0;
  return Math.max(score("eyeBlinkLeft"), score("eyeBlinkRight"));
}

/**
 * Runs the photo checks on one frame. Live mode skips the sharpness check, which needs a still photo.
 * With the hand model, a photo with a hand in front of the face is refused.
 */
export function checkFrame(
  landmarker: FaceLandmarker,
  source: Source,
  mode: Mode,
  hands?: HandLandmarker | null,
): CheckOutcome {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!w || !h) return { problems: ["noFace"] };
  const result = landmarker.detectForVideo(source, stamp(landmarker));
  const handBoxes = hands ? findHands(hands, source) : [];
  const faces = result.faceLandmarks.length;
  // A hand over most of the face can hide it from the face model, so say what is in the way.
  if (faces === 0) return { problems: [handBoxes.some(handInMiddle) ? "covered" : "noFace"] };
  if (faces > 1) return { problems: ["manyFaces"] };
  const lm = result.faceLandmarks[0];

  const xs = lm.map((p) => p.x);
  const ys = lm.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const faceWidth = maxX - minX;
  const centre: [number, number] = [(minX + maxX) / 2, (minY + maxY) / 2];

  const problems: CaptureProblem[] = [];
  if (handBoxes.some((b) => handCoversFace({ minX, maxX, minY, maxY }, b))) problems.push("covered");
  const upload = mode === "upload";
  if (minX < 0.01 || maxX > 0.99 || minY < 0.01 || maxY > 0.99) problems.push("tooClose");
  else if (faceWidth > (upload ? 0.9 : 0.78)) problems.push("tooClose");
  else if (faceWidth < (upload ? 0.22 : 0.3)) problems.push("tooFar");
  else if (!upload && (Math.abs(centre[0] - 0.5) > 0.12 || Math.abs(centre[1] - 0.5) > 0.14)) problems.push("offCentre");

  // Head angle from the face's own geometry: nose position between the cheeks and between eyes and chin.
  const eyeR = P(lm, 33, w, h);
  const eyeL = P(lm, 263, w, h);
  const roll = (Math.atan2(eyeL[1] - eyeR[1], eyeL[0] - eyeR[0]) * 180) / Math.PI;
  const sideR = P(lm, 234, w, h);
  const sideL = P(lm, 454, w, h);
  const nose = P(lm, 1, w, h);
  const yawRatio = (nose[0] - sideR[0]) / (sideL[0] - sideR[0] || 1);
  const eyeMid = mid(eyeR, eyeL);
  const chin = P(lm, 152, w, h);
  const pitchRatio = (nose[1] - eyeMid[1]) / (chin[1] - eyeMid[1] || 1);
  const yaw = (yawRatio - 0.5) * 120;
  const pitch = (pitchRatio - 0.42) * 150;
  if (Math.abs(roll) > 10 || Math.abs(yawRatio - 0.5) > 0.1 || pitchRatio < 0.26 || pitchRatio > 0.6) problems.push("turned");
  if (blink(result) > 0.55) problems.push("eyesClosed");

  const box = {
    x: Math.max(0, (minX + faceWidth * 0.15) * w),
    y: Math.max(0, (minY + (maxY - minY) * 0.15) * h),
    w: faceWidth * 0.7 * w,
    h: (maxY - minY) * 0.7 * h,
  };
  const m = measureFace(source, box, mode !== "live");
  if (m.brightness < 70) problems.push("tooDark");
  else if (m.brightness > 215 || m.clipped > 0.2) problems.push("tooBright");
  else if (m.balance > 0.35) problems.push("uneven");
  if (mode !== "live" && m.sharpness < 25) problems.push("blurry");

  const round = (v: number) => Math.round(v * 10) / 10;
  return {
    problems,
    centre,
    report: {
      faces: 1,
      checks: { centred: true, lighting: true, sharp: true, straight: true, eyesOpen: true, unobstructed: true },
      measures: {
        brightness: round(m.brightness),
        sharpness: round(m.sharpness),
        yaw: round(yaw),
        pitch: round(pitch),
        roll: round(roll),
        faceWidth: Math.round(faceWidth * 1000) / 1000,
      },
      zones: zonesFrom(lm, w, h),
      areas: { geometry: AREA_GEOMETRY, shapes: areasFrom(lm, w, h) },
    },
  };
}
