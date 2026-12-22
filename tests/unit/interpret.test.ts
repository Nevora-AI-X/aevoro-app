import { describe, expect, it } from 'vitest'
import { interpret, referencesOf, whereWords, type Interpretation } from '@/lib/interpret/engine'
import { CONDITION_NAMES } from '@/lib/knowledge'
import { clearPhoto, findings, oilyClient, reactiveClient, sunClient } from './fixtures/clients'

/** Everything a client could read. */
function clientText(r: Interpretation) {
  return [
    ...r.concerns.flatMap((c) => [c.title, c.observation.summary, ...c.science, ...c.impact, ...c.factors, ...c.questions, ...c.care].map((x) => (typeof x === 'string' ? x : x.text))),
    ...Object.values(r.summary).flat().filter((x): x is string => typeof x === 'string'),
    ...r.photoLimits,
    ...r.medicalCheck.map((m) => m.reason),
  ].join('\n')
}

describe('DERM IQ interpretation engine', () => {
  const oily = interpret({ findings: oilyClient, referrals: [], photo: clearPhoto })
  const sun = interpret({ findings: sunClient, referrals: [], photo: { ...clearPhoto, lighting: 'uneven' } })
  const reactive = interpret({ findings: reactiveClient, referrals: [{ area: 'left_cheek', reason: 'mark_unlike_others' }], photo: clearPhoto, rednessJudgeable: 'limited' })

  it('gives different clients different concerns and different words', () => {
    expect(oily.concerns.map((c) => c.module).sort()).toEqual(['blemishes', 'pores_shine'])
    expect(sun.concerns.map((c) => c.module).sort()).toEqual(['lines', 'pigmentation'])
    expect(reactive.concerns.map((c) => c.module).sort()).toEqual(['dryness', 'redness'])
    expect(clientText(oily)).not.toEqual(clientText(sun))
    const pores = oily.concerns.find((c) => c.module === 'pores_shine')!
    expect(pores.observation.summary).toMatch(/Shine: pronounced across the nose \(across most of the area\)/)
    expect(pores.observation.summary).toMatch(/pores with dark plugs/)
    expect(pores.observation.distribution).toBe('widespread')
  })

  it('picks blocks that fit the findings: regions and features decide', () => {
    const lines = sun.concerns.find((c) => c.module === 'lines')!
    expect(lines.science.map((b) => b.key)).toContain('lin_mech_expression')
    expect(lines.impact.map((b) => b.key)).toContain('lin_day_sun') // temples are involved
    const pig = sun.concerns.find((c) => c.module === 'pigmentation')!
    expect(pig.factors.map((f) => f.key)).toContain('pig_x_hormonal') // larger patches
    const oilyPig = interpret({ findings: findings({ forehead: { spots_pigmentation: [2, 'scattered', ['small_spots']] } }), referrals: [], photo: clearPhoto })
    expect(oilyPig.concerns[0].factors.map((f) => f.key)).not.toContain('pig_x_hormonal')
    const blm = oily.concerns.find((c) => c.module === 'blemishes')!
    expect(blm.science.map((b) => b.key)).toContain('blm_mech_jaw') // chin
  })

  it("fills in the client's regions and leaves no placeholders", () => {
    expect(whereWords(['forehead', 'right_cheek', 'perioral'])).toBe('your forehead, right cheek and the area around your mouth')
    expect(whereWords(['left_cheek', 'nose', 'right_cheek', 'right_under_eye', 'left_under_eye'])).toBe('your nose, both cheeks and under both eyes')
    for (const r of [oily, sun, reactive]) expect(clientText(r)).not.toMatch(/\{where\}/)
    expect(oily.daily.makeup.map((b) => b.text).join(' ')).toMatch(/your forehead, nose and chin/)
  })

  it('never names a condition or states a cause in client text, and keeps possibilities staff-only', () => {
    for (const r of [oily, sun, reactive]) {
      const text = clientText(r)
      expect(text).not.toMatch(CONDITION_NAMES)
      expect(text).not.toMatch(/\b(caused by|is due to|because you)\b/i)
      expect(text).not.toMatch(/microneedl/i)
    }
    const red = reactive.concerns.find((c) => c.module === 'redness')!
    expect(red.staff.possibilities.map((b) => b.text).join(' ')).toMatch(/rosacea/)
  })

  it("uses the client's answers: confirmed first, ruled out dropped, the rest to check", () => {
    const answered = interpret({ findings: sunClient, referrals: [], photo: clearPhoto, answers: { sunscreen: 'yes', smoking: 'no' } })
    const lines = answered.concerns.find((c) => c.module === 'lines')!
    expect(lines.factors.some((f) => f.topic === 'smoking')).toBe(false)
    const pig = answered.concerns.find((c) => c.module === 'pigmentation')!
    expect(pig.factors[0]).toMatchObject({ topic: 'sunscreen', status: 'client_confirmed' })
    expect(pig.factors.filter((f) => f.status === 'to_check').length).toBeGreaterThan(0)
    // Questions about topics already answered go last.
    expect(pig.questions[0].key).not.toBe('pig_q_sunscreen')
    expect(pig.questions.length).toBeGreaterThanOrEqual(2)
    expect(pig.questions.length).toBeLessThanOrEqual(4)
  })

  it('prioritises with reasons, not scores alone: safety and medical checks come first', () => {
    const red = reactive.concerns.find((c) => c.module === 'redness')!
    expect(red.priority).toBe('P1')
    expect(red.priorityReasons.join(' ')).toMatch(/calm and assess/)
    expect(reactive.medicalCheck).toEqual([{ area: 'left_cheek', label: 'Left cheek', reason: 'a mark that looks different from the others' }])
    expect(reactive.therapist.furtherAssessment.join(' ')).toMatch(/Left cheek: a mark .*medical check/)
    expect(reactive.therapist.furtherAssessment.join(' ')).toMatch(/Under the left eye: could not judge under-eye darkness/)
    // The client's own concern lifts a mild finding.
    const mild = findings({ forehead: { lines: [2, 'single', ['fine']] } })
    expect(interpret({ findings: mild, referrals: [], photo: clearPhoto }).concerns[0].priority).toBe('P3')
    expect(interpret({ findings: mild, referrals: [], photo: clearPhoto, clientConcerns: ['lines'] }).concerns[0].priority).toBe('P2')
  })

  it('summarises regions: healthy-looking areas, side differences, multi-region concerns and links', () => {
    expect(oily.summary.healthyLooking).toContain('Jawline')
    expect(oily.summary.healthyLooking).not.toContain('Nose')
    expect(oily.summary.relationships.join(' ')).toMatch(/Shine and visible pores appear together on your nose/)
    expect(sun.summary.sideDifferences.join(' ')).toMatch(/Spots and pigmentation: more visible on the right cheek than the left cheek/)
    expect(sun.summary.sideNote).toMatch(/light in the photo/)
    expect(oily.summary.mostNoticeable[0]).toBe('Shine on the nose')
    expect(sun.summary.mostNoticeable).toContain('Spots and pigmentation on the right cheek')
    expect(sun.summary.multiRegion.join(' ')).toMatch(/Fine lines and wrinkles: seen in 4 areas/)
    expect(reactive.summary.relationships.join(' ')).toMatch(/Redness and flaking appear together on your right cheek/)
    expect(reactive.summary.needsAttention).toEqual(expect.arrayContaining(['Right cheek', 'Left cheek']))
  })

  it('states the photo limits, including skin tone and light for redness', () => {
    expect(sun.photoLimits.join(' ')).toMatch(/light was uneven/)
    expect(reactive.photoLimits.join(' ')).toMatch(/Redness was hard to judge fairly/)
    const hidden = interpret({ findings: findings({}, { forehead: 'hidden' }), referrals: [], photo: clearPhoto })
    expect(hidden.photoLimits.join(' ')).toMatch(/Not visible in the photo: forehead/)
    expect(hidden.summary.healthyLooking).not.toContain('Forehead')
  })

  it('finds nothing to interpret on clear skin, and marks drafts', () => {
    const clear = interpret({ findings: findings({ forehead: { lines: [1, 'single'] } }), referrals: [], photo: clearPhoto })
    expect(clear.concerns).toEqual([])
    expect(clear.summary.healthyLooking).toHaveLength(12)
    expect(oily.draft).toBe(true)
    expect(referencesOf(oily).map((r) => r.key)).toContain('acne_guideline_2024')
  })

  it('lists each daily-impact block once, by time of day', () => {
    const keys = Object.values(sun.daily).flat().map((b) => b.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(sun.daily.sun.length).toBeGreaterThan(0)
  })
})
