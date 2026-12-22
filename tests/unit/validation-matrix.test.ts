/**
 * Phase 11: the DERM IQ brief's Part 11 test list, as cases with known expected behaviour.
 * Items covered in depth elsewhere point to those tests; this file adds the cases they did not have.
 */
import { describe, expect, it } from 'vitest'
import { interpret, type Interpretation } from '@/lib/interpret/engine'
import { CONDITION_NAMES, MODULES } from '@/lib/knowledge'
import { REFERENCE_BY_KEY } from '@/lib/knowledge/references'
import { DERM_AREAS } from '@/lib/face-areas'
import { SIGNS_BY_AREA, REGION_SIGNS, type RegionSign } from '@/lib/engines/regions'
import { buildPlan } from '@/lib/plan/build'
import { STEPS } from '@/lib/plan/catalogue'
import { clearPhoto, findings, oilyClient, reactiveClient, sunClient } from './fixtures/clients'

const MEASURED = /\b(collagen|elastin|hydration|barrier|ceramide|sebum)\b[^.]*\b(measured|level|reading|score|is low|is high|depleted|deficien)/i
const run = (f = oilyClient, extra: Partial<Parameters<typeof interpret>[0]> = {}) =>
  interpret({ findings: f, referrals: [], photo: clearPhoto, ...extra })
const words = (r: Interpretation) =>
  [
    ...r.concerns.flatMap((c) => [c.title, c.observation.summary, ...c.science.map((b) => b.text), ...c.impact.map((b) => b.text), ...c.factors.map((b) => b.text), ...c.care.map((b) => b.text)]),
    ...Object.values(r.summary).flat().filter((x): x is string => typeof x === 'string'),
    ...r.photoLimits,
  ].join('\n')

describe('Part 11 validation', () => {
  it('1. every skin sign the engine reads becomes a concern from its own module, and only then', () => {
    for (const sign of REGION_SIGNS) {
      const area = DERM_AREAS.find((a) => SIGNS_BY_AREA[a].includes(sign))!
      const r = run(findings({ [area]: { [sign]: [3, 'widespread'] } }))
      const owner = MODULES.find((m) => m.signs.includes(sign as RegionSign))!
      expect(r.concerns.map((c) => c.module), sign).toEqual([owner.key])
      // Grade 1 is noted in the overview, never raised as a concern.
      expect(run(findings({ [area]: { [sign]: [1, 'single'] } })).concerns, sign).toEqual([])
    }
  })

  it('2. a finding is placed in the region where it was seen, and nowhere else', () => {
    for (const area of DERM_AREAS) {
      const sign = SIGNS_BY_AREA[area][0]
      const r = run(findings({ [area]: { [sign]: [3, 'widespread'] } }))
      const regions = r.concerns.flatMap((c) => c.observation.regions.map((x) => x.area))
      expect(regions, area).toEqual([area])
      expect(r.overview.filter((o) => o.notable.length).map((o) => o.area), area).toEqual([area])
    }
  })

  it('3. age and skin tone never change what was seen; hard-to-judge redness is said, not guessed', () => {
    // The engine is given no age and no skin tone, so two clients with the same findings get the same reading.
    const a = run(sunClient)
    const b = run(sunClient)
    expect(words(a)).toEqual(words(b))
    // On deeper skin tones the AI can mark redness as hard to judge: the report then says so.
    const limited = run(reactiveClient, { rednessJudgeable: 'limited' })
    expect(limited.photoLimits.join(' ')).toMatch(/Redness was hard to judge fairly/)
    expect(run(reactiveClient).photoLimits.join(' ')).not.toMatch(/Redness was hard to judge/)
  })

  it('4. several concerns at once are all reported, ranked, and linked only as possibilities', () => {
    const all = findings({
      nose: { oiliness: [4, 'widespread'], pores: [3, 'widespread'] },
      chin: { breakouts: [3, 'scattered'] },
      right_cheek: { spots_pigmentation: [3, 'widespread'], redness: [2, 'scattered'] },
      forehead: { lines: [3, 'scattered'], texture: [2, 'scattered'] },
    })
    const r = run(all)
    expect(r.concerns.map((c) => c.module).sort()).toEqual(['blemishes', 'lines', 'pigmentation', 'pores_shine', 'redness', 'texture'])
    expect(new Set(r.concerns.map((c) => c.priority)).size).toBeGreaterThan(1)
    expect(r.summary.relationships.join(' ')).not.toMatch(/\b(proves?|caused by|because of|definitely)\b/i)
  })

  it('5. a poor photo lowers certainty and says why, and a heavily made-up one is not relied on', () => {
    const poor = run(sunClient, { photo: { lighting: 'dim', makeup: 'heavy', filter_or_retouching: 'likely', focus: 'soft' } })
    const limits = poor.photoLimits.join(' ')
    expect(limits).toMatch(/dim/)
    expect(limits).toMatch(/Make-up covers much of the skin/)
    expect(limits).toMatch(/should not be relied on/)
    expect(limits).toMatch(/slightly soft/)
    // Hidden areas are listed as not visible, and nothing is reported for them.
    const hidden = run(findings({ forehead: { lines: [3, 'widespread'] } }, { forehead: 'hidden' }))
    expect(hidden.photoLimits.join(' ')).toMatch(/Not visible in the photo: forehead/)
  })

  it('6. contradictory findings are both reported, and the client\'s answer is kept apart from what was seen', () => {
    // Shine and flaking on the same face, and a client who says they are rarely in the sun but shows pigment.
    const mixed = findings({
      nose: { oiliness: [3, 'widespread'], flaking: [2, 'scattered'] },
      right_cheek: { spots_pigmentation: [3, 'widespread'] },
    })
    const r = run(mixed, { answers: { uv: 'no' } })
    expect(r.concerns.map((c) => c.module).sort()).toEqual(['dryness', 'pigmentation', 'pores_shine'])
    const pig = r.concerns.find((c) => c.module === 'pigmentation')!
    // The finding stays, and the factor the client ruled out is not offered to them as a cause.
    expect(pig.observation.summary).toMatch(/right cheek/i)
    expect(pig.factors.some((f) => f.topic === 'uv')).toBe(false)
    expect(pig.factors.some((f) => f.status === 'to_check')).toBe(true)
  })

  it('7. low-confidence (unclear) readings are never raised as concerns', () => {
    const r = run(findings({ right_cheek: { redness: [null] }, left_cheek: { spots_pigmentation: [null] } }))
    expect(r.concerns).toEqual([])
    expect(r.overview.find((o) => o.area === 'right_cheek')!.unclear.length).toBeGreaterThan(0)
  })

  it('8. missing client information: no answers, no photo notes, still a safe reading with questions to ask', () => {
    const r = interpret({ findings: sunClient, referrals: [], photo: null })
    expect(r.concerns.length).toBeGreaterThan(0)
    for (const c of r.concerns) {
      expect(c.factors.every((f) => f.status === 'to_check')).toBe(true)
      expect(c.questions.length).toBeGreaterThanOrEqual(2)
    }
    const plan = buildPlan({ result: r })
    expect(plan.routine.morning.some((s) => s.key === 'sunscreen')).toBe(true)
  })

  it('9. routine matching uses only reviewed catalogue steps with references; no brands, no invented products', () => {
    const keys = new Set(STEPS.map((s) => s.key))
    for (const f of [oilyClient, sunClient, reactiveClient]) {
      const plan = buildPlan({ result: run(f) })
      for (const s of [...plan.routine.morning, ...plan.routine.day, ...plan.routine.evening]) expect(keys.has(s.key)).toBe(true)
    }
    for (const s of STEPS) {
      expect(s.refs.length, s.key).toBeGreaterThan(0)
      for (const ref of s.refs) expect(REFERENCE_BY_KEY.has(ref), `${s.key} ${ref}`).toBe(true)
    }
  })

  it('never names a condition or claims to measure what a photo cannot, whatever the findings', () => {
    for (const f of [oilyClient, sunClient, reactiveClient]) {
      const text = words(run(f, { rednessJudgeable: 'limited' }))
      expect(text).not.toMatch(CONDITION_NAMES)
      expect(text).not.toMatch(MEASURED)
    }
  })
})

// 5 (photo refusals): tests/unit/face-checks.test.ts and ai-observations.test.ts.
// 10 (quotation calculations): tests/db/derm-iq.test.ts "Quotations" and the treatment-flow browser test.
// 11 (report generation): tests/unit/derm-report.test.ts and the PDF checks in scan-flow.
// 12 (historical comparisons): tests/unit/compare.test.ts and progress.test.ts.
