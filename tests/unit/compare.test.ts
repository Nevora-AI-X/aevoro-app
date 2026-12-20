import { describe, expect, it } from 'vitest'
import { changeBetween, changeText, compareAssessments, type ComparePhoto } from '@/lib/compare'

function photo(overrides: Partial<ComparePhoto> = {}, capture: Record<string, unknown> = {}): ComparePhoto {
  return {
    id: crypto.randomUUID(),
    provider: 'demo',
    modelVersion: 'demo-1',
    assessedAt: '2026-12-01T10:00:00Z',
    timing: null,
    metrics: [
      { key: 'texture', reading: { score: 60.4 } },
      { key: 'redness', reading: { score: 72 } },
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
    const b = photo({ assessedAt: '2026-12-29T10:00:00Z', metrics: [{ key: 'texture', reading: { score: 67 } }, { key: 'redness', reading: { score: 70 } }] })
    const c = compareAssessments(a, b)
    expect(c.comparable).toBe(true)
    expect(c.reasons).toEqual([])
    expect(c.daysApart).toBe(28)
    expect(c.rows).toEqual([
      { key: 'texture', label: 'Texture', a: '60', b: '67', change: '+7' },
      { key: 'redness', label: 'Redness', a: '72', b: '70', change: '−2' },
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

  it('compares AI observation levels as moves between levels', () => {
    const levels = (texture: 'few' | 'some' | 'more', redness: 'few' | 'some' | 'more') =>
      ({ provider: 'claude', modelVersion: 'claude-haiku-5-5', metrics: [
        { key: 'texture', reading: { level: texture } },
        { key: 'redness', reading: { level: redness } },
      ] }) satisfies Partial<ComparePhoto>
    const c = compareAssessments(photo(levels('some', 'some')), photo({ ...levels('few', 'more'), assessedAt: '2026-12-15T10:00:00Z' }))
    expect(c.comparable).toBe(true)
    expect(c.rows).toEqual([
      { key: 'texture', label: 'Texture', a: 'Some', b: 'Few', change: 'Fewer signs' },
      { key: 'redness', label: 'Redness', a: 'Some', b: 'More', change: 'More signs' },
    ])
    expect(changeBetween({ level: 'some' }, { level: 'some' })).toBe('Same')
    expect(changeBetween({ score: 60 }, { level: 'some' })).toBeNull()
  })

  it('never compares a photo the AI saw as heavily made up or filtered', () => {
    const a = photo({ notes: { makeup: 'heavy' } })
    const c = compareAssessments(a, photo())
    expect(c.comparable).toBe(false)
    expect(c.reasons.join(' ')).toMatch(/make-up or a filter/)
    expect(compareAssessments(photo(), photo({ notes: { filter_or_retouching: 'likely' } })).comparable).toBe(false)
    expect(compareAssessments(photo({ notes: { makeup: 'light', lighting: 'even' } }), photo()).comparable).toBe(true)
  })
})
