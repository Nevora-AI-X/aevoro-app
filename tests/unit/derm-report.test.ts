import { execFileSync } from 'node:child_process'
import { renderToBuffer } from '@react-pdf/renderer'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { interpret } from '@/lib/interpret/engine'
import { CONDITION_NAMES } from '@/lib/knowledge'
import { buildPlan, insightsAreDraft } from '@/lib/plan/build'
import { topicsFrom } from '@/lib/questionnaire/select'
import { DermDocument, type DermMode } from '@/lib/report/derm-document'
import { clearPhoto, oilyClient, sunClient } from './fixtures/clients'

const answers = { diet_whey: { value: 'yes' }, life_stress: { value: 'moderate' } }
const meta = { fullName: 'Test Client', age: 30, customerCode: 'AEVORO-000001', reportNumber: 'AEVORO-R-2026-000001', assessedAt: '2026-12-22T00:00:00Z', isDemo: true }

async function text(mode: DermMode, findings = oilyClient, referrals: Parameters<typeof interpret>[0]['referrals'] = []) {
  const interpretation = interpret({ findings, referrals, photo: clearPhoto, answers: topicsFrom(answers) })
  const plan = buildPlan({ result: interpretation, answers, topics: topicsFrom(answers) })
  const pdf = await renderToBuffer(createElement(DermDocument, { mode, meta, interpretation, plan, savedTop5: { items: ['Use sunscreen every morning', 'Book a consultation'], savedAt: meta.assessedAt } }) as never)
  return { pdf, text: execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf }).toString(), interpretation, plan }
}

describe('Phase 7 skin & lifestyle insights PDF', () => {
  it('client mode: plain words, every section, no grades, references or condition names', async () => {
    const { text: t } = await text('client')
    for (const h of ['Summary of your face', 'Your skin concerns', 'Your day', 'Your routine', 'Your lifestyle plan', 'Your Top 5 actions', 'About this photo']) expect(t).toContain(h)
    expect(t).not.toMatch(/\d\/4|Therapist only|References|Priority matrix/)
    expect(t).not.toMatch(CONDITION_NAMES)
    expect(t).toContain('Protein shakes')
    expect(t).toContain('From your skin professional')
  })

  it('therapist mode adds grades, the priority matrix, the consultation guide and references', async () => {
    const { text: t } = await text('therapist')
    for (const h of ['Priority matrix', 'Consultation guide', 'Standard checks', 'References']) expect(t).toContain(h)
    expect(t).toMatch(/therapist\s+only/i)
    expect(t).toMatch(/\d\/4/)
    expect(t).toMatch(/\[[a-z0-9_]+\]/)
  })

  it('marks drafts on every page and folds sections in the PDF outline', async () => {
    const { pdf, text: t, interpretation, plan } = await text('client')
    expect(insightsAreDraft(interpretation, plan)).toBe(true)
    expect(t).toContain('DRAFT CONTENT')
    const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', ['-'], { input: pdf }).toString())![1])
    const perPage = Array.from({ length: pages }, (_, i) => execFileSync('pdftotext', ['-raw', '-f', String(i + 1), '-l', String(i + 1), '-', '-'], { input: pdf }).toString())
    expect(perPage.every((p) => p.split('\n').some((l) => l.trim() === 'DRAFT'))).toBe(true)
    expect(pdf.includes(Buffer.from('/Outlines'))).toBe(true)
  })

  it('puts a medical check first when a doctor should look, and different clients get different reports', async () => {
    const flagged = await text('client', sunClient, [{ area: 'left_cheek', reason: 'mark_unlike_others' }])
    expect(flagged.text.indexOf('Please see a doctor')).toBeLessThan(flagged.text.indexOf('Summary of your face'))
    const oily = await text('client')
    expect(oily.text).not.toContain('Please see a doctor')
    expect(oily.text.replace(/\s+/g, ' ')).not.toEqual(flagged.text.replace(/\s+/g, ' '))
  })
})
