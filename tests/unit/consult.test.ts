import { describe, expect, it } from 'vitest'
import { CONDITION_NAMES } from '@/lib/knowledge'
import type { Reading } from '@/lib/metrics'
import { CONSULT_APPROVED_BY, consultIsLive, consultReport, tierOf, type ConsultReport } from '@/lib/report/consult'
import { findings } from './fixtures/clients'
import { PROFILES } from './fixtures/consult-profiles'

const text = (r: ConsultReport) =>
  [
    r.summary.overview,
    ...r.summary.priorities.flatMap((p) => [p.text, p.why]),
    ...r.signs.flatMap((s) => [s.observation, s.meaning, s.impact, ...s.care.flatMap((c) => [c.text, c.why])]),
    ...r.regions.map((g) => g.text),
  ].join('\n')
const reports = Object.fromEntries(Object.entries(PROFILES).map(([k, p]) => [k, consultReport(p.input)]))

describe('VYRA consultant report', () => {
  it('reads score direction right: higher scores mean fewer visible signs; levels say how visible', () => {
    expect(tierOf({ score: 90 } as Reading)).toBe(0)
    expect(tierOf({ score: 60 } as Reading)).toBe(1)
    expect(tierOf({ score: 30 } as Reading)).toBe(2)
    expect(tierOf({ level: 'few' } as Reading)).toBe(0)
    expect(tierOf({ level: 'more' } as Reading)).toBe(2)
    // A high score on pores must never be described as visible pores.
    const good = consultReport({ metrics: [{ key: 'pores', reading: { score: 92 } as Reading }], zoneMetrics: [] })
    expect(good.signs[0].observation).toMatch(/fine and hard to see/)
    const poor = consultReport({ metrics: [{ key: 'pores', reading: { score: 35 } as Reading }], zoneMetrics: [] })
    expect(poor.signs[0].observation).toMatch(/clearly visible/)
  })

  it('gives the five skin profiles different main concerns, priorities and words', () => {
    const lead = Object.values(reports).map((r) => r.signs[0].key)
    expect(lead).toEqual(['pores', 'pores', 'spots_pigmentation', 'lines', 'redness'])
    expect(reports.healthy.summary.overview).toMatch(/healthy overall/)
    expect(reports.oily.summary.overview).toMatch(/visible pores on the nose and both cheeks/)
    expect(reports.pigment.summary.priorities[0].key).toBe('spf')
    expect(reports.sensitive.summary.priorities[0].key).toBe('review_products')
    expect(new Set(Object.values(reports).map((r) => r.summary.overview)).size).toBe(5)
    expect(new Set(Object.values(reports).map(text)).size).toBe(5)
  })

  it('says where a sign shows and what it looks like, only from what was seen', () => {
    const pig = reports.pigment.signs.find((s) => s.key === 'spots_pigmentation')!
    expect(pig.observation).toMatch(/Patches of darker pigment are clearly visible on the forehead and both cheeks/)
    const lines = reports.mature.signs.find((s) => s.key === 'lines')!
    expect(lines.observation).toMatch(/set rather than fine/)
    expect(reports.oily.signs.find((s) => s.key === 'pores')!.observation).toMatch(/dark plugs/)
    // Unclear readings (grade null) never place a sign anywhere.
    const r = consultReport({ metrics: [{ key: 'redness', reading: { level: 'some' } as Reading }], zoneMetrics: [], findings: findings({ right_cheek: { redness: [null] } }) })
    expect(r.signs[0].where).toBeNull()
  })

  it('writes a paragraph for each face area, each its own, and skips areas with nothing judged', () => {
    const regions = reports.oily.regions
    expect(regions.map((g) => g.key)).toEqual(['forehead', 'eyes', 'nose', 'right_cheek', 'left_cheek', 'mouth_chin'])
    expect(regions.find((g) => g.key === 'nose')!.text).toMatch(/clearly visible pores and clear shine/)
    expect(regions.find((g) => g.key === 'eyes')!.text).toMatch(/clear and balanced/)
    const hidden = consultReport({ metrics: [], zoneMetrics: [], findings: findings({}, { forehead: 'hidden', glabella: 'hidden' }) })
    expect(hidden.regions.find((g) => g.key === 'forehead')).toBeUndefined()
  })

  it("puts the client's own concerns first among equals, and says when a concern looks mild", () => {
    expect(reports.oily.signs[0].clientConcern).toBe(true)
    expect(reports.sensitive.summary.overview).toMatch(/You mentioned blemishes, which look mild/)
    expect(reports.oily.signs.find((s) => s.key === 'oiliness')!.meaning).toMatch(/oily skin you described/)
  })

  it('gives three different priorities, each with a reason', () => {
    for (const r of Object.values(reports)) {
      expect(r.summary.priorities).toHaveLength(3)
      expect(new Set(r.summary.priorities.map((p) => p.key)).size).toBe(3)
      for (const p of r.summary.priorities) expect(p.why.length).toBeGreaterThan(30)
    }
  })

  it('never names a condition, diagnoses, or claims to measure what a photo cannot', () => {
    for (const r of Object.values(reports)) {
      const t = text(r)
      expect(t).not.toMatch(CONDITION_NAMES)
      expect(t).not.toMatch(/\b(collagen|elastin|dehydrat|hydration level|sebum level|barrier damage|diagnos|melasma|rosacea|acne)\b/i)
      expect(t).not.toMatch(/\b(will|guarantee|cure|treat)\b/i)
      // No placeholders or doubled words left by the templates.
      expect(t).not.toMatch(/undefined|null|\bon on\b|\bsome an\b|  /)
    }
  })

  it('reaches clients only with an approval and a named approver', () => {
    expect(reports.healthy.status).toBe('approved')
    expect(CONSULT_APPROVED_BY).toBeTruthy()
    expect(consultIsLive()).toBe(true)
  })
})
