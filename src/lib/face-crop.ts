export type Pt = [number, number];
export type Crop = { x0: number; y0: number; x1: number; y1: number };

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The part of a photo around the measured face zones (fractions of width and height). */
export function faceCrop(shapes: Pt[][]): Crop {
  const pts = shapes.flat();
  if (!pts.length) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = maxX - minX;
  const h = maxY - minY;
  return { x0: clamp(minX - w * 0.4), x1: clamp(maxX + w * 0.4), y0: clamp(minY - h * 0.45), y1: clamp(maxY + h * 0.3) };
}
