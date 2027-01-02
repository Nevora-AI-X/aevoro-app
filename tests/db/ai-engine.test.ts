import http from 'node:http'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { CaptureReport } from '@/lib/assessments/capture'
import { recordScan } from '@/lib/assessments/record'
import { issueReport } from '@/lib/report/issue'
import { claudeEngine, type ObservationsAnswer } from '@/lib/engines/claude'
import type { SkinEngine } from '@/lib/engines/types'
import { regionAnswer, toWire } from '../unit/fixtures/region-answer'
import { admin, registeredCustomer } from './helpers'

// The real Claude engine, talking to a stand-in for the Anthropic API on this machine:
// no network, no key, no cost.

type Reply = { status?: number; json: unknown }
let reply: () => Reply
const requests: { path: string; key: string | undefined; body: Record<string, unknown> }[] = []
const server = http.createServer((req, res) => {
  let data = ''
  req.on('data', (chunk) => (data += chunk))
  req.on('end', () => {
    requests.push({ path: req.url ?? '', key: req.headers.authorization, body: JSON.parse(data) })
    const r = reply()
    res.writeHead(r.status ?? 200, { 'content-type': 'application/json', 'request-id': 'req_test_1' })
    res.end(JSON.stringify(r.json))
  })
})

function answer(overrides: Partial<ObservationsAnswer['photo']> = {}): ObservationsAnswer {
  return {
    photo: { one_real_face: true, lighting: 'uneven', makeup: 'none_seen', filter_or_retouching: 'none_seen', focus: 'sharp', ...overrides },
    whole_face: {
      lines: 'some', pores: 'more', texture: 'some', breakouts: 'few', redness: 'few',
      spots_pigmentation: 'some', radiance: 'few', evenness: 'some', oiliness: 'more', dark_circles: 'unclear',
    },
    ...regionAnswer({
      forehead: { signs: { lines: { grade: '2', features: ['horizontal'] }, oiliness: { grade: '3' } } },
      under_eye_image_left: { signs: { dark_circles: { grade: 'unclear' }, lines: { grade: '2' } } },
      nose: { signs: { pores: { grade: '3' }, oiliness: { grade: '3' } } },
      cheek_image_left: { signs: { pores: { grade: '2' }, redness: { grade: '3', features: ['diffuse'] } } },
      cheek_image_right: { signs: { spots_pigmentation: { grade: '2' } } },
      chin: { signs: { breakouts: { grade: '2' } } },
    }),
  }
}

const message = (text: string | null, stop = 'end_turn') => ({
  json: {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: [{ type: 'thinking', thinking: '', signature: 'sig' }, ...(text === null ? [] : [{ type: 'text', text }])],
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 3412, output_tokens: 512, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  },
})

async function photo() {
  const w = 900
  const h = 1200
  const noise = Buffer.alloc(w * h * 3)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.max(0, Math.min(255, 128 + ((i * 7919) % 61) - 30))
  return sharp(noise, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer()
}

const tri = (x: number, y: number): [number, number][] => [[x, y], [x + 0.1, y], [x + 0.05, y + 0.1]]
const capture: CaptureReport = {
  source: 'camera',
  faces: 1,
  checks: { centred: true, lighting: true, sharp: true, straight: true, eyesOpen: true, unobstructed: true },
  measures: { brightness: 128, sharpness: 300, yaw: 2, pitch: -3, roll: 1, faceWidth: 0.45 },
  // The person's left cheek is on the right of the photo.
  zones: {
    forehead: [tri(0.4, 0.25)],
    nose: [tri(0.45, 0.45)],
    under_eyes: [tri(0.35, 0.4), tri(0.55, 0.4)],
    left_cheek: [tri(0.62, 0.5)],
    right_cheek: [tri(0.28, 0.5)],
  },
}

async function usage(customerId: string) {
  const { data } = await admin.from('ai_usage').select('*').eq('customer_id', customerId).order('created_at')
  return data ?? []
}

async function saved(customerId: string) {
  const { count } = await admin.from('skin_assessments').select('id', { count: 'exact', head: true }).eq('customer_id', customerId)
  return count
}

describe('Claude engine: AI observations, monthly limit and spending cap', () => {
  beforeAll(async () => {
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
    process.env.ANTHROPIC_API_KEY = 'test-key-not-real'
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  beforeEach(() => {
    requests.length = 0
    reply = () => message(JSON.stringify(toWire(answer())))
  })
  afterAll(async () => {
    await admin.from('retention_settings').update({ value: 5 }).eq('key', 'monthly_ai_scan_limit')
    await admin.from('retention_settings').update({ value: 500 }).eq('key', 'monthly_ai_budget_cents')
    server.close()
  })

  it('saves levels, never scores, and records what the call cost', async () => {
    const c = await registeredCustomer('ai-ok', { p_full_name: 'Siti Privacy Check', p_age_years: 29 })
    const outcome = await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return

    // What was sent: one smaller face crop with no metadata, and nothing about the person.
    expect(requests).toHaveLength(1)
    const { body, key, path } = requests[0]
    expect(path).toBe('/v1/messages')
    expect(key).toBe('Bearer test-key-not-real')
    expect(body.model).toBe('claude-haiku-5-5')
    expect(body.thinking).toEqual({ type: 'adaptive' })
    expect(body.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } })
    expect(body.fallbacks).toBeUndefined()
    const sent = JSON.stringify(body, (k, v) => (k === 'data' ? '[photo]' : v))
    expect(sent).not.toMatch(/Siti|Privacy Check|\b29\b|example\.com|\+60|AEVOR[AO]-\d/)
    const content = (body.messages as { content: { type: string; source?: { data: string; media_type: string } }[] }[])[0].content
    const image = Buffer.from(content.find((x) => x.type === 'image')!.source!.data, 'base64')
    const meta = await sharp(image).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.exif).toBeUndefined()
    expect(meta.width! <= 1120 && meta.height! <= 1400).toBe(true)
    expect(meta.width! < 900).toBe(true)

    const { data: a } = await admin.from('skin_assessments').select('*').eq('id', outcome.id).single()
    expect(a.provider).toBe('claude')
    expect(a.provider_model_version).toBe('claude-haiku-5-5')
    expect(a.is_demo).toBe(false)
    expect(a.overall_score).toBeNull()
    expect(a.provider_result.photo.lighting).toBe('uneven')
    expect(a.provider_result.request_id).toBe('req_test_1')

    const { data: metrics } = await admin.from('skin_metrics').select('metric_key, zone, score, category').eq('assessment_id', outcome.id)
    expect(metrics!.every((m) => m.score === null && ['few', 'some', 'more'].includes(m.category))).toBe(true)
    const whole = metrics!.filter((m) => m.zone === 'whole')
    expect(whole).toHaveLength(9)
    expect(whole.some((m) => m.metric_key === 'dark_circles')).toBe(false)
    expect(metrics!.find((m) => m.zone === 'right_cheek' && m.metric_key === 'redness')?.category).toBe('more')
    expect(metrics!.find((m) => m.zone === 'left_cheek' && m.metric_key === 'redness')?.category).toBe('few')
    expect(metrics!.some((m) => m.zone === 'chin')).toBe(false)

    // Region findings are kept per region on the customer's own sides, with confidence worked out
    // from the photo (uneven light lowers colour signs like redness).
    const { data: findings } = await admin.from('area_findings').select('area, concern, grade, spread, features, confidence, is_demo, engine').eq('assessment_id', outcome.id)
    expect(findings!.length).toBe(59)
    const at = (area: string, concern: string) => findings!.find((f) => f.area === area && f.concern === concern)
    expect(at('right_cheek', 'redness')).toMatchObject({ grade: 3, spread: 'scattered', features: ['diffuse'], confidence: 'medium', is_demo: false, engine: 'claude' })
    expect(at('left_cheek', 'spots_pigmentation')?.grade).toBe(2)
    expect(at('forehead', 'lines')).toMatchObject({ grade: 2, features: ['horizontal'], confidence: 'high' })
    expect(at('right_under_eye', 'dark_circles')).toMatchObject({ grade: null, confidence: 'low' })
    expect(at('jawline', 'texture')?.grade).toBe(0)

    const [u] = await usage(c.id)
    expect(u).toMatchObject({ source: 'self', model: 'claude-haiku-5-5', outcome: 'ok', input_tokens: 3412, output_tokens: 512, assessment_id: outcome.id })
    expect(Number(u.cost_usd)).toBeCloseTo(0.000597, 6)

    // The PDF report shows AI observations and the note about the light.
    const { loadReportData } = await import('@/lib/report/data')
    const data = await loadReportData(admin, outcome.id)
    expect(data.readings).toBe('levels')
    expect(data.metrics.find((m) => m.key === 'pores')?.reading).toEqual({ level: 'more' })
    expect(data.photoNotes.join(' ')).toMatch(/light was uneven/)
    await issueReport(admin, outcome.id)
    const { data: report } = await admin.from('report_documents').select('id').eq('assessment_id', outcome.id)
    expect(report).toHaveLength(1)

    // Customers can't read usage or costs.
    const own = await c.client.from('ai_usage').select('id')
    expect(own.data ?? []).toHaveLength(0)
  })

  it('stops a client at their monthly limit before any paid call', async () => {
    await admin.from('retention_settings').update({ value: 1 }).eq('key', 'monthly_ai_scan_limit')
    const c = await registeredCustomer('ai-limit')
    expect((await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })).ok).toBe(true)
    const second = await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })
    expect(second).toEqual({ ok: false, reason: 'monthly_limit' })
    expect(requests).toHaveLength(1)
    expect(await saved(c.id)).toBe(1)
    await admin.from('retention_settings').update({ value: 5 }).eq('key', 'monthly_ai_scan_limit')
  })

  it('pauses every AI analysis once the monthly spending cap is reached', async () => {
    await admin.from('retention_settings').update({ value: 0 }).eq('key', 'monthly_ai_budget_cents')
    const c = await registeredCustomer('ai-budget')
    const outcome = await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })
    await admin.from('retention_settings').update({ value: 500 }).eq('key', 'monthly_ai_budget_cents')
    expect(outcome).toEqual({ ok: false, reason: 'ai_paused' })
    expect(requests).toHaveLength(0)
    expect(await saved(c.id)).toBe(0)
  })

  it('saves nothing when the AI sees no real face or declines, but records the cost', async () => {
    const c = await registeredCustomer('ai-unusable')
    reply = () => message(JSON.stringify(toWire(answer({ one_real_face: false }))))
    expect(await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })).toEqual({
      ok: false,
      reason: 'photo_unsuitable',
    })
    reply = () => message(null, 'refusal')
    expect(await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })).toEqual({
      ok: false,
      reason: 'photo_unsuitable',
    })
    expect(await saved(c.id)).toBe(0)
    const files = await admin.storage.from('assessment-images').list(c.id)
    expect(files.data ?? []).toHaveLength(0)
    expect((await usage(c.id)).map((u) => [u.outcome, u.assessment_id])).toEqual([
      ['unusable', null],
      ['refused', null],
    ])
  })

  it('saves nothing when the API is down, and keeps no usage for a call that never ran', async () => {
    const c = await registeredCustomer('ai-down')
    reply = () => ({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'test' } } })
    expect(await recordScan({ customerId: c.id, photo: await photo(), capture }, { engine: claudeEngine })).toEqual({
      ok: false,
      reason: 'engine_unavailable',
    })
    expect(await saved(c.id)).toBe(0)
    expect(await usage(c.id)).toHaveLength(0)
  })

  it('counts clinic photos towards the spending cap only, not the client limit', async () => {
    await admin.from('retention_settings').update({ value: 0 }).eq('key', 'monthly_ai_scan_limit')
    const c = await registeredCustomer('ai-clinic')
    const { data: own } = await admin.rpc('ai_allowance', { p_customer: c.id, p_self: true })
    const { data: clinic } = await admin.rpc('ai_allowance', { p_customer: c.id, p_self: false })
    await admin.from('retention_settings').update({ value: 5 }).eq('key', 'monthly_ai_scan_limit')
    expect([own, clinic]).toEqual(['monthly_limit', null])
    // Only the server can ask.
    const asked = await c.client.rpc('ai_allowance', { p_customer: c.id, p_self: true })
    expect(asked.error).not.toBeNull()
  })

  it('is a metered engine that gives levels', () => {
    const engine: SkinEngine = claudeEngine
    expect([engine.metered, engine.readings, engine.isDemo]).toEqual([true, 'levels', false])
  })
})
