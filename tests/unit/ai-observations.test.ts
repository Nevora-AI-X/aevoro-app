import { describe, expect, it } from 'vitest'
import { monthStartInMalaysia } from '@/lib/assessments/allowance'
import { z } from 'zod'
import { costOf, jsonPart, Observations, ObservationsWire, readAnswer, toMetrics, type ObservationsAnswer } from '@/lib/engines/claude'
import { confidenceOf, customerRightOnImage, regionFindings } from '@/lib/engines/regions'
import { regionAnswer } from './fixtures/region-answer'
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
    ...regionAnswer({
      forehead: { signs: { lines: { grade: '2', features: ['horizontal'] }, oiliness: { grade: '3' } } },
      under_eye_image_left: { signs: { dark_circles: { grade: 'unclear' }, lines: { grade: '2' } } },
      under_eye_image_right: { signs: { dark_circles: { grade: 'unclear' }, lines: { grade: '1' } } },
      nose: { signs: { pores: { grade: '4', spread: 'widespread' }, oiliness: { grade: '3' } } },
      cheek_image_left: { signs: { pores: { grade: '2' }, redness: { grade: '3', features: ['diffuse'] } } },
      cheek_image_right: { signs: { spots_pigmentation: { grade: '2' }, breakouts: { grade: 'unclear' } } },
      chin: { signs: { breakouts: { grade: '2' } } },
    }),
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

  it('only accepts grades 0 to 4 or unclear in regions, and fixed features', () => {
    const bad = answer()
    ;(bad.regions.nose.signs.pores as { grade: string }).grade = '5'
    expect(Observations.safeParse(bad).success).toBe(false)
    // Features outside the fixed lists are dropped before anything is stored or shown.
    const note = answer()
    ;(note.regions.nose.signs.pores as { features: string[] }).features = ['looks like rosacea', 'with_blackheads']
    const { findings } = regionFindings(note, note.photo, 'left')
    expect(findings.find((f) => f.area === 'nose' && f.concern === 'pores')!.features).toEqual(['with_blackheads'])
  })

  it('asks for a compact list format, and reads it into the fixed one', () => {
    // The live API refused the old one-object-per-region format as too large (22 Dec 2026).
    expect(JSON.stringify(z.toJSONSchema(ObservationsWire)).length).toBeLessThan(6000)
    const a = answer()
    const wire = {
      photo: a.photo,
      whole_face: a.whole_face,
      redness_judgeable: 'yes',
      referrals: [],
      regions: [
        { region: 'nose', visibility: 'full', signs: [{ sign: 'pores', grade: '4', spread: 'widespread', features: [] }, { sign: 'lines', grade: '3', spread: 'single', features: [] }] },
        { region: 'forehead', visibility: 'partial', signs: [{ sign: 'lines', grade: '2', spread: 'scattered', features: ['horizontal'] }] },
      ],
    }
    const read = readAnswer(wire)
    expect(read.regions.nose.signs.pores).toEqual({ grade: '4', spread: 'widespread', features: [] })
    // A sign that doesn't belong to the region is dropped; anything left out counts as unclear, never as clear.
    expect('lines' in read.regions.nose.signs).toBe(false)
    expect(read.regions.nose.signs.oiliness.grade).toBe('unclear')
    expect(read.regions.chin.signs.breakouts.grade).toBe('unclear')
    expect(read.regions.forehead.visibility).toBe('partial')
    expect(() => readAnswer({ ...wire, regions: [{ region: 'nose', visibility: 'full', signs: [{ sign: 'pores', grade: '5', spread: 'none', features: [] }] }] })).toThrow()
    expect(jsonPart('Here it is:\n{"a":1}\nDone')).toBe('{"a":1}')
  })

  it("names regions by the customer's own side, from where the cheeks are in the photo", () => {
    // Unmirrored photo: the person's right cheek is on the left of the photo.
    const areas = { right_cheek: [tri(0.25, 0.5)], left_cheek: [tri(0.65, 0.5)] }
    expect(customerRightOnImage(areas)).toBe('left')
    expect(customerRightOnImage({ right_cheek: [tri(0.65, 0.5)], left_cheek: [tri(0.25, 0.5)] })).toBe('right')
    expect(customerRightOnImage(undefined, { right_cheek: [tri(0.25, 0.5)], left_cheek: [tri(0.65, 0.5)] })).toBe('left')
    expect(customerRightOnImage({ right_cheek: [tri(0.25, 0.5)] })).toBeNull()

    const { findings } = regionFindings(answer(), answer().photo, 'left')
    const at = (area: string, concern: string) => findings.find((f) => f.area === area && f.concern === concern)
    expect(at('right_cheek', 'redness')).toMatchObject({ grade: 3, spread: 'scattered', features: ['diffuse'], confidence: 'high' })
    expect(at('left_cheek', 'spots_pigmentation')?.grade).toBe(2)
    expect(at('right_under_eye', 'lines')?.grade).toBe(2)
    expect(at('left_under_eye', 'lines')?.grade).toBe(1)
    expect(at('left_cheek', 'breakouts')).toMatchObject({ grade: null, confidence: 'low', spread: 'none' })
    expect(at('forehead', 'texture')).toMatchObject({ grade: 0, spread: 'none', features: [] })
    expect(findings.filter((f) => f.area === 'jawline').map((f) => f.concern)).toEqual(['breakouts', 'texture', 'spots_pigmentation', 'redness'])

    // Mirrored photo: the sides swap. Unknown sides: paired regions are left out.
    expect(regionFindings(answer(), answer().photo, 'right').findings.find((f) => f.area === 'left_cheek' && f.concern === 'redness')?.grade).toBe(3)
    const unknown = regionFindings(answer(), answer().photo, null).findings
    expect(unknown.some((f) => f.area.endsWith('cheek') || f.area.endsWith('temple') || f.area.endsWith('under_eye'))).toBe(false)
    expect(unknown.some((f) => f.area === 'forehead')).toBe(true)
  })

  it('lowers confidence for hidden areas and photo conditions, never from the model', () => {
    const even = { lighting: 'even', makeup: 'none_seen', filter_or_retouching: 'none_seen', focus: 'sharp' } as const
    expect(confidenceOf('redness', 'full', even, 'yes')).toBe('high')
    expect(confidenceOf('redness', 'full', even, 'limited')).toBe('medium')
    expect(confidenceOf('redness', 'partial', { ...even, lighting: 'uneven' }, 'limited')).toBe('low')
    expect(confidenceOf('pores', 'full', { ...even, focus: 'soft' }, 'yes')).toBe('medium')
    expect(confidenceOf('redness', 'full', { ...even, focus: 'soft' }, 'yes')).toBe('high')
    expect(confidenceOf('lines', 'full', { ...even, makeup: 'heavy' }, 'yes')).toBe('low')
    expect(confidenceOf('lines', 'hidden', even, 'yes')).toBe('low')
    expect(confidenceOf('lines', 'full', { ...even, filter_or_retouching: 'likely' }, 'yes')).toBe('low')
  })

  it('keeps referral flags to a region and a fixed reason, on the customer side', () => {
    const flagged = answer({ referrals: [{ region: 'cheek_image_right', reason: 'mark_unlike_others' }, { region: 'cheek_image_right', reason: 'mark_unlike_others' }] })
    expect(regionFindings(flagged, flagged.photo, 'left').referrals).toEqual([{ area: 'left_cheek', reason: 'mark_unlike_others' }])
    expect(Observations.safeParse({ ...flagged, referrals: [{ region: 'nose', reason: 'melanoma' }] }).success).toBe(false)
  })

  it('fills the facial map from region grades, the more visible side under the eyes, leaving out unclear', () => {
    const zones = { forehead: [tri(0.4, 0.2)], nose: [tri(0.45, 0.45)], left_cheek: [tri(0.65, 0.5)], right_cheek: [tri(0.25, 0.5)], under_eyes: [tri(0.35, 0.4)] }
    const { findings } = regionFindings(answer(), answer().photo, customerRightOnImage(undefined, zones))
    const metrics = toMetrics(answer(), zones, findings)
    const whole = metrics.filter((m) => m.zone === 'whole')
    expect(whole.map((m) => m.key)).not.toContain('dark_circles')
    expect(whole).toHaveLength(9)
    expect(metrics.every((m) => m.score === undefined && ['few', 'some', 'more'].includes(m.category!))).toBe(true)
    const zoned = (zone: string, key: string) => metrics.find((m) => m.zone === zone && m.key === key)?.category
    expect(zoned('right_cheek', 'redness')).toBe('more')
    expect(zoned('left_cheek', 'redness')).toBe('few')
    expect(zoned('nose', 'pores')).toBe('more')
    expect(zoned('under_eyes', 'lines')).toBe('some')
    expect(zoned('under_eyes', 'dark_circles')).toBeUndefined()
    expect(zoned('left_cheek', 'breakouts')).toBeUndefined()
    // No chin zone on the map, so no chin observations; flaking is a region-only sign.
    expect(metrics.some((m) => m.zone === 'chin')).toBe(false)
    expect(metrics.some((m) => (m.key as string) === 'flaking')).toBe(false)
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
