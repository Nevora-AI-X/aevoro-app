import { describe, expect, it } from 'vitest'
import { interpret } from '@/lib/interpret/engine'
import { CONDITION_NAMES } from '@/lib/knowledge'
import { REFERENCE_BY_KEY } from '@/lib/knowledge/references'
import { LIFESTYLE, STEP_BY_KEY, STEPS } from '@/lib/plan/catalogue'
import { buildPlan, MAX_ACTIVES, validTop5, type Plan } from '@/lib/plan/build'
import { topicsFrom, type StoredAnswer } from '@/lib/questionnaire/select'
import { clearPhoto, findings, oilyClient, reactiveClient, sunClient } from './fixtures/clients'

const run = (f: ReturnType<typeof findings>, answers: Record<string, StoredAnswer> = {}, referrals: Parameters<typeof interpret>[0]['referrals'] = []) =>
  buildPlan({ result: interpret({ findings: f, referrals, photo: clearPhoto }), answers, topics: topicsFrom(answers) })
const keys = (p: Plan) => Object.values(p.routine).flat().map((s) => s.key)
const allText = (p: Plan) =>
  [...Object.values(p.routine).flat().flatMap((s) => [s.category, s.why, s.benefit, s.how, s.precautions]), ...p.notes, ...p.lifestyle.forYou.map((t) => t.text), ...p.top5.flatMap((a) => [a.text, a.why])].join('\n')

describe('Phase 6 routine, lifestyle plan and Top 5', () => {
  it('content never names conditions, brands, prescriptions or supplements, and every reference exists', () => {
    const text = [...STEPS.flatMap((s) => [s.category, s.why, s.benefit, s.how, s.precautions]), ...LIFESTYLE.map((t) => t.text)].join('\n')
    expect(text).not.toMatch(CONDITION_NAMES)
    expect(text).not.toMatch(/tretinoin|adapalene|hydroquinone|antibiotic|isotretinoin|supplement|tablet|capsule|prescri/i)
    expect(text).not.toMatch(/collagen|elastin|hydration level|skin age/i)
    for (const r of [...STEPS, ...LIFESTYLE].flatMap((x) => x.refs)) expect(REFERENCE_BY_KEY.has(r), r).toBe(true)
    for (const s of STEPS) for (const k of s.notWith) expect(STEP_BY_KEY.has(k), k).toBe(true)
  })

  it('gives different clients different routines, always with the basics', () => {
    const oily = run(oilyClient)
    const sun = run(sunClient)
    for (const p of [oily, sun]) {
      expect(keys(p)).toContain('gentle_cleanser')
      expect(p.routine.morning.at(-1)?.key).toBe('sunscreen')
      expect(p.status).toBe('draft')
    }
    expect(keys(oily)).toContain('moisturiser_light')
    expect(keys(sun)).toContain('moisturiser_rich')
    expect(keys(sun)).toContain('sunscreen_reapply')
    expect(keys(oily).sort()).not.toEqual(keys(sun).sort())
  })

  it('suggests at most two actives, never two that clash', () => {
    for (const f of [oilyClient, sunClient, reactiveClient]) {
      const actives = [...new Set(Object.values(run(f).routine).flat().filter((s) => s.active))]
      const unique = [...new Map(actives.map((a) => [a.key, a])).values()]
      expect(unique.length).toBeLessThanOrEqual(MAX_ACTIVES)
      for (const a of unique) for (const b of unique) expect(a.notWith).not.toContain(b.key)
    }
  })

  it('leaves out retinoids in pregnancy and strong actives for reactive skin', () => {
    const pregnant = run(sunClient, { health_pregnancy: { value: 'yes' } })
    expect(keys(run(sunClient))).toContain('retinol')
    expect(keys(pregnant)).not.toContain('retinol')
    expect(pregnant.notes.join(' ')).toMatch(/pregnant/)
    const stings = run(oilyClient, { care_sting: { value: 'often' } })
    expect(Object.values(stings.routine).flat().some((s) => s.avoidIfReactive)).toBe(false)
  })

  it('keeps what the client already uses instead of adding a second of the same kind', () => {
    const p = run(sunClient, { care_actives: { value: ['retinoid'] } })
    const retinol = p.routine.evening.filter((s) => s.key === 'retinol')
    expect(retinol).toHaveLength(1)
    expect(retinol[0].alreadyUsing).toBe(true)
    expect(p.top5.some((a) => a.text.startsWith('Keep using your retinol two'))).toBe(true)
  })

  it('adds no new actives when a doctor should look first, and puts that first in the Top 5', () => {
    const p = run(reactiveClient, {}, [{ area: 'left_cheek', reason: 'mark_unlike_others' }])
    expect(Object.values(p.routine).flat().some((s) => s.active)).toBe(false)
    expect(p.top5[0].key).toBe('doctor_left_cheek')
    expect(p.notes[0]).toMatch(/doctor/)
  })

  it('gives lifestyle tips only from the client own answers', () => {
    expect(run(oilyClient).lifestyle.forYou).toEqual([])
    const p = run(oilyClient, { diet_whey: { value: 'yes' }, life_stress: { value: 'moderate' } })
    expect(p.lifestyle.forYou.map((t) => t.key)).toEqual(['life_whey'])
    expect(p.lifestyle.toDiscuss.map((t) => t.key)).toEqual(['life_stress'])
    expect(p.top5.map((a) => a.key)).toContain('life_whey')
  })

  it('has five actions when there is something to work on, no repeats, and nothing invented', () => {
    expect(run(findings({})).top5.length).toBeGreaterThanOrEqual(3)
    for (const f of [oilyClient, sunClient, reactiveClient]) {
      const p = run(f)
      expect(p.top5).toHaveLength(5)
      expect(new Set(p.top5.map((a) => a.key)).size).toBe(5)
      expect(allText(p)).not.toMatch(CONDITION_NAMES)
    }
  })

  it('accepts only sensible therapist edits of the Top 5', () => {
    expect(validTop5(['Use sunscreen daily', '  Book  a facial  '])).toEqual(['Use sunscreen daily', 'Book a facial'])
    expect(validTop5([])).toBeNull()
    expect(validTop5(['a', 'Use sunscreen daily'])).toBeNull()
    expect(validTop5(Array(6).fill('Use sunscreen daily'))).toBeNull()
    expect(validTop5('nope')).toBeNull()
  })
})
