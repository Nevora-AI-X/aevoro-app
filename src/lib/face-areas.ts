// DERM IQ face areas: twelve named regions of the face, drawn from MediaPipe's face points.
//
// This is geometry only. The face points say where each area is in the photo; they say
// nothing about the skin. "Left" and "right" are the customer's own sides, so the customer's
// right cheek is on the left of an unmirrored photo.

/** The version of these outlines, stored with each assessment so old maps stay readable. */
export const AREA_GEOMETRY = "landmarks-v1";

export const DERM_AREAS = [
  "forehead",
  "glabella",
  "right_temple",
  "left_temple",
  "right_under_eye",
  "left_under_eye",
  "nose",
  "right_cheek",
  "left_cheek",
  "perioral",
  "chin",
  "jawline",
] as const;
export type DermArea = (typeof DERM_AREAS)[number];

export const DERM_AREA_LABEL: Record<DermArea, string> = {
  forehead: "Forehead",
  glabella: "Between the brows",
  right_temple: "Right temple",
  left_temple: "Left temple",
  right_under_eye: "Under the right eye",
  left_under_eye: "Under the left eye",
  nose: "Nose",
  right_cheek: "Right cheek",
  left_cheek: "Left cheek",
  perioral: "Around the mouth",
  chin: "Chin",
  jawline: "Jawline",
};

/** The regions on the customer's right and left, for side-by-side comparisons. */
export const PAIRED_AREAS = [
  ["right_temple", "left_temple"],
  ["right_under_eye", "left_under_eye"],
  ["right_cheek", "left_cheek"],
] as const satisfies readonly (readonly [DermArea, DermArea])[];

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
 * The area under one eye: half an oval in the eye's own direction, starting just below the
 * lower lid and sized from the eye's width rather than its opening, so a squint or a smile
 * does not shrink it. It reaches further towards the temple than towards the nose.
 * Returns the outline and the two ends of its top edge (outer end first).
 */
function underEyeArea(eye: Pt[], outer: Pt, inner: Pt, eyeWidth: number): { shape: Pt[]; outerEnd: Pt; innerEnd: Pt } {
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
  const at = (along: number, across: number): Pt => [c[0] + along * ux + across * vx, c[1] + along * uy + across * vy];
  const top = eyeWidth * 0.14;
  const shape: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = (i / 16) * Math.PI;
    const ca = Math.cos(t);
    shape.push(at(ca * eyeWidth * (ca > 0 ? 0.95 : 0.6), top + Math.sin(t) * eyeWidth * 0.62));
  }
  return { shape, outerEnd: shape[0], innerEnd: shape[shape.length - 1] };
}

/** The area around the mouth: the lip outline pushed outwards, kept below the nose and above the chin. */
function mouthArea(lips: Pt[], noseBase: Pt, chinTop: Pt): Pt[] {
  const c = centre(lips);
  return lips.map((p) => {
    const dx = (p[0] - c[0]) * 1.2;
    const dy = (p[1] - c[1]) * 1.9;
    const y = Math.min(Math.max(c[1] + dy, noseBase[1] + (c[1] - noseBase[1]) * 0.15), chinTop[1]);
    return [c[0] + dx, y];
  });
}

/**
 * The twelve DERM IQ regions for one face. `w` and `h` are the photo's size in pixels, so that
 * shapes are worked out with true proportions. Points outside the photo are moved to its edge.
 */
export function areasFrom(lm: readonly Landmark[], w: number, h: number): Record<DermArea, AreaOutline> {
  const P = (i: number): Pt => [lm[i].x * w, lm[i].y * h];
  const many = (ids: number[]) => ids.map(P);

  const eyeWidth = Math.hypot(P(33)[0] - P(133)[0], P(33)[1] - P(133)[1]);
  const rightUnder = underEyeArea(many(RIGHT_EYE), P(33), P(133), eyeWidth);
  const leftUnder = underEyeArea(many(LEFT_EYE), P(263), P(362), eyeWidth);
  const lowest = (pts: Pt[], side: "inner" | "outer", outerX: number) => {
    // The bottom edge of an under-eye area: its lowest point on the inner or the outer half.
    const c = centre(pts);
    const half = pts.filter((p) => (side === "outer") === (Math.sign(p[0] - c[0]) === Math.sign(outerX - c[0])));
    return half.reduce((a, b) => (b[1] > a[1] ? b : a));
  };

  const noseBase = P(2);
  const chinTip = P(152);
  const mouth = mouthArea(many(LIPS), noseBase, lerp(P(17), chinTip, 0.3));

  const rightCheekTop = lowest(rightUnder.shape, "outer", P(33)[0]);
  const leftCheekTop = lowest(leftUnder.shape, "outer", P(263)[0]);
  const rightCheek: Pt[] = [
    rightCheekTop,
    lerp(rightUnder.outerEnd, P(234), 0.55),
    ...many(RIGHT_EDGE).slice(1, 3),
    lerp(P(132), P(61), 0.5),
    lerp(P(61), P(98), 0.35),
    P(98),
    P(129),
    lowest(rightUnder.shape, "inner", P(33)[0]),
  ];
  const leftCheek: Pt[] = [
    leftCheekTop,
    lerp(leftUnder.outerEnd, P(454), 0.55),
    ...many(LEFT_EDGE).slice(1, 3),
    lerp(P(361), P(291), 0.5),
    lerp(P(291), P(327), 0.35),
    P(327),
    P(358),
    lowest(leftUnder.shape, "inner", P(263)[0]),
  ];

  // Temples: beside the forehead and the outer brow, down to the outer corner of the eye
  // (where crow's feet show), out to the edge of the face.
  const rightTemple: Pt[] = [P(54), P(21), P(162), P(127), lerp(rightUnder.outerEnd, P(234), 0.55), rightUnder.outerEnd, P(46), P(70)];
  const leftTemple: Pt[] = [P(284), P(251), P(389), P(356), lerp(leftUnder.outerEnd, P(454), 0.55), leftUnder.outerEnd, P(276), P(300)];

  const lowerLip = P(17);
  const rightChinCorner = lerp(P(61), P(149), 0.55);
  const leftChinCorner = lerp(P(291), P(378), 0.55);
  const chin: Pt[] = [rightChinCorner, ...many(CHIN_EDGE), leftChinCorner, lerp(lowerLip, chinTip, 0.3)];

  // Jawline: a band along the lower edge of the face on each side, between the cheek and the chin.
  const jaw = (edge: number[], corner: number, cheekCorner: Pt, chinCorner: Pt): Pt[] => [
    ...many(edge),
    chinCorner,
    lerp(P(edge[3]), P(corner), 0.35),
    lerp(P(edge[1]), P(corner), 0.4),
    cheekCorner,
  ];
  const rightJaw = jaw([132, 58, 172, 136, 150, 149], 61, lerp(P(132), P(61), 0.5), rightChinCorner);
  const leftJaw = jaw([361, 288, 397, 365, 379, 378], 291, lerp(P(361), P(291), 0.5), leftChinCorner);

  const nose: Pt[] = [P(168), lerp(P(168), P(133), 0.3), P(129), P(98), noseBase, P(327), P(358), lerp(P(168), P(362), 0.3)];

  const shapes: Record<DermArea, Pt[][]> = {
    forehead: [[...many(FOREHEAD_TOP), ...many(LEFT_BROW_TOP), P(9), ...many(RIGHT_BROW_TOP)]],
    glabella: [[P(107), P(9), P(336), P(285), P(168), P(55)]],
    right_temple: [rightTemple],
    left_temple: [leftTemple],
    right_under_eye: [rightUnder.shape],
    left_under_eye: [leftUnder.shape],
    nose: [nose],
    right_cheek: [rightCheek],
    left_cheek: [leftCheek],
    perioral: [mouth],
    chin: [chin],
    jawline: [rightJaw, leftJaw],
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
