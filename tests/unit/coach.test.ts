import { describe, expect, it } from 'vitest'
import { answerQuestion, ENTRIES, FALLBACK_ANSWER, SAFETY_ANSWER, suggestedQuestions, type CoachContext } from '@/lib/coach/coach'
import { interpret } from '@/lib/interpret/engine'
import { CONDITION_NAMES } from '@/lib/knowledge'
import { buildPlan } from '@/lib/plan/build'
import { topicsFrom } from '@/lib/questionnaire/select'
import { clearPhoto, oilyClient, sunClient } from './fixtures/clients'

function ctx(findings = oilyClient, answers = {}, savedTop5: string[] | null = null, referrals: Parameters<typeof interpret>[0]['referrals'] = []): CoachContext {
  const result = interpret({ findings, referrals, photo: clearPhoto, answers: topicsFrom(answers) })
  return { result, plan: buildPlan({ result, answers, topics: topicsFrom(answers) }), savedTop5 }
}

describe('Phase 9 Skin Coach', () => {
  it('every suggested question gets its own reviewed answer', () => {
    const c = ctx(oilyClient, { diet_whey: { value: 'yes' } })
    for (const e of ENTRIES) expect(answerQuestion(e.question, c).key, e.question).toBe(e.key)
    expect(suggestedQuestions(c)).toContain('Does my lifestyle affect my skin?')
  })

  it("fills answers with the client's own results, so different clients get different answers", () => {
    const oily = answerQuestion('what should I focus on first', ctx(oilyClient, {}, ['Use a gentle cleanser twice a day']))
    const sun = answerQuestion('what should I focus on first', ctx(sunClient))
    expect(oily.paragraphs.join(' ')).toMatch(/pores and shine/i)
    expect(oily.paragraphs.join(' ')).toContain('Use a gentle cleanser twice a day')
    expect(sun.paragraphs.join(' ')).not.toEqual(oily.paragraphs.join(' '))
    expect(answerQuestion('what do I do at night?', ctx(sunClient)).paragraphs[0]).toMatch(/retinol/i)
  })

  it('sends every health, medicine, pregnancy or diagnosis question to a doctor', () => {
    for (const q of ['Is this rash an infection?', 'Can I use retinol while pregnant?', 'Do I have a skin disease?', 'My cheek is bleeding', 'Should I take antibiotics for spots?', 'Is this mole cancer?'])
      expect(answerQuestion(q, ctx()), q).toBe(SAFETY_ANSWER)
    expect(answerQuestion('What about the mark on my cheek?', ctx(sunClient, {}, null, [{ area: 'left_cheek', reason: 'mark_unlike_others' }]))).toBe(SAFETY_ANSWER)
  })

  it('never makes up an answer, never recommends a treatment, never names a condition', () => {
    expect(answerQuestion('What is the capital of France?', ctx())).toBe(FALLBACK_ANSWER)
    expect(answerQuestion('', ctx())).toBe(FALLBACK_ANSWER)
    const all = ENTRIES.flatMap((e) => [...e.answer(ctx()), ...e.answer(ctx(sunClient, { diet_whey: { value: 'yes' } }))]).join(' ')
    expect(all).not.toMatch(CONDITION_NAMES)
    expect(all).not.toMatch(/(you should|we recommend|i recommend)[^.]*(vyra|treatment)/i)
    expect(answerQuestion('Is VYRA right for me?', ctx()).paragraphs[0]).toMatch(/Only a skin professional can decide/)
  })
})
