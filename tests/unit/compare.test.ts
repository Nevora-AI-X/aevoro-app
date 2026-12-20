import { describe, expect, it } from 'vitest'
import { changeText, compareAssessments, type ComparePhoto } from '@/lib/compare'

function photo(overrides: Partial<ComparePhoto> = {}, capture: Record<string, unknown> = {}): ComparePhoto {
  return {
    id: crypto.randomUUID(),
    provider: 'demo',
    modelVersion: 'demo-1',
    assessedAt: '2026-12-01T10:00:00Z',
    timing: null,
    metrics: [
      { key: 'texture', score: 60.4 },
      { key: 'redness', score: 72 },
    ],
    capture: {
      source: 'camera',
      measures: { yaw: 2, pitch: -3, faceWidth: 0.45, brightness: 130 },
      server: { brightness: 120 },
      ...capture,
    },
    ...overrides,
  }
}

describe('Comparing two analyses', () => {
  it('shows the change when the photos were taken in similar conditions', () => {
    const a = photo()
    const b = photo({ assessedAt: '2026-12-29T10:00:00Z', metrics: [{ key: 'texture', score: 67 }, { key: 'redness', score: 70 }] })
    const c = compareAssessments(a, b)
    expect(c.comparable).toBe(true)
    expect(c.reasons).toEqual([])
    expect(c.daysApart).toBe(28)
    expect(c.rows).toEqual([
      { key: 'texture', label: 'Texture', a: 60, b: 67, change: 7 },
      { key: 'redness', label: 'Redness', a: 72, b: 70, change: -2 },
    ])
  })

  it('marks photos read by different engine versions as not comparable, with no change shown', () => {
    const c = compareAssessments(photo(), photo({ modelVersion: 'demo-2' }))
    expect(c.comparable).toBe(false)
    expect(c.reasons.join(' ')).toMatch(/different versions/)
    expect(c.rows.every((r) => r.change === null)).toBe(true)
  })

  it('marks very different light or head position as not comparable', () => {
    expect(compareAssessments(photo(), photo({}, { server: { brightness: 160 } })).reasons.join(' ')).toMatch(/light/)
    expect(compareAssessments(photo(), photo({}, { measures: { yaw: 14, pitch: -3, faceWidth: 0.45 } })).reasons.join(' ')).toMatch(/turned/)
    expect(compareAssessments(photo(), photo({}, { measures: { yaw: 2, pitch: 15, faceWidth: 0.45 } })).reasons.join(' ')).toMatch(/tilted/)
    expect(compareAssessments(photo(), photo({}, { measures: undefined, server: undefined })).comparable).toBe(false)
  })

  it('stays comparable within the limits but adds cautions', () => {
    const c = compareAssessments(
      photo(),
      photo({ timing: 'after' }, { source: 'upload', server: { brightness: 140 }, measures: { yaw: 9, pitch: 8, faceWidth: 0.6 } }),
    )
    expect(c.comparable).toBe(true)
    expect(c.cautions.join(' ')).toMatch(/chosen from a device/)
    expect(c.cautions.join(' ')).toMatch(/straight after a treatment/)
    expect(c.cautions.join(' ')).toMatch(/closer to the camera/)
  })

  it('never compares an analysis with itself', () => {
    const a = photo()
    expect(compareAssessments(a, a).comparable).toBe(false)
  })

  it('writes changes without judging them', () => {
    expect([changeText(7), changeText(-2), changeText(0), changeText(null)]).toEqual(['+7', '−2', '0', '—'])
  })
})
