import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { CONSENTS, sharingWording } from '@/lib/notice'
import { removeUnsavedAnalyses } from '@/lib/retention'
import { admin, completeAssessment, newStaff, registeredCustomer, startAssessment, type TestUser } from './helpers'

const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (text: string) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', text]).toString().trim()

const set = async (c: TestUser, type: string, granted: boolean) => {
  const { error } = await c.client.rpc('set_consent', { p_type: type, p_granted: granted, p_notice_version: '1.0-draft' })
  if (error) throw error
}
const history = async (c: TestUser) => (await c.client.from('customer_consents').select('*').order('seq')).data!

async function newClinic(label: string) {
  const code = `C${Math.random().toString(36).slice(2, 9)}`.toUpperCase()
  const { data, error } = await admin.from('clinics').insert({ name: `Klinik ${label} ${code}`, country: 'MY', code }).select('id, name, code').single()
  if (error) throw error
  return { ...data, staff: await newStaff(label, 'clinic_professional', data.id) }
}
const link = (c: TestUser, code: string, p_categories: string[] | null) =>
  c.client.rpc('link_clinic', { p_code: code, p_notice_version: '1.0-draft', p_categories })

/** One finished analysis with a photo, a result, a PDF record and one lifestyle and one health answer. */
async function analysis(c: TestUser) {
  const a = await startAssessment(c.id)
  const path = `${c.id}/${crypto.randomUUID()}.jpg`
  const pdf = `${c.id}/${a.id}/v1.pdf`
  await admin.storage.from('assessment-images').upload(path, Buffer.from([255, 216, 255, 224]), { contentType: 'image/jpeg' })
  await admin.storage.from('reports').upload(pdf, Buffer.from('%PDF-1.4'), { contentType: 'application/pdf' })
  const must = async (q: PromiseLike<{ error: unknown }>) => { const { error } = await q; if (error) throw error }
  await must(admin.from('assessment_images').insert({ assessment_id: a.id, customer_id: c.id, kind: 'capture', storage_path: path, width: 600, height: 800, sha256: 'a'.repeat(64), location_data_removed: true }))
  await must(admin.from('skin_metrics').insert({ assessment_id: a.id, customer_id: c.id, metric_key: 'pores', zone: 'whole', score: 50, provider_label: 'x', engine_version: '1' }))
  await completeAssessment(a.id)
  await must(admin.from('report_documents').insert({ assessment_id: a.id, customer_id: c.id, version: 1, template_version: 't', storage_path: pdf, sha256: 'b'.repeat(64) }))
  return { id: a.id as string, path, pdf }
}
async function answer(c: TestUser, assessment: string, key: string) {
  const { data } = await c.client.from('consultations').insert({ customer_id: c.id, assessment_id: assessment, form_version: 'test-1', started_by: c.id }).select('id').single()
  return c.client.from('consultation_answers').insert({ consultation_id: data!.id, customer_id: c.id, question_key: key, answer: 'yes', is_health: false, answered_by: c.id })
}
/** What someone can read about a customer, by calling the database directly. */
async function sees(who: TestUser, c: TestUser) {
  const n = async (table: string, column = 'customer_id') => ((await who.client.from(table).select('id').eq(column, c.id)).data ?? []).length
  const answers = (await who.client.from('consultation_answers').select('question_key').eq('customer_id', c.id)).data ?? []
  return {
    profile: await n('customer_profiles'), results: await n('skin_assessments'), numbers: await n('skin_metrics'),
    reports: await n('report_documents'), photos: await n('assessment_images'),
    lifestyle: answers.filter((a) => !a.question_key.startsWith('health_')).length,
    health: answers.filter((a) => a.question_key.startsWith('health_')).length,
  }
}
const NOTHING = { profile: 0, results: 0, numbers: 0, reports: 0, photos: 0, lifestyle: 0, health: 0 }

describe('what is recorded', () => {
  it('keeps reading the notice apart from the consents, and the exact wording of each one', async () => {
    const c = await registeredCustomer('rec', { p_consent_report_storage: false, p_consent_marketing: false, p_consent_clinic_sharing: true })
    const rows = await history(c)
    expect(rows.map((r) => [r.consent_type, r.granted])).toEqual([
      ['image_processing', true], ['overseas_transfer', true], ['report_storage', false], ['marketing', false],
    ])
    expect(rows[0]).toMatchObject({ wording: CONSENTS.image_processing.wording, wording_version: '1.0-draft', notice_version: '2026-12-test' })
    const read = (await c.client.from('notice_acknowledgements').select('*')).data!
    expect(read).toHaveLength(1)
    expect(read[0]).toMatchObject({ notice_version: '2026-12-test', customer_id: c.id })
  })

  it('cannot be changed by the customer or by AEVORO, and other customers cannot read it', async () => {
    const [a, b] = [await registeredCustomer('perm'), await registeredCustomer('perm2')]
    await a.client.from('customer_consents').update({ granted: false }).eq('customer_id', a.id)
    expect((await admin.from('customer_consents').update({ wording: 'x' }).eq('customer_id', a.id)).error?.message).toMatch(/permanent/)
    expect((await admin.from('consent_wordings').update({ wording: 'x' }).eq('version', '1.0-draft')).error).not.toBeNull()
    expect((await admin.from('notice_acknowledgements').update({ notice_version: 'x' }).eq('customer_id', a.id)).error).not.toBeNull()
    expect((await a.client.from('customer_consents').insert({ customer_id: a.id, consent_type: 'marketing', granted: true, notice_version: 'x' })).error).not.toBeNull()
    expect((await b.client.from('customer_consents').select('id').eq('customer_id', a.id)).data).toEqual([])
    expect((await b.client.from('notice_acknowledgements').select('id').eq('customer_id', a.id)).data).toEqual([])
    expect((await history(a)).every((r) => r.granted || r.consent_type === 'marketing')).toBe(true)
  })

  it('records each withdrawal with its time, the wording that was agreed to, and what was done', async () => {
    const c = await registeredCustomer('wd', { p_consent_marketing: true })
    const a = await analysis(c)
    await set(c, 'lifestyle_questionnaire', true)
    expect((await answer(c, a.id, 'sleep_hours')).error).toBeNull()
    for (const type of ['lifestyle_questionnaire', 'marketing', 'image_processing', 'report_storage']) await set(c, type, false)
    const withdrawn = (await history(c)).filter((r) => !r.granted)
    expect(withdrawn.map((r) => r.outcome)).toEqual([
      '1 answers deleted', 'Marketing emails stopped', 'New analyses are blocked', '1 saved analyses close in 24 hours and are then deleted',
    ])
    for (const r of withdrawn) {
      expect(r.wording).toBe(CONSENTS[r.consent_type as keyof typeof CONSENTS].wording)
      expect(Math.abs(Date.now() - Date.parse(r.created_at))).toBeLessThan(60_000)
    }
    expect((await sees(c, c)).lifestyle).toBe(0)
  })
})

describe('optional questions', () => {
  it('store lifestyle and health answers only with their own agreement', async () => {
    const c = await registeredCustomer('ls')
    const a = await analysis(c)
    expect((await answer(c, a.id, 'sleep_hours')).error?.message).toMatch(/agreement to the questionnaire/)
    await set(c, 'lifestyle_questionnaire', true)
    expect((await answer(c, a.id, 'sleep_hours')).error).toBeNull()
    expect((await answer(c, a.id, 'health_allergies')).error?.message).toMatch(/consent to health/)
    await set(c, 'health_information', true)
    expect((await answer(c, a.id, 'health_allergies')).error).toBeNull()
    await set(c, 'lifestyle_questionnaire', false)
    expect(await sees(c, c)).toMatchObject({ lifestyle: 0, health: 1 })
  })
})

describe('sharing with a clinic', () => {
  it('needs a named clinic and a choice, never one general permission', async () => {
    const c = await registeredCustomer('sh')
    const k = await newClinic('sh')
    expect((await c.client.rpc('set_consent', { p_type: 'clinic_sharing', p_granted: true, p_notice_version: 'x' })).error?.message).toMatch(/Choose the clinic/)
    expect((await link(c, k.code, null)).error?.message).toMatch(/Choose what/)
    expect((await link(c, k.code, ['everything'])).error?.message).toMatch(/Choose what/)
    expect((await link(c, k.code, ['photos'])).error?.message).toMatch(/together with results/)
    expect((await link(c, k.code, ['reports'])).error).toBeNull()
    expect((await history(c)).at(-1)).toMatchObject({
      consent_type: 'clinic_sharing', granted: true, clinic_name: k.name, shared_categories: ['profile', 'reports'],
      wording: sharingWording(k.name, ['profile', 'reports']),
    })
  })

  it('shows the clinic only what was chosen, and nothing to other clinics or customers', async () => {
    const [c, other] = [await registeredCustomer('gr'), await registeredCustomer('gr2')]
    const [k, k2] = [await newClinic('gr'), await newClinic('gr2')]
    await analysis(c)
    await link(c, k.code, ['reports'])
    const now = await analysis(c)
    for (const type of ['lifestyle_questionnaire', 'health_information']) await set(c, type, true)
    await answer(c, now.id, 'sleep_hours')
    await answer(c, now.id, 'health_allergies')

    expect(await sees(k.staff, c)).toEqual({ profile: 1, results: 1, numbers: 1, reports: 1, photos: 0, lifestyle: 0, health: 0 })
    for (const who of [k2.staff, other]) expect(await sees(who, c)).toEqual(NOTHING)

    await link(c, k.code, ['reports', 'photos', 'lifestyle'])
    expect(await sees(k.staff, c)).toMatchObject({ results: 1, photos: 1, lifestyle: 1, health: 0 })
    await link(c, k.code, ['reports', 'photos', 'lifestyle', 'health', 'history'])
    expect(await sees(k.staff, c)).toEqual({ profile: 1, results: 2, numbers: 2, reports: 2, photos: 2, lifestyle: 1, health: 1 })
    await set(c, 'health_information', false)
    expect((await sees(k.staff, c)).health).toBe(0)
    await link(c, k.code, [])
    expect(await sees(k.staff, c)).toEqual({ ...NOTHING, profile: 1 })
    expect(await sees(c, c)).toMatchObject({ results: 2, photos: 2, lifestyle: 1 })

    await c.client.rpc('unlink_clinic', { p_notice_version: '1.0-draft' })
    expect(await sees(k.staff, c)).toEqual(NOTHING)
    expect((await history(c)).at(-1)).toMatchObject({ granted: false, clinic_name: k.name, outcome: "The clinic's access has ended" })
  })

  it('does not tell a clinic which other clinics or choices the client had', async () => {
    const c = await registeredCustomer('oth', { p_consent_marketing: true })
    const [k, k2] = [await newClinic('oth'), await newClinic('oth2')]
    await link(c, k.code, ['reports'])
    await link(c, k2.code, ['reports'])
    const { data } = await k2.staff.client.from('customer_consents').select('consent_type, clinic_name').eq('customer_id', c.id)
    expect(new Set(data!.map((r) => r.consent_type))).toEqual(new Set(['image_processing', 'overseas_transfer', 'report_storage']))
    expect(await sees(k.staff, c)).toEqual(NOTHING)
  })
})

describe('analyses that are not saved', () => {
  it('stay open for 24 hours, then close, then lose their files and records', async () => {
    const c = await registeredCustomer('tmp', { p_consent_report_storage: false })
    const a = await analysis(c)
    expect(await sees(c, c)).toMatchObject({ results: 1, photos: 1, reports: 1 })
    await removeUnsavedAnalyses(admin)
    expect(await sees(c, c)).toMatchObject({ results: 1 })
    sql(`begin; select set_config('aevoro.deletion_process','on',true); update public.skin_assessments set expires_at = now() - interval '1 second' where id = '${a.id}'; commit`)
    expect(await sees(c, c)).toEqual({ ...NOTHING, profile: 1 })
    expect((await removeUnsavedAnalyses(admin)).removed).toBeGreaterThanOrEqual(1)
    expect(sql(`select count(*) from public.skin_assessments where id = '${a.id}'`)).toBe('0')
    expect(sql(`select count(*) from storage.objects where name in ('${a.path}', '${a.pdf}')`)).toBe('0')
    expect((await admin.from('audit_logs').select('action').eq('target_id', a.id).eq('action', 'unsaved_analysis_deleted')).data).toHaveLength(1)
  })

  it('are kept when the customer agrees to saving in time', async () => {
    const c = await registeredCustomer('keep', { p_consent_report_storage: false })
    const a = await analysis(c)
    await set(c, 'report_storage', true)
    expect((await c.client.from('skin_assessments').select('expires_at').eq('id', a.id).single()).data).toEqual({ expires_at: null })
    expect((await history(c)).at(-1)!.outcome).toBe('1 temporary analyses are now kept')
  })

  it('leave a professional’s own entries, and cannot be used to delete a saved analysis', async () => {
    const c = await registeredCustomer('entry')
    const k = await newClinic('entry')
    await link(c, k.code, ['reports'])
    const a = await analysis(c)
    expect((await admin.rpc('remove_expired_assessment', { p_assessment: a.id })).error?.message).toMatch(/can't be removed/)
    expect((await c.client.rpc('remove_expired_assessment', { p_assessment: a.id })).error).not.toBeNull()
    const note = await k.staff.client.from('consultation_notes').insert({ customer_id: c.id, assessment_id: a.id, author_id: k.staff.id, note: 'Clinic note' }).select('id').single()
    expect(note.error).toBeNull()
    await set(c, 'report_storage', false)
    sql(`begin; select set_config('aevoro.deletion_process','on',true); update public.skin_assessments set expires_at = now() where id = '${a.id}'; commit`)
    await removeUnsavedAnalyses(admin)
    expect((await k.staff.client.from('consultation_notes').select('note').eq('id', note.data!.id)).data).toEqual([{ note: 'Clinic note' }])
    expect(sql(`select provider_result::text || (select count(*) from public.assessment_images where assessment_id = a.id) from public.skin_assessments a where id = '${a.id}'`)).toBe('{}0')
  })
})
