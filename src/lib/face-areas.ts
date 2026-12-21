// DERM IQ face areas: eight named areas of the face, drawn from MediaPipe's face points.
//
// This is geometry only. The face points say where each area is in the photo; they say
// nothing about the skin. "Left" and "right" are the customer's own sides, so the customer's
// right cheek is on the left of an unmirrored photo.

/** The version of these outlines, stored with each assessment so old maps stay readable. */
export const AREA_GEOMETRY = "landmarks-v1";

export const DERM_AREAS = [
  "forehead",
  "glabella",
  "periocular",
  "nose",
  "right_cheek",
  "left_cheek",
  "perioral",
  "chin",
] as const;
export type DermArea = (typeof DERM_AREAS)[number];

export const DERM_AREA_LABEL: Record<DermArea, string> = {
  forehead: "Forehead",
  glabella: "Between the brows",
  periocular: "Around the eyes",
  nose: "Nose",
  right_cheek: "Right cheek",
  left_cheek: "Left cheek",
  perioral: "Around the mouth",
  chin: "Chin",
};

/** A face point as MediaPipe gives it: fractions of the photo's width and height. */
export type Landmark = { x: number; y: number };
type Pt = [number, number];
/** One area can be several shapes (both eye areas); points are fractions of the photo (0 to 1). */
export type AreaOutline = Pt[][];

// Face point numbers from MediaPipe's face mesh (468 points; the iris points are not used).
const FOREHEAD_TOP = [54, 103, 67, 109, 10, 338, 297, 332, 284];
const LEFT_BROW_TOP = [300, 293, 334, 296, 336];
const RIGHT_BROW_TOP = [107, 66, 105, 63, 70];
const RIGHT_EYE = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const LEFT_EYE = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];
const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
/** The face outline on each side, from eye level down to the jaw. */
const RIGHT_EDGE = [234, 93, 132, 58];
const LEFT_EDGE = [454, 323, 361, 288];
const CHIN_EDGE = [149, 176, 148, 152, 377, 400, 378];

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const centre = (pts: Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

/**
 * The area around one eye: an oval in the eye's own direction, sized from the eye's width
 * rather than its opening, so a squint or a smile does not shrink it. It reaches further
 * towards the temple (crow's feet) and below the eye than towards the nose and the brow.
 */
function eyeArea(eye: Pt[], outer: Pt, inner: Pt, eyeWidth: number): Pt[] {
  const c = centre(eye);
  const len = Math.hypot(outer[0] - inner[0], outer[1] - inner[1]) || 1;
  const ux = (outer[0] - inner[0]) / len;
  const uy = (outer[1] - inner[1]) / len;
  // Across the eye, pointing down the face.
  let vx = -uy;
  let vy = ux;
  if (vy < 0) {
    vx = -vx;
    vy = -vy;
  }
  const out: Pt[] = [];
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * 2 * Math.PI;
    const ca = Math.cos(t);
    const sa = Math.sin(t);
    const along = ca * eyeWidth * (ca > 0 ? 1.1 : 0.62);
    const across = sa * eyeWidth * (sa > 0 ? 0.75 : 0.32);
    out.push([c[0] + along * ux + across * vx, c[1] + along * uy + across * vy]);
  }
  return out;
}

/** The area around the mouth: the lip outline pushed outwards, kept below the nose. */
function mouthArea(lips: Pt[], noseBase: Pt, chinTip: Pt): Pt[] {
  const c = centre(lips);
  return lips.map((p) => {
    const dx = (p[0] - c[0]) * 1.4;
    const dy = (p[1] - c[1]) * 1.9;
    const y = Math.min(Math.max(c[1] + dy, noseBase[1] + (c[1] - noseBase[1]) * 0.15), lerp(c, chinTip, 0.55)[1]);
    return [c[0] + dx, y];
  });
}

/**
 * The eight DERM IQ areas for one face. `w` and `h` are the photo's size in pixels, so that
 * shapes are worked out with true proportions. Points outside the photo are moved to its edge.
 */
export function areasFrom(lm: readonly Landmark[], w: number, h: number): Record<DermArea, AreaOutline> {
  const P = (i: number): Pt => [lm[i].x * w, lm[i].y * h];
  const many = (ids: number[]) => ids.map(P);

  const rightEye = many(RIGHT_EYE);
  const leftEye = many(LEFT_EYE);
  const eyeWidth = Math.hypot(P(33)[0] - P(133)[0], P(33)[1] - P(133)[1]);
  const rightEyeArea = eyeArea(rightEye, P(33), P(133), eyeWidth);
  const leftEyeArea = eyeArea(leftEye, P(263), P(362), eyeWidth);
  const lowest = (pts: Pt[], side: "inner" | "outer", outerX: number) => {
    // The bottom edge of an eye area: its lowest point on the inner or the outer half.
    const c = centre(pts);
    const half = pts.filter((p) => (side === "outer") === (Math.sign(p[0] - c[0]) === Math.sign(outerX - c[0])));
    return half.reduce((a, b) => (b[1] > a[1] ? b : a));
  };

  const noseBase = P(2);
  const chinTip = P(152);
  const mouth = mouthArea(many(LIPS), noseBase, chinTip);

  const rightCheek: Pt[] = [
    lowest(rightEyeArea, "outer", P(33)[0]),
    ...many(RIGHT_EDGE).slice(0, 3),
    lerp(P(132), P(61), 0.5),
    lerp(P(61), P(98), 0.35),
    P(98),
    P(129),
    lowest(rightEyeArea, "inner", P(33)[0]),
  ];
  const leftCheek: Pt[] = [
    lowest(leftEyeArea, "outer", P(263)[0]),
    ...many(LEFT_EDGE).slice(0, 3),
    lerp(P(361), P(291), 0.5),
    lerp(P(291), P(327), 0.35),
    P(327),
    P(358),
    lowest(leftEyeArea, "inner", P(263)[0]),
  ];

  const lowerLip = P(17);
  const chin: Pt[] = [
    lerp(P(61), P(149), 0.55),
    ...many(CHIN_EDGE),
    lerp(P(291), P(378), 0.55),
    lerp(lowerLip, chinTip, 0.3),
  ];

  const nose: Pt[] = [P(168), lerp(P(168), P(133), 0.3), P(129), P(98), noseBase, P(327), P(358), lerp(P(168), P(362), 0.3)];

  const shapes: Record<DermArea, Pt[][]> = {
    forehead: [[...many(FOREHEAD_TOP), ...many(LEFT_BROW_TOP), P(9), ...many(RIGHT_BROW_TOP)]],
    glabella: [[P(107), P(9), P(336), P(285), P(168), P(55)]],
    periocular: [rightEyeArea, leftEyeArea],
    nose: [nose],
    right_cheek: [rightCheek],
    left_cheek: [leftCheek],
    perioral: [mouth],
    chin: [chin],
  };

  const norm = (p: Pt): Pt => [
    Math.round(Math.min(1, Math.max(0, p[0] / w)) * 10000) / 10000,
    Math.round(Math.min(1, Math.max(0, p[1] / h)) * 10000) / 10000,
  ];
  return Object.fromEntries(
    Object.entries(shapes).map(([area, list]) => [area, list.map((shape) => shape.map(norm))]),
  ) as Record<DermArea, AreaOutline>;
}

/** Area of a simple polygon, in the same units as its points (shoelace formula). */
export function polygonArea(shape: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < shape.length; i++) {
    const [x1, y1] = shape[i];
    const [x2, y2] = shape[(i + 1) % shape.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** True when a point is inside a polygon (ray casting). */
export function contains(shape: readonly Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [xi, yi] = shape[i];
    const [xj, yj] = shape[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
