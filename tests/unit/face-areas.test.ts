import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { captureSchema } from '@/lib/assessments/capture'
import { AREA_GEOMETRY, contains, DERM_AREAS, areasFrom, polygonArea } from '@/lib/face-areas'

// MediaPipe's canonical face model (a generic mesh, not a real person), mapped to a 0-1 photo.
const canon = JSON.parse(readFileSync(new URL('./fixtures/canonical-face.json', import.meta.url), 'utf8')) as {
  x: number
  y: number
}[]
const areas = areasFrom(canon, 800, 800)
type Pt = [number, number]
const centre = (s: Pt[]): Pt => [s.reduce((a, p) => a + p[0], 0) / s.length, s.reduce((a, p) => a + p[1], 0) / s.length]

describe('DERM IQ face areas', () => {
  it('draws all twelve regions, each with a real size, inside the photo', () => {
    expect(Object.keys(areas).sort()).toEqual([...DERM_AREAS].sort())
    for (const area of DERM_AREAS) {
      for (const shape of areas[area]) {
        expect(polygonArea(shape)).toBeGreaterThan(0.001)
        for (const [x, y] of shape) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(1)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(y).toBeLessThanOrEqual(1)
        }
      }
    }
    expect(areas.jawline).toHaveLength(2)
  })

  it('puts areas in the right order down the face', () => {
    const y = (a: (typeof DERM_AREAS)[number]) => centre(areas[a][0])[1]
    expect(y('forehead')).toBeLessThan(y('glabella'))
    expect(y('glabella')).toBeLessThan(y('nose'))
    expect(y('nose')).toBeLessThan(y('perioral'))
    expect(y('perioral')).toBeLessThan(y('chin'))
    expect(y('right_temple')).toBeLessThan(y('right_under_eye'))
    expect(y('right_under_eye')).toBeLessThan(y('right_cheek'))
    expect(y('perioral')).toBeLessThan(centre(areas.jawline[0])[1])
  })

  it("keeps each side's regions on that side", () => {
    for (const side of ['temple', 'under_eye', 'cheek'] as const) {
      expect(centre(areas[`right_${side}`][0])[0], side).toBeLessThan(0.5)
      expect(centre(areas[`left_${side}`][0])[0], side).toBeGreaterThan(0.5)
    }
    expect(centre(areas.jawline[0])[0]).toBeLessThan(0.5)
    expect(centre(areas.jawline[1])[0]).toBeGreaterThan(0.5)
  })

  it("puts the customer's right cheek on the left of an unmirrored photo", () => {
    expect(centre(areas.right_cheek[0])[0]).toBeLessThan(0.5)
    expect(centre(areas.left_cheek[0])[0]).toBeGreaterThan(0.5)
  })

  it('keeps each area centre out of the other areas', () => {
    for (const a of DERM_AREAS) {
      for (const shape of areas[a]) {
        const c = centre(shape)
        for (const b of DERM_AREAS) {
          if (b === a) continue
          for (const other of areas[b]) expect(contains(other, c), `${a} centre inside ${b}`).toBe(false)
        }
      }
    }
  })

  it('keeps under-eye areas the same size when the eyes squint', () => {
    const squint = canon.map((p, i) => ([159, 145, 386, 374].includes(i) ? { ...p, y: (p.y + canon[i === 159 || i === 145 ? 33 : 263].y) / 2 } : p))
    const a = polygonArea(areas.right_under_eye[0])
    const b = polygonArea(areasFrom(squint, 800, 800).right_under_eye[0])
    expect(Math.abs(a - b) / a).toBeLessThan(0.1)
  })

  it('is accepted by the capture record, and older captures without areas still are', () => {
    const base = {
      source: 'camera',
      faces: 1,
      checks: { centred: true, lighting: true, sharp: true, straight: true, eyesOpen: true, unobstructed: true },
      measures: { brightness: 128, sharpness: 300, yaw: 0, pitch: 0, roll: 0, faceWidth: 0.45 },
    }
    expect(captureSchema.safeParse(base).success).toBe(true)
    expect(captureSchema.safeParse({ ...base, areas: { geometry: AREA_GEOMETRY, shapes: areas } }).success).toBe(true)
    const missing: Partial<typeof areas> = { ...areas }
    delete missing.chin
    expect(captureSchema.safeParse({ ...base, areas: { geometry: AREA_GEOMETRY, shapes: missing } }).success).toBe(false)
    expect(captureSchema.safeParse({ ...base, areas: { geometry: 'other', shapes: areas } }).success).toBe(false)
  })
})
