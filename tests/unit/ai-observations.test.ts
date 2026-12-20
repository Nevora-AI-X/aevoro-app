import { describe, expect, it } from 'vitest'
import { monthStartInMalaysia } from '@/lib/assessments/allowance'
import { cheekZones, costOf, Observations, toMetrics, type ObservationsAnswer } from '@/lib/engines/claude'
import { readingBand, readingOf, readingValue } from '@/lib/metrics'
import { notesBlockComparison, photoCautions, photoNotesFrom } from '@/lib/photo-notes'

const tri = (x: number, y: number): [number, number][] => [[x, y], [x + 0.1, y], [x + 0.05, y + 0.1]]

function answer(overrides: Partial<ObservationsAnswer> = {}): ObservationsAnswer {
  return {
    photo: { one_real_face: true, lighting: 'even', makeup: 'none_seen', filter_or_retouching: 'none_seen', focus: 'sharp' },
    whole_face: {
      lines: 'some', pores: 'more', texture: 'some', breakouts: 'few', redness: 'few',
      spots_pigmentation: 'some', radiance: 'few', evenness: 'some', oiliness: 'more', dark_circles: 'unclear',
    },
    areas: {
      forehead: { lines: 'some', texture: 'few', breakouts: 'few', oiliness: 'more', spots_pigmentation: 'few' },
      under_eyes: { dark_circles: 'unclear', lines: 'some' },
      nose: { pores: 'more', oiliness: 'more', redness: 'few', breakouts: 'few' },
      cheek_image_left: { pores: 'some', redness: 'more', spots_pigmentation: 'few', texture: 'some', breakouts: 'few' },
      cheek_image_right: { pores: 'few', redness: 'few', spots_pigmentation: 'some', texture: 'few', breakouts: 'unclear' },
      chin: { breakouts: 'some', texture: 'few', oiliness: 'few' },
    },
    ...overrides,
  }
}

describe('Claude AI observations', () => {
  it('only accepts the fixed answer format: levels, no free text', () => {
    expect(Observations.safeParse(answer()).success).toBe(true)
    const withScore = { ...answer(), whole_face: { ...answer().whole_face, lines: 72 } }
    expect(Observations.safeParse(withScore).success).toBe(false)
    const withDiagnosis = { ...answer(), whole_face: { ...answer().whole_face, redness: 'rosacea' } }
    expect(Observations.safeParse(withDiagnosis).success).toBe(false)
  })

  it('stores levels, leaves out "unclear", and maps cheeks by where they are in the photo', () => {
    // The person's left cheek is on the right of an unmirrored photo.
    const zones = { forehead: [tri(0.4, 0.2)], nose: [tri(0.45, 0.45)], left_cheek: [tri(0.65, 0.5)], right_cheek: [tri(0.25, 0.5)] }
    const metrics = toMetrics(answer(), zones)
    const whole = metrics.filter((m) => m.zone === 'whole')
    expect(whole.map((m) => m.key)).not.toContain('dark_circles')
    expect(whole).toHaveLength(9)
    expect(metrics.every((m) => m.score === undefined && ['few', 'some', 'more'].includes(m.category!))).toBe(true)
    // No under-eye zone on the map, so no under-eye observations.
    expect(metrics.some((m) => m.zone === 'under_eyes')).toBe(false)
    expect(metrics.find((m) => m.zone === 'right_cheek' && m.key === 'redness')?.category).toBe('more')
    expect(metrics.find((m) => m.zone === 'left_cheek' && m.key === 'redness')?.category).toBe('few')
    expect(metrics.some((m) => m.zone === 'left_cheek' && m.key === 'breakouts')).toBe(false)
  })

  it('works out which cheek is on which side of the photo, and skips cheeks it cannot place', () => {
    expect(cheekZones({ left_cheek: [tri(0.2, 0.5)], right_cheek: [tri(0.7, 0.5)] })).toEqual({
      cheek_image_left: 'left_cheek',
      cheek_image_right: 'right_cheek',
    })
    expect(cheekZones({ left_cheek: [tri(0.7, 0.5)], right_cheek: [tri(0.2, 0.5)] })).toEqual({
      cheek_image_left: 'right_cheek',
      cheek_image_right: 'left_cheek',
    })
    expect(cheekZones({ left_cheek: [tri(0.7, 0.5)] })).toEqual({})
  })

  it('starts each monthly limit at midnight on the 1st, Malaysia time', () => {
    // 00:10 on 21 December in Kuala Lumpur is still 20 December in UTC.
    expect(monthStartInMalaysia(new Date('2026-12-20T16:10:00Z'))).toBe('2026-11-30T16:00:00.000Z')
    // 07:59 on 1 January in Kuala Lumpur is already January there.
    expect(monthStartInMalaysia(new Date('2026-12-31T23:59:00Z'))).toBe('2026-12-31T16:00:00.000Z')
  })

  it('prices a call at Claude Haiku 5.5 rates', () => {
    // 3,412 input tokens at $0.10 and 512 output tokens at $0.50 per million.
    expect(costOf(3412, 512)).toBeCloseTo(0.000597, 6)
    expect(costOf(0, 0)).toBe(0)
  })
})

describe('Readings and photo notes', () => {
  it('reads a stored score or level, and nothing else', () => {
    expect(readingOf({ score: '62.5', category: null })).toEqual({ score: 62.5 })
    expect(readingOf({ score: null, category: 'some' })).toEqual({ level: 'some' })
    expect(readingOf({ score: null, category: 'oily' })).toBeNull()
    expect([readingBand({ level: 'more' }), readingValue({ level: 'few' }), readingValue({ score: 62.5 })]).toEqual([
      'More visible signs',
      'Few',
      '63',
    ])
  })

  it('turns what the AI saw about the photo into plain notes, ignoring anything unknown', () => {
    const notes = photoNotesFrom({ photo: { lighting: 'harsh', makeup: 'heavy', filter_or_retouching: 'sneaky', focus: 'soft' } })
    expect(notes).toEqual({ lighting: 'harsh', makeup: 'heavy', focus: 'soft' })
    expect(photoCautions(notes)).toHaveLength(3)
    expect(notesBlockComparison(notes)).toBe(true)
    expect(photoNotesFrom({ engine: 'demo' })).toBeNull()
    expect(photoCautions(photoNotesFrom({ photo: { lighting: 'even', makeup: 'none_seen' } }))).toEqual([])
  })
})
