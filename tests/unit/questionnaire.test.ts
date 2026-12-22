import { describe, expect, it } from 'vitest'
import { interpret } from '@/lib/interpret/engine'
import { MODULES } from '@/lib/knowledge'
import { QUESTION_BY_KEY, QUESTIONS } from '@/lib/questionnaire/bank'
import { concernsFrom, MAX_QUESTIONS, selectQuestions, topicsFrom, validAnswer } from '@/lib/questionnaire/select'
import { clearPhoto, findings, oilyClient, reactiveClient, sunClient } from './fixtures/clients'

const run = (f: typeof oilyClient) => interpret({ findings: f, referrals: [], photo: clearPhoto })

describe('VYRA smart questionnaire', () => {
  it('asks different clients different questions, never all of them', () => {
    const oily = selectQuestions(run(oilyClient), { healthConsent: false }).map((q) => q.key)
    const sun = selectQuestions(run(sunClient), { healthConsent: false }).map((q) => q.key)
    expect(oily[0]).toBe('main_concerns')
    expect(oily).toContain('care_oily_midday')
    expect(oily).toContain('diet_whey')
    expect(oily).not.toContain('life_family')
    expect(sun).toContain('sun_daily_spf')
    expect(sun).toContain('life_smoke')
    expect(sun).not.toContain('diet_whey')
    for (const list of [oily, sun]) expect(list.length).toBeLessThanOrEqual(MAX_QUESTIONS)
    expect(QUESTIONS.length).toBeGreaterThan(MAX_QUESTIONS)
  })

  it('asks health questions only with consent to health information', () => {
    const without = selectQuestions(run(reactiveClient), { healthConsent: false })
    const withConsent = selectQuestions(run(reactiveClient), { healthConsent: true })
    expect(without.some((q) => q.health)).toBe(false)
    expect(withConsent.map((q) => q.key)).toContain('health_allergies')
  })

  it('clear skin gets only the short general questions', () => {
    const keys = selectQuestions(run(findings({})), { healthConsent: false }).map((q) => q.key)
    expect(keys).toEqual(['main_concerns', 'care_actives'])
    expect(selectQuestions(run(findings({})), { healthConsent: true }).map((q) => q.key)).toEqual(['main_concerns', 'care_actives', 'health_pregnancy', 'health_medicines'])
  })

  it('turns answers into confirmed or ruled-out factors, the stronger answer winning', () => {
    const topics = topicsFrom({
      sun_daily_spf: { value: 'daily' },
      sun_reapply: { value: 'no' },
      life_smoke: { value: 'no' },
      diet_gi: { value: 'most_days' },
      care_actives: { value: ['retinoid', 'acids'] },
      unknown_question: { value: 'yes' },
    })
    expect(topics).toEqual({ sunscreen: 'yes', smoking: 'no', diet: 'unsure' })
    // Eating these foods never confirms a diet link by itself; only noticing one does.
    expect(topicsFrom({ diet_link: { value: 'yes' } })).toEqual({ diet: 'yes' })
  })

  it('reads the client\'s main concerns, at most three known ones', () => {
    expect(concernsFrom({ main_concerns: { value: ['lines', 'redness', 'bogus'] } })).toEqual(['lines', 'redness'])
    expect(concernsFrom({})).toEqual([])
  })

  it('accepts only known questions and options', () => {
    expect(validAnswer('life_smoke', 'no')).toEqual({ value: 'no' })
    expect(validAnswer('life_smoke', ['yes', 'no'])).toBeNull()
    expect(validAnswer('life_smoke', 'sometimes')).toBeNull()
    expect(validAnswer('made_up', 'yes')).toBeNull()
    expect(validAnswer('main_concerns', ['lines', 'redness', 'tone', 'texture'])).toBeNull()
    expect(validAnswer('care_actives', ['none', 'retinoid'])).toBeNull()
    expect(validAnswer('care_actives', ['retinoid', 'retinoid'])).toEqual({ value: ['retinoid'] })
  })

  it('only refers to topics and concern groups the knowledge base knows', () => {
    const modules = new Set(MODULES.map((m) => m.key))
    for (const q of QUESTIONS) {
      if (q.askFor !== 'always') for (const m of q.askFor) expect(modules.has(m), `${q.key}: ${m}`).toBe(true)
      expect(/^[a-z][a-z0-9_]{2,60}$/.test(q.key)).toBe(true)
    }
  })

  it('changes the interpretation: confirmed factors first, ruled-out ones gone, named concern raised', () => {
    const answers = { sun_daily_spf: { value: 'rarely' }, life_smoke: { value: 'no' }, main_concerns: { value: ['lines'] } }
    const r = interpret({ findings: sunClient, referrals: [], photo: clearPhoto, answers: topicsFrom(answers), clientConcerns: concernsFrom(answers) })
    const pig = r.concerns.find((c) => c.module === 'pigmentation')!
    expect(pig.factors[0].status).toBe('client_confirmed')
    expect(r.concerns.find((c) => c.module === 'lines')!.factors.some((f) => f.topic === 'smoking')).toBe(false)
    expect(r.concerns.find((c) => c.module === 'lines')!.priorityReasons).toContain('the client named this as a concern')
  })
})

describe('health questions', () => {
  it('are exactly the ones whose key starts with health_, which the database relies on', () => {
    for (const q of QUESTION_BY_KEY.values()) expect([q.key, !!q.health]).toEqual([q.key, q.key.startsWith('health_')])
  })
})
