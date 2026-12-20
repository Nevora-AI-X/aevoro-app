import { describe, expect, it } from "vitest";
import { handCoversFace, handInMiddle, type Box } from "@/lib/capture/face-checks";

const face: Box = { minX: 0.3, maxX: 0.7, minY: 0.2, maxY: 0.8 };

describe("hands in front of the face", () => {
  it("flags a hand over the cheek", () => {
    expect(handCoversFace(face, { minX: 0.5, maxX: 0.75, minY: 0.45, maxY: 0.7 })).toBe(true);
  });

  it("flags a hand touching the edge of the face", () => {
    expect(handCoversFace(face, { minX: 0.71, maxX: 0.9, minY: 0.3, maxY: 0.6 })).toBe(true);
  });

  it("ignores a hand well away from the face", () => {
    expect(handCoversFace(face, { minX: 0.8, maxX: 0.98, minY: 0.3, maxY: 0.6 })).toBe(false);
    expect(handCoversFace(face, { minX: 0.3, maxX: 0.6, minY: 0.86, maxY: 1 })).toBe(false);
  });

  it("treats a hand in the middle of the picture as covering a hidden face", () => {
    expect(handInMiddle({ minX: 0.35, maxX: 0.65, minY: 0.3, maxY: 0.7 })).toBe(true);
    expect(handInMiddle({ minX: 0.85, maxX: 0.99, minY: 0.3, maxY: 0.7 })).toBe(false);
  });
});
