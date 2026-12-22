import { describe, expect, it } from 'vitest'
import { carryOutDeletion } from '@/lib/deletion'
import { admin, anonClient, completeAssessment, DEMO_CLINIC, newStaff, registeredCustomer, startAssessment, type TestUser, EVERYTHING } from './helpers'

const consent = async (u: TestUser, type: string, granted: boolean) => {
  const { error } = await u.client.rpc('set_consent', { p_type: type, p_granted: granted, p_notice_version: 'test' })
  if (error) throw error
}
const linkTo = async (u: TestUser, code: string) => {
  const { error } = await u.client.rpc('link_clinic', { p_code: code, p_notice_version: 'test', p_categories: EVERYTHING })
  if (error) throw error
}
async function otherClinic() {
  const code = `PV${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const { data, error } = await admin.from('clinics').insert({ name: `Clinic ${code}`, country: 'MY', code }).select('id').single()
  if (error) throw error
  return { id: data.id as string, code }
}
async function visit(staff: TestUser, customer: string, notes: string) {
  const { data: type } = await admin.from('treatment_types').select('id').limit(1).single()
  const { error } = await staff.client.rpc('create_treatment_session', {
    p_customer: customer, p_treatment_type: type!.id, p_performed_at: new Date().toISOString(), p_areas: [], p_notes: notes,
  })
  if (error) throw error
}
async function consultation(u: TestUser) {
  const a = await startAssessment(u.id)
  await completeAssessment(a.id)
  const { data, error } = await u.client.from('consultations')
    .insert({ customer_id: u.id, assessment_id: a.id, form_version: 'test-1', started_by: u.id }).select('id').single()
  if (error) throw error
  const answer = (question_key: string, is_health: boolean) => u.client.from('consultation_answers')
    .insert({ consultation_id: data.id, customer_id: u.id, question_key, answer: 'yes', is_health, answered_by: u.id })
  return { assessment: a.id as string, answer }
}
const answersSeenBy = async (u: { client: TestUser['client'] }, customer: string) =>
  ((await u.client.from('consultation_answers').select('question_key').eq('customer_id', customer)).data ?? []).map((r) => r.question_key)

describe('withdrawing health consent', () => {
  it('deletes the health answers at once and keeps the others', async () => {
    const c = await registeredCustomer('hw')
    await consent(c, 'health_information', true)
    await linkTo(c, 'DEMO01')
    const staff = await newStaff('hw', 'clinic_professional', DEMO_CLINIC)
    await consent(c, 'lifestyle_questionnaire', true)
    const { answer } = await consultation(c)
    expect((await answer('health_allergies', true)).error).toBeNull()
    expect((await answer('sleep_hours', false)).error).toBeNull()
    expect((await answersSeenBy(staff, c.id)).sort()).toEqual(['health_allergies', 'sleep_hours'])

    await consent(c, 'health_information', false)
    expect(await answersSeenBy({ client: admin }, c.id)).toEqual(['sleep_hours'])
    expect(await answersSeenBy(staff, c.id)).toEqual(['sleep_hours'])
    const { data: log } = await admin.from('audit_logs').select('detail').eq('customer_code', c.code).eq('action', 'health_answers_deleted')
    expect(log).toEqual([{ detail: { answers: 1 } }])
    expect((await answer('health_allergies', true)).error?.message).toMatch(/consent to health information/)
  })

  it('does not let a health question in under another label', async () => {
    const c = await registeredCustomer('hl')
    const { answer } = await consultation(c)
    expect((await answer('health_pregnancy', false)).error?.message).toMatch(/consent to health information/)
  })

  it('leaves records protected from deletion afterwards', async () => {
    const c = await registeredCustomer('hp')
    await consent(c, 'health_information', true)
    await consent(c, 'health_information', false)
    const { error } = await admin.from('customer_consents').delete().eq('customer_id', c.id)
    expect(error?.message).toMatch(/only be removed through a deletion request/)
  })
})

describe('moving to another clinic', () => {
  it('shows each clinic only what it wrote; the customer sees all of it', async () => {
    const c = await registeredCustomer('mv')
    const one = await newStaff('mv1', 'clinic_professional', DEMO_CLINIC)
    const second = await otherClinic()
    const two = await newStaff('mv2', 'clinic_professional', second.id)
    const { assessment } = await consultation(c)
    await linkTo(c, 'DEMO01')
    await visit(one, c.id, 'note from clinic one')
    for (const r of [
      await one.client.from('consultation_notes').insert({ customer_id: c.id, assessment_id: assessment, author_id: one.id, note: 'private one' }),
      await one.client.from('action_plans').insert({ customer_id: c.id, assessment_id: assessment, items: ['Use sunscreen daily'], suggested_from: 'rules-1', edited_by: one.id }),
      await one.client.from('quotations').insert({ customer_id: c.id, assessment_id: assessment, prepared_by: one.id, currency: 'MYR' }),
    ]) expect(r.error).toBeNull()

    await linkTo(c, second.code)
    await visit(two, c.id, 'note from clinic two')
    const seen = async (u: TestUser, t: string) => (await u.client.from(t).select('*').eq('customer_id', c.id)).data?.length
    expect((await two.client.from('treatment_sessions').select('notes').eq('customer_id', c.id)).data).toEqual([{ notes: 'note from clinic two' }])
    for (const t of ['consultation_notes', 'action_plans', 'quotations']) expect([t, await seen(two, t)]).toEqual([t, 0])
    expect(await seen(one, 'treatment_sessions')).toBe(0)
    expect(await seen(c, 'treatment_sessions')).toBe(2)
    expect(await seen(c, 'action_plans')).toBe(1)
    const boss = await newStaff('mvb', 'super_admin')
    expect(await seen(boss, 'treatment_sessions')).toBe(2)

    await linkTo(c, 'DEMO01')
    for (const t of ['treatment_sessions', 'consultation_notes', 'action_plans', 'quotations']) expect([t, await seen(one, t)]).toEqual([t, 1])
  })
})

describe('deleting an account', () => {
  const put = async (bucket: string, path: string, type: string) => {
    const { error } = await admin.storage.from(bucket).upload(path, Buffer.from([255, 216, 255, 224]), { contentType: type })
    if (error) throw error
  }
  const files = async (id: string) => {
    const n = async (b: string, f: string) => (await admin.storage.from(b).list(f)).data?.length ?? 0
    return [await n('assessment-images', id), await n('reports', id)]
  }
  const ask = async (u: TestUser) => {
    const { data, error } = await u.client.rpc('request_deletion', { p_scope: 'account', p_target: null, p_reason: null })
    if (error) throw error
    return data as string
  }

  it('cuts off the clinic straight away, then leaves no file, record or sign-in', async () => {
    const c = await registeredCustomer('del')
    const keep = await registeredCustomer('keep')
    await linkTo(c, 'DEMO01')
    const staff = await newStaff('del', 'clinic_professional', DEMO_CLINIC)
    const boss = await newStaff('delb', 'super_admin')
    await consultation(c)
    await visit(staff, c.id, 'visit')
    // More files than one page of the storage list.
    await Promise.all(Array.from({ length: 103 }, (_, i) => put('assessment-images', `${c.id}/${i}.jpg`, 'image/jpeg')))
    await put('reports', `${c.id}/a1/report-v1.pdf`, 'application/pdf')
    await put('assessment-images', `${keep.id}/1.jpg`, 'image/jpeg')

    const sees = async () => (await staff.client.from('customers').select('id').eq('id', c.id)).data?.length
    expect(await sees()).toBe(1)
    const request = await ask(c)
    expect(await sees()).toBe(0)

    const open = async () => ((await boss.client.rpc('admin_deletion_requests')).data as { id: string; email: string; due_at: string; requested_at: string }[]).find((r) => r.id === request)
    const row = await open()
    expect(row?.email).toBe(c.email)
    expect(Math.round((+new Date(row!.due_at) - +new Date(row!.requested_at)) / 864e5)).toBe(21)

    await carryOutDeletion(admin, request, boss.id)
    expect(await files(c.id)).toEqual([0, 0])
    for (const t of ['customer_profiles', 'customer_consents', 'skin_assessments', 'consultations', 'treatment_sessions', 'report_documents']) {
      expect([t, (await admin.from(t).select('*').eq('customer_id', c.id)).data?.length]).toEqual([t, 0])
    }
    expect((await admin.auth.admin.getUserById(c.id)).data.user).toBeNull()
    expect(await open()).toBeUndefined()
    await carryOutDeletion(admin, request, boss.id)

    expect(await files(keep.id)).toEqual([1, 0])
    expect((await admin.auth.admin.getUserById(keep.id)).data.user?.email).toBe(keep.email)
  }, 60000)

  it('lists and finishes a deletion that stopped before the sign-in was removed', async () => {
    const c = await registeredCustomer('half')
    const boss = await newStaff('halfb', 'super_admin')
    const request = await ask(c)
    await admin.rpc('execute_deletion', { p_request: request, p_executed_by: boss.id })
    const { data } = await boss.client.rpc('admin_deletion_requests')
    expect(data.find((r: { id: string }) => r.id === request)).toMatchObject({ sign_in_left: true, full_name: null })
    await carryOutDeletion(admin, request, boss.id)
    expect((await admin.auth.admin.getUserById(c.id)).data.user).toBeNull()
  })

  it('keeps the sign-in of a customer who also works in AEVORO', async () => {
    const c = await registeredCustomer('own')
    await admin.from('clinic_users').insert({ id: c.id, role: 'super_admin', full_name: 'Owner' })
    const request = await ask(c)
    await carryOutDeletion(admin, request, c.id)
    expect((await admin.from('customers').select('id').eq('id', c.id)).data).toEqual([])
    expect((await admin.auth.admin.getUserById(c.id)).data.user?.email).toBe(c.email)
  })

  it('shows requests only to the administrator', async () => {
    const c = await registeredCustomer('adm')
    const staff = await newStaff('adm', 'clinic_professional', DEMO_CLINIC)
    for (const client of [c.client, staff.client, anonClient()]) expect((await client.rpc('admin_deletion_requests')).error).not.toBeNull()
  })
})
