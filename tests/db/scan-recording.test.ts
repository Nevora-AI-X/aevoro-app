import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import type { CaptureReport } from '@/lib/assessments/capture'
import { preparePhoto, recordScan } from '@/lib/assessments/record'
import { demoEngine } from '@/lib/engines/demo'
import { EngineUnavailableError, type SkinEngine } from '@/lib/engines/types'
import { admin, latestProfile, registeredCustomer } from './helpers'

/** A plain test photo carrying a GPS location in its EXIF, like a phone photo would. */
async function phonePhoto(level = 128) {
  const w = 900
  const h = 1200
  const noise = Buffer.alloc(w * h * 3)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.max(0, Math.min(255, level + ((i * 7919) % 61) - 30))
  return sharp(noise, { raw: { width: w, height: h, channels: 3 } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestPhone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '3/1 8/1 0/1' } })
    .toBuffer()
}

const tri = (x: number, y: number): [number, number][] => [[x, y], [x + 0.1, y], [x + 0.05, y + 0.1]]
const capture: CaptureReport = {
  source: 'camera',
  faces: 1,
  checks: { centred: true, lighting: true, sharp: true, straight: true, eyesOpen: true, unobstructed: true },
  measures: { brightness: 128, sharpness: 300, yaw: 2, pitch: -3, roll: 1, faceWidth: 0.45 },
  zones: { forehead: [tri(0.4, 0.2)], nose: [tri(0.45, 0.45)], under_eyes: [tri(0.35, 0.4), tri(0.55, 0.4)] },
}

async function counts(customerId: string) {
  const [a, m, i] = await Promise.all(
    ['skin_assessments', 'skin_metrics', 'assessment_images'].map((t) =>
      admin.from(t).select('id', { count: 'exact', head: true }).eq('customer_id', customerId),
    ),
  )
  const files = await admin.storage.from('assessment-images').list(customerId)
  return { assessments: a.count, metrics: m.count, images: i.count, files: files.data?.length ?? 0 }
}

const nothing = { assessments: 0, metrics: 0, images: 0, files: 0 }

describe('Phase 2: one scan becomes one complete assessment, or nothing', () => {
  afterAll(async () => {
    await admin.from('retention_settings').update({ value: 20 }).eq('key', 'daily_scan_limit')
  })

  it('removes location and all other metadata from the photo', async () => {
    const original = await phonePhoto()
    expect((await sharp(original).metadata()).exif).toBeDefined()
    const prepared = await preparePhoto(original)
    expect((await sharp(prepared.data).metadata()).exif).toBeUndefined()
    expect(prepared.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('records a complete DEMO DATA assessment with the age at the time', async () => {
    const c = await registeredCustomer('scan-ok', { p_age_years: 41 })
    const outcome = await recordScan({ customerId: c.id, photo: await phonePhoto(), capture })
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return

    const { data: a } = await c.client.from('skin_assessments').select('*').eq('id', outcome.id).single()
    expect(a.status).toBe('completed')
    expect(a.is_demo).toBe(true)
    expect(a.provider).toBe('demo')
    expect(a.age_at_assessment).toBe(41)
    expect(a.overall_score).toBeNull()
    expect(a.capture_quality.location_data_removed).toBe(true)

    const { data: metrics } = await c.client.from('skin_metrics').select('metric_key, zone').eq('assessment_id', outcome.id)
    expect(metrics!.length).toBeGreaterThanOrEqual(demoEngine.supportedMetrics.length)
    expect(metrics!.every((m) => demoEngine.supportedMetrics.includes(m.metric_key))).toBe(true)
    const { data: regions } = await c.client.from('facial_analysis_regions').select('zone').eq('assessment_id', outcome.id)
    expect(regions!.map((r) => r.zone).sort()).toEqual(['forehead', 'nose', 'under_eyes'])

    const { data: image } = await c.client.from('assessment_images').select('storage_path').eq('assessment_id', outcome.id).single()
    const stored = await admin.storage.from('assessment-images').download(image!.storage_path)
    const meta = await sharp(Buffer.from(await stored.data!.arrayBuffer())).metadata()
    expect(meta.exif).toBeUndefined()

    // The customer can't fetch the photo directly; only the server hands out short links.
    const direct = await c.client.storage.from('assessment-images').download(image!.storage_path)
    expect(direct.error).not.toBeNull()
  })

  it('saves nothing when the engine is down', async () => {
    const c = await registeredCustomer('scan-down')
    const down: SkinEngine = { ...demoEngine, analyze: async () => { throw new EngineUnavailableError() } }
    const outcome = await recordScan({ customerId: c.id, photo: await phonePhoto(), capture }, { engine: down })
    expect(outcome).toEqual({ ok: false, reason: 'engine_unavailable' })
    expect(await counts(c.id)).toEqual(nothing)
  })

  it('saves nothing, and removes the stored photo, when the database refuses the scan', async () => {
    const c = await registeredCustomer('scan-limit')
    await admin.from('retention_settings').update({ value: 0 }).eq('key', 'daily_scan_limit')
    const outcome = await recordScan({ customerId: c.id, photo: await phonePhoto(), capture })
    await admin.from('retention_settings').update({ value: 20 }).eq('key', 'daily_scan_limit')
    expect(outcome).toEqual({ ok: false, reason: 'limit' })
    expect(await counts(c.id)).toEqual(nothing)
  })

  it('never stores a measurement the engine does not support, or one a photo cannot show', async () => {
    const c = await registeredCustomer('scan-hidden')
    const sneaky: SkinEngine = {
      ...demoEngine,
      supportedMetrics: ['pores', 'redness'],
      analyze: async () => ({
        overall: null,
        regions: [],
        raw: {},
        metrics: [
          { key: 'pores', score: 70, providerLabel: 'pores' },
          { key: 'redness', score: 60, providerLabel: 'redness' },
          { key: 'lines', score: 50, providerLabel: 'lines' },
          { key: 'skin_age', estimate: 30, providerLabel: 'age' },
          { key: 'hydration' as never, score: 80, providerLabel: 'moisture' },
        ],
      }),
    }
    const outcome = await recordScan({ customerId: c.id, photo: await phonePhoto(), capture }, { engine: sneaky })
    expect(outcome.ok).toBe(true)
    const { data } = await admin.from('skin_metrics').select('metric_key').eq('customer_id', c.id)
    expect(data!.map((m) => m.metric_key).sort()).toEqual(['pores', 'redness'])
  })

  it('refuses scans without photo consent, and very dark photos, before calling the engine', async () => {
    let called = false
    const spy: SkinEngine = { ...demoEngine, analyze: async (i, s) => { called = true; return demoEngine.analyze(i, s) } }

    const c = await registeredCustomer('scan-consent')
    await c.client.rpc('set_consent', { p_type: 'image_processing', p_granted: false, p_notice_version: 't' })
    expect(await recordScan({ customerId: c.id, photo: await phonePhoto(), capture }, { engine: spy })).toEqual({ ok: false, reason: 'no_consent' })

    const d = await registeredCustomer('scan-dark')
    expect(await recordScan({ customerId: d.id, photo: await phonePhoto(12), capture }, { engine: spy })).toEqual({ ok: false, reason: 'too_dark' })
    expect(await recordScan({ customerId: d.id, photo: Buffer.from('not a photo'), capture }, { engine: spy })).toEqual({ ok: false, reason: 'bad_image' })
    expect(called).toBe(false)
    expect(await counts(c.id)).toEqual(nothing)
    expect(await counts(d.id)).toEqual(nothing)
  })

  it('locks a completed assessment against added results', async () => {
    const c = await registeredCustomer('scan-locked')
    const outcome = await recordScan({ customerId: c.id, photo: await phonePhoto(), capture })
    if (!outcome.ok) throw new Error(outcome.reason)
    const { error } = await admin.from('skin_metrics').insert({
      assessment_id: outcome.id,
      customer_id: c.id,
      metric_key: 'texture',
      zone: 'chin',
      score: 99,
      provider_label: 'late',
      engine_version: 'demo-1',
    })
    expect(error?.message).toMatch(/being recorded/)
    const profile = await latestProfile(c.id)
    expect(profile.version).toBe(1)
  })
})

describe('Phase 3: one PDF report per assessment, never changed', () => {
  it('issues exactly one PDF, and editing the profile leaves it byte for byte the same', async () => {
    const { issueReport, readReport } = await import('@/lib/report/issue')
    const { loadReportData } = await import('@/lib/report/data')
    const c = await registeredCustomer('report', { p_full_name: 'Aisyah Rahman', p_age_years: 34 })
    const outcome = await recordScan({ customerId: c.id, photo: await phonePhoto(), capture })
    if (!outcome.ok) throw new Error(outcome.reason)

    // Issued with the scan; asking again (even twice at once) returns the same single report.
    const [r1, r2] = await Promise.all([issueReport(admin, outcome.id), issueReport(admin, outcome.id)])
    expect(r1!.id).toBe(r2!.id)
    const { data: rows } = await admin.from('report_documents').select('id, version').eq('assessment_id', outcome.id)
    expect(rows).toHaveLength(1)
    const files = await admin.storage.from('reports').list(`${c.id}/${outcome.id}`)
    expect(files.data).toHaveLength(1)

    const before = await readReport(admin, r1!)
    expect(before.subarray(0, 5).toString()).toBe('%PDF-')

    await c.client.rpc('update_profile', {
      p_full_name: 'Aisyah binti Rahman', p_age_years: 35, p_mobile: '+60 12-345 6789', p_country: 'MY', p_main_concerns: ['lines'],
    })
    const again = await issueReport(admin, outcome.id)
    const after = await readReport(admin, again!)
    expect(after.equals(before)).toBe(true)

    // Even rebuilt from scratch, the report data still comes from the day of the scan.
    const data = await loadReportData(admin, outcome.id)
    expect(data.fullName).toBe('Aisyah Rahman')
    expect(data.age).toBe(34)
    expect(data.mainConcerns).toEqual(['pores', 'redness'])

    // The stored PDF can't be replaced or deleted outside the deletion process.
    const edit = await admin.from('report_documents').update({ sha256: '0'.repeat(64) }).eq('id', r1!.id)
    expect(edit.error).not.toBeNull()
    // Customers can't fetch report files directly.
    const direct = await c.client.storage.from('reports').download(r1!.storage_path)
    expect(direct.error).not.toBeNull()
  })

  it('refuses a report for an assessment that is not complete', async () => {
    const c = await registeredCustomer('report-pending')
    const profile = await latestProfile(c.id)
    const { data: a } = await admin.from('skin_assessments').insert({
      customer_id: c.id, profile_id: profile.id, age_at_assessment: 34, provider: 'demo',
      provider_model_version: 'demo-1', is_demo: true,
    }).select().single()
    const { error } = await admin.from('report_documents').insert({
      assessment_id: a!.id, customer_id: c.id, version: 1, storage_path: `${c.id}/x.pdf`, sha256: 'a'.repeat(64), template_version: 't',
    })
    expect(error?.message).toMatch(/completed assessments/)
  })
})
