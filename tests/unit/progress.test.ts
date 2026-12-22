import { describe, expect, it } from 'vitest'
import type { ComparePhoto } from '@/lib/compare'
import { CONDITION_NAMES } from '@/lib/knowledge'
import { answerChanges, trackProgress, type ProgressScan } from '@/lib/progress/track'
import { findings } from './fixtures/clients'

let n = 0
const photo = (date: string, over: Partial<ComparePhoto> = {}): ComparePhoto => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  provider: 'claude',
  modelVersion: 'v1',
  assessedAt: date,
  capture: { source: 'camera', measures: { yaw: 0, pitch: 0, faceWidth: 0.5, brightness: 130 } },
  timing: null,
  metrics: [],
  notes: { lighting: 'even', makeup: 'none_seen', filter_or_retouching: 'none_seen', focus: 'sharp' },
  ...over,
})
const scan = (date: string, f: ReturnType<typeof findings>, answers = {}, over: Partial<ComparePhoto> = {}): ProgressScan => ({ photo: photo(date, over), findings: f, answers })

const before = findings({ forehead: { oiliness: [3] }, nose: { pores: [3], oiliness: [3] }, chin: { breakouts: [2] } })
const after = findings({ forehead: { oiliness: [1] }, nose: { pores: [3], oiliness: [2] }, chin: { breakouts: [2] } })

describe('Phase 8 progress tracker', () => {
  it('needs two scans', () => {
    expect(trackProgress([scan('2026-01-01', before)])).toBeNull()
  })

  it('shows what changed between comparable photos, in neutral words', () => {
    const p = trackProgress([scan('2026-03-01', after), scan('2026-01-01', before)])!
    expect(p.comparable).toBe(true)
    expect(p.daysApart).toBe(59)
    const shine = p.concerns.find((c) => c.module === 'pores_shine')!
    expect(shine.direction).toBe('less_visible')
    expect(p.concerns.find((c) => c.module === 'blemishes')!.direction).toBe('about_the_same')
    const words = p.concerns.map((c) => c.text).join(' ') + p.note
    expect(words).not.toMatch(/improv|worse|better|score|because of|thanks to/i)
    expect(words).not.toMatch(CONDITION_NAMES)
  })

  it('shows no change when the photos are not comparable, and says why', () => {
    const p = trackProgress([scan('2026-01-01', before), scan('2026-03-01', after, {}, { capture: { source: 'camera', measures: { yaw: 0, pitch: 0, faceWidth: 0.5, brightness: 220 } } })])!
    expect(p.comparable).toBe(false)
    expect(p.concerns).toEqual([])
    expect(p.reasons.join(' ')).toMatch(/light/)
  })

  it('falls back to an earlier scan that is comparable with the latest', () => {
    const odd = scan('2026-02-01', before, {}, { notes: { makeup: 'heavy' } })
    const first = scan('2026-01-01', before)
    const p = trackProgress([first, odd, scan('2026-03-01', after)])!
    expect(p.baselineId).toBe(first.photo.id)
  })

  it('counts only regions judged in both photos', () => {
    const hidden = findings({ forehead: { oiliness: [1] }, nose: { pores: [3], oiliness: [2] } }, { forehead: 'hidden' })
    const p = trackProgress([scan('2026-01-01', before), scan('2026-03-01', hidden)])!
    expect(p.concerns.find((c) => c.module === 'pores_shine')!.direction).toBe('about_the_same')
  })

  it('lists answer changes as happening alongside, never as the cause', () => {
    const changes = answerChanges({ sun_daily_spf: { value: 'rarely' }, life_smoke: { value: 'yes' } }, { sun_daily_spf: { value: 'daily' }, life_smoke: { value: 'no' } })
    expect(changes).toContain('You told us you now use sunscreen more regularly.')
    expect(changes.some((c) => /smoke/.test(c))).toBe(true)
    const p = trackProgress([scan('2026-01-01', before, { sun_daily_spf: { value: 'rarely' } }), scan('2026-03-01', after, { sun_daily_spf: { value: 'daily' } })])!
    expect(p.alongside).toEqual(['You told us you now use sunscreen more regularly.'])
    expect(p.note).toMatch(/can't tell what caused/)
  })
})
