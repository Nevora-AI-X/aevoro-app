import { LIFESTYLE, STEPS } from '@/lib/plan/catalogue'
import { describe, expect, it } from 'vitest'
import { REGION_SIGNS } from '@/lib/engines/regions'
import { knowledgeProblems, moduleFor, MODULES } from '@/lib/knowledge'
import { REFERENCES } from '@/lib/knowledge/references'
import type { KnowledgeModule } from '@/lib/knowledge/types'

describe('DERM IQ knowledge base (drafts)', () => {
  it('passes every content rule', () => {
    expect(knowledgeProblems()).toEqual([])
  })

  it('covers every sign the AI grades in a region', () => {
    for (const sign of REGION_SIGNS) expect(moduleFor(sign), sign).toBeDefined()
  })

  it('is all draft until a professional approves it', () => {
    expect(MODULES.every((m) => m.status === 'draft' && !m.approvedBy)).toBe(true)
  })

  it('uses only https references that each support some statement', () => {
    const used = new Set([...MODULES.flatMap((m) => m.statements.flatMap((s) => s.refs)), ...[...STEPS, ...LIFESTYLE].flatMap((x) => x.refs)])
    for (const r of REFERENCES) {
      expect(r.url.startsWith('https://'), r.key).toBe(true)
      expect(used.has(r.key), `${r.key} unused`).toBe(true)
    }
  })

  it('catches condition names, measurement claims, blame and overstated evidence', () => {
    const bad: KnowledgeModule = {
      ...MODULES[0],
      key: 'bad',
      signs: [],
      statements: [
        ...MODULES[0].statements,
        { key: 'x_cond', audience: 'client', kind: 'mechanism', body: 'These patches look like melasma.', evidence: 'reference_text', refs: ['pih_statpearls'] },
        { key: 'x_meas', audience: 'client', kind: 'mechanism', body: 'Your collagen is lower than average.', evidence: 'reference_text', refs: ['pih_statpearls'] },
        { key: 'x_blame', audience: 'client', kind: 'factors', body: 'This is caused by skipping sunscreen.', evidence: 'reference_text', refs: ['pih_statpearls'], topic: 'sunscreen' },
        { key: 'x_overstated', audience: 'client', kind: 'factors', body: 'Sleep changes appearance a lot.', evidence: 'guideline', refs: ['sleep_face_2013'], topic: 'sleep' },
        { key: 'x_ref', audience: 'client', kind: 'referral', body: 'Please see a doctor about this.', evidence: 'reference_text', refs: ['made_up_ref'] },
        { key: 'x_proc', audience: 'client', kind: 'home_care', body: 'Microneedling would help these lines.', evidence: 'reference_text', refs: ['pih_statpearls'] },
      ],
    }
    const problems = knowledgeProblems([bad]).join('\n')
    expect(problems).toMatch(/x_cond: names a condition/)
    expect(problems).toMatch(/x_meas: reads as a measurement/)
    expect(problems).toMatch(/x_blame: states a cause/)
    expect(problems).toMatch(/x_overstated: evidence stronger/)
    expect(problems).toMatch(/x_ref: unknown reference/)
    expect(problems).toMatch(/x_ref: staff-only kind/)
    expect(problems).toMatch(/x_proc: names a procedure/)
  })
})
