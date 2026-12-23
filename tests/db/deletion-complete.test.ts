import { execFileSync } from 'node:child_process'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { carryOutDeletion } from '@/lib/deletion'
import { admin, anonClient, completeAssessment, DEMO_CLINIC, EVERYTHING, newStaff, registeredCustomer, startAssessment } from './helpers'

const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (text: string) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', text], { maxBuffer: 1 << 28 }).toString().trim()

/** Every table in the database, whatever its schema, that still has a row containing the text. */
function tablesHolding(text: string) {
  const tables = sql(`select format('%I.%I', schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog', 'information_schema') order by 1`).split('\n')
  const literal = `'%${text.replaceAll("'", "''")}%'`
  return sql(tables.map((t) => `select '${t}' || ':' || count(*) from ${t} x where x::text ilike ${literal} having count(*) > 0`).join(' union all ')).split('\n').filter(Boolean).sort()
}

async function fullCustomer(label: string, name: string, mobile: string) {
  const c = await registeredCustomer(label, { p_full_name: name, p_mobile: mobile, p_notes: `Note by ${name}`, p_consent_marketing: true })
  const rpc = async (fn: string, args: object) => { const { error } = await c.client.rpc(fn, args); if (error) throw error }
  for (const p_type of ['lifestyle_questionnaire', 'health_information']) await rpc('set_consent', { p_type, p_granted: true, p_notice_version: 't' })
  await rpc('link_clinic', { p_code: 'DEMO01', p_notice_version: 't', p_categories: EVERYTHING })
  const staff = await newStaff(label, 'clinic_professional', DEMO_CLINIC)
  const a = await startAssessment(c.id)
  const must = async (q: PromiseLike<{ error: unknown }>) => { const { error } = await q; if (error) throw error }
  const photo = `${c.id}/${crypto.randomUUID()}.jpg`
  const pdf = `${c.id}/${a.id}/v1.pdf`
  await must(admin.storage.from('assessment-images').upload(photo, Buffer.from([255, 216, 255, 224]), { contentType: 'image/jpeg' }))
  await must(admin.storage.from('reports').upload(pdf, Buffer.from('%PDF-1.4'), { contentType: 'application/pdf' }))
  await must(admin.from('assessment_images').insert({ assessment_id: a.id, customer_id: c.id, kind: 'capture', storage_path: photo, width: 600, height: 800, sha256: 'a'.repeat(64), location_data_removed: true }))
  await must(admin.from('skin_metrics').insert({ assessment_id: a.id, customer_id: c.id, metric_key: 'pores', zone: 'whole', score: 50, provider_label: 'x', engine_version: '1' }))
  await completeAssessment(a.id)
  await must(admin.from('report_documents').insert({ assessment_id: a.id, customer_id: c.id, version: 1, template_version: 't', storage_path: pdf, sha256: 'b'.repeat(64) }))
  await must(admin.from('ai_usage').insert({ customer_id: c.id, source: 'self', model: 'test', outcome: 'ok', input_tokens: 1, output_tokens: 1, cost_usd: 0.001 }))
  const { data: form } = await c.client.from('consultations').insert({ customer_id: c.id, assessment_id: a.id, form_version: 'test-1', started_by: c.id }).select('id').single()
  for (const [question_key, is_health] of [['sleep_hours', false], ['health_allergies', true]] as const) {
    await must(c.client.from('consultation_answers').insert({ consultation_id: form!.id, customer_id: c.id, question_key, answer: 'yes', is_health, answered_by: c.id }))
  }
  await must(staff.client.from('consultation_notes').insert({ customer_id: c.id, assessment_id: a.id, author_id: staff.id, note: `Clinic note about ${name}` }))
  const { data: type } = await admin.from('treatment_types').select('id').limit(1).single()
  await must(staff.client.rpc('create_treatment_session', { p_customer: c.id, p_treatment_type: type!.id, p_performed_at: new Date().toISOString(), p_areas: [], p_notes: `Visit of ${name}` }))
  await must(staff.client.rpc('log_customer_view', { p_customer: c.id, p_page: 'record' }))
  return { ...c, staff, photo, pdf }
}

describe('a complete deletion', () => {
  it('leaves nothing that names the customer anywhere in the database or storage', async () => {
    const mark = crypto.randomUUID().slice(0, 8)
    const name = `Deleted Person ${mark}`
    const mobile = `+60 11-${String(Date.now()).slice(-8)}`
    const c = await fullCustomer('dc', name, mobile)
    const boss = await newStaff('dcb', 'super_admin')
    const before = { id: tablesHolding(c.id), email: tablesHolding(c.email), name: tablesHolding(name) }
    expect(before.id.length).toBeGreaterThan(15)
    expect(before.email.length).toBeGreaterThan(1)
    expect(before.name.length).toBeGreaterThan(3)

    const { data: request } = await c.client.rpc('request_deletion', { p_scope: 'account', p_target: null, p_reason: null })
    // The clinic is cut off from the moment of the request, not from the end of the deletion.
    expect((await c.staff.client.from('customers').select('id').eq('id', c.id)).data).toEqual([])
    await carryOutDeletion(admin, request, boss.id)

    for (const text of [c.email, name, mobile, c.photo, c.pdf]) expect(tablesHolding(text), text).toEqual([])
    const left = { id: tablesHolding(c.id).map((t) => t.split(':')[0]), code: tablesHolding(c.code).map((t) => t.split(':')[0]) }
    // What is kept on purpose: the deletion record, the security log and the proof of consent.
    expect(left.id).toEqual(['public.audit_logs', 'public.deletion_requests'])
    expect(left.code).toEqual(['public.audit_logs', 'public.consent_evidence', 'public.deletion_requests'])
    const log = sql(`select coalesce(string_agg(detail::text, ' '), '') from public.audit_logs where customer_code = '${c.code}'`)
    expect(log).not.toMatch(/sleep|allerg|note about|visit of/i)
    for (const [bucket, path] of [['assessment-images', c.photo], ['reports', c.pdf]]) {
      expect((await admin.storage.from(bucket).download(path)).error).not.toBeNull()
      expect((await admin.storage.from(bucket).list(c.id)).data).toEqual([])
    }
    // An access token issued before the deletion opens nothing, and the password no longer works.
    expect((await c.client.from('customers').select('id')).data ?? []).toEqual([])
    expect((await anonClient().auth.signInWithPassword({ email: c.email, password: 'Test-password-123' })).error).not.toBeNull()
    console.log('LOCATIONS BEFORE', JSON.stringify(before.id), '\nKEPT', JSON.stringify(left))
  })

  it('stops with everything still listed when storage fails, and finishes on the next try', async () => {
    const c = await fullCustomer('df', `Failing ${crypto.randomUUID().slice(0, 8)}`, '+60 12-345 0000')
    const boss = await newStaff('dfb', 'super_admin')
    const { data: request } = await c.client.rpc('request_deletion', { p_scope: 'account', p_target: null, p_reason: null })
    const broken = new Proxy(admin, {
      get(target, key) {
        if (key !== 'storage') return Reflect.get(target, key).bind?.(target) ?? Reflect.get(target, key)
        return { from: (bucket: string) => ({
          list: (...args: [string, object]) => target.storage.from(bucket).list(...args),
          remove: async () => ({ data: null, error: { message: 'storage is down' } }),
        }) }
      },
    }) as SupabaseClient
    await expect(carryOutDeletion(broken, request, boss.id)).rejects.toThrow(/storage is down/)
    expect((await admin.from('customers').select('status').eq('id', c.id).single()).data).toEqual({ status: 'deletion_pending' })
    const { data: open } = await boss.client.rpc('admin_deletion_requests')
    expect((open as { id: string }[]).map((r) => r.id)).toContain(request)

    await carryOutDeletion(admin, request, boss.id)
    expect((await admin.from('customers').select('id').eq('id', c.id)).data).toEqual([])
    expect((await admin.storage.from('assessment-images').list(c.id)).data).toEqual([])
    // A third call changes nothing and does not fail.
    await carryOutDeletion(admin, request, boss.id)
  })
})
