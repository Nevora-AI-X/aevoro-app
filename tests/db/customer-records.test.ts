import { beforeAll, describe, expect, it } from 'vitest'
import {
  DEMO_CLINIC,
  admin,
  anonClient,
  completeAssessment,
  latestProfile,
  newStaff,
  newUser,
  registeredCustomer,
  registration,
  startAssessment,
} from './helpers'

// Phase 1 gate: the eight customer record rules hold in the database itself.

describe('Rule 1: every customer gets a unique AEVORO Customer ID', () => {
  it('issues an ID in the AEVORO-000000 format on registration', async () => {
    const c = await registeredCustomer('id-format')
    expect(c.code).toMatch(/^AEVORO-\d{6}$/)
    const { data } = await c.client.from('customers').select('customer_code').single()
    expect(data?.customer_code).toBe(c.code)
  })

  it('never issues the same ID twice', async () => {
    const a = await registeredCustomer('id-a')
    const b = await registeredCustomer('id-b')
    expect(a.code).not.toBe(b.code)
    expect(Number(b.code.slice(7))).toBeGreaterThan(Number(a.code.slice(7)))
  })

  it('refuses a second registration for the same account', async () => {
    const c = await registeredCustomer('id-twice')
    const { error } = await c.client.rpc('register_customer', registration())
    expect(error?.message).toMatch(/already registered/)
  })
})

describe('Registration rules', () => {
  it('requires the notice, photo processing and overseas transfer, and nothing optional', async () => {
    for (const missing of ['p_consent_privacy', 'p_consent_image_processing', 'p_consent_overseas_transfer']) {
      const u = await newUser('consent')
      const { error } = await u.client.rpc('register_customer', registration({ [missing]: false }))
      expect(error?.message).toMatch(/are required/)
    }
    const minimal = await newUser('minimal')
    expect((await minimal.client.rpc('register_customer', registration({ p_consent_report_storage: false }))).error).toBeNull()
  })

  it('requires age, and age must be 18 or over', async () => {
    const u = await newUser('age')
    const under = await u.client.rpc('register_customer', registration({ p_age_years: 17 }))
    expect(under.error).not.toBeNull()
    const missing = await u.client.rpc('register_customer', registration({ p_age_years: null }))
    expect(missing.error).not.toBeNull()
  })

  it('stores marketing consent separately and off unless chosen', async () => {
    const c = await registeredCustomer('marketing')
    const { data } = await c.client.from('current_consents').select('consent_type, granted')
    const byType = Object.fromEntries((data ?? []).map((r) => [r.consent_type, r.granted]))
    expect(byType).toEqual({
      image_processing: true,
      report_storage: true,
      overseas_transfer: true,
      marketing: false,
    })
  })

  it('does not let anonymous visitors register or read anything', async () => {
    const anon = anonClient()
    const reg = await anon.rpc('register_customer', registration())
    expect(reg.error).not.toBeNull()
    const read = await anon.from('customers').select('*')
    expect(read.error?.code).toBe('42501')
  })
})

describe('Rule 5: customers can only reach their own records', () => {
  let a: Awaited<ReturnType<typeof registeredCustomer>>
  let b: Awaited<ReturnType<typeof registeredCustomer>>

  beforeAll(async () => {
    a = await registeredCustomer('iso-a')
    b = await registeredCustomer('iso-b')
    const assessment = await startAssessment(a.id)
    await completeAssessment(assessment.id)
  })

  it.each([
    'customers',
    'customer_profiles',
    'customer_consents',
    'skin_assessments',
    'deletion_requests',
  ])("customer B sees none of customer A's rows in %s", async (table) => {
    const { data, error } = await b.client.from(table).select('*').eq(table === 'customers' ? 'id' : 'customer_id', a.id)
    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('customer A sees their own assessment', async () => {
    const { data } = await a.client.from('skin_assessments').select('id')
    expect(data).toHaveLength(1)
  })

  it('customers cannot write to tables directly', async () => {
    const profile = await latestProfile(a.id)
    const insert = await a.client.from('skin_assessments').insert({
      customer_id: a.id,
      profile_id: profile.id,
      age_at_assessment: 30,
      provider: 'demo',
      provider_model_version: 'x',
      is_demo: true,
    })
    expect(insert.error?.code).toBe('42501')
    const update = await a.client.from('customer_profiles').update({ age_years: 20 }).eq('customer_id', a.id)
    expect(update.error?.code).toBe('42501')
    const del = await a.client.from('customer_consents').delete().eq('customer_id', a.id)
    expect(del.error?.code).toBe('42501')
  })

  it('customers cannot read the audit log or run deletions', async () => {
    const logs = await a.client.from('audit_logs').select('*')
    expect(logs.data).toEqual([])
    const run = await a.client.rpc('execute_deletion', { p_request: crypto.randomUUID() })
    expect(run.error).not.toBeNull()
  })
})

describe('Rules 2 and 3: assessments are permanent and keep the age at assessment', () => {
  it('numbers each assessment and gives it a report number', async () => {
    const c = await registeredCustomer('numbering')
    const first = await startAssessment(c.id)
    const second = await startAssessment(c.id)
    expect(first.assessment_number).toBe(1)
    expect(second.assessment_number).toBe(2)
    expect(first.report_number).toMatch(/^AEVORO-R-\d{4}-\d{6}$/)
    expect(first.report_number).not.toBe(second.report_number)
    expect(first.age_at_assessment).toBe(34)
    expect(first.full_name_at_assessment).toBe('Test Customer')
  })

  it('a completed assessment can never be changed, even by the server', async () => {
    const c = await registeredCustomer('frozen')
    const started = await startAssessment(c.id)
    const done = await completeAssessment(started.id, 70)
    expect(done.status).toBe('completed')
    expect(done.completed_at).not.toBeNull()

    const edit = await admin.from('skin_assessments').update({ overall_score: 99 }).eq('id', started.id)
    expect(edit.error?.message).toMatch(/can never be changed/)
    const reopen = await admin.from('skin_assessments').update({ status: 'pending' }).eq('id', started.id)
    expect(reopen.error).not.toBeNull()
  })

  it('a pending assessment cannot have its age or customer changed', async () => {
    const c = await registeredCustomer('pending-age')
    const started = await startAssessment(c.id)
    const edit = await admin
      .from('skin_assessments')
      .update({ age_at_assessment: 50, status: 'completed', provider_result: {} })
      .eq('id', started.id)
    expect(edit.error?.message).toMatch(/Only the result/)
  })

  it('assessments cannot be deleted outside the deletion process, even by the server', async () => {
    const c = await registeredCustomer('nodelete')
    const started = await startAssessment(c.id)
    await completeAssessment(started.id)
    const del = await admin.from('skin_assessments').delete().eq('id', started.id)
    expect(del.error?.message).toMatch(/deletion request/)
    const still = await admin.from('skin_assessments').select('id').eq('id', started.id)
    expect(still.data).toHaveLength(1)
  })

  it('removing the login account directly is blocked while records exist', async () => {
    const c = await registeredCustomer('auth-delete')
    const started = await startAssessment(c.id)
    await completeAssessment(started.id)
    const { error } = await admin.auth.admin.deleteUser(c.id)
    expect(error).not.toBeNull()
    const still = await admin.from('customers').select('id').eq('id', c.id)
    expect(still.data).toHaveLength(1)
  })
})

describe('Rule 7: profile edits never change history', () => {
  it('an edit creates a new version and old assessments keep the old name and age', async () => {
    const c = await registeredCustomer('versions')
    const before = await startAssessment(c.id)
    await completeAssessment(before.id)

    const { data: version, error } = await c.client.rpc('update_profile', {
      p_full_name: 'Test Customer Renamed',
      p_age_years: 35,
      p_mobile: '+60 12-000 0000',
      p_country: 'SG',
      p_main_concerns: ['lines'],
    })
    expect(error).toBeNull()
    expect(version).toBe(2)

    const { data: versions } = await c.client
      .from('customer_profiles')
      .select('version, full_name, age_years, country')
      .order('version')
    expect(versions).toEqual([
      { version: 1, full_name: 'Test Customer', age_years: 34, country: 'MY' },
      { version: 2, full_name: 'Test Customer Renamed', age_years: 35, country: 'SG' },
    ])

    const { data: old } = await c.client
      .from('skin_assessments')
      .select('age_at_assessment, full_name_at_assessment')
      .eq('id', before.id)
      .single()
    expect(old).toEqual({ age_at_assessment: 34, full_name_at_assessment: 'Test Customer' })

    const after = await startAssessment(c.id)
    expect(after.age_at_assessment).toBe(35)
    expect(after.full_name_at_assessment).toBe('Test Customer Renamed')
  })

  it('profile versions can never be edited, even by the server', async () => {
    const c = await registeredCustomer('profile-frozen')
    const { error } = await admin.from('customer_profiles').update({ age_years: 99 }).eq('customer_id', c.id)
    expect(error?.message).toMatch(/permanent/)
  })
})

describe('Rule 6: stored measurements are permanent and honest', () => {
  it('accepts supported measurements and refuses hydration, firmness and similar', async () => {
    const c = await registeredCustomer('metrics')
    const started = await startAssessment(c.id)
    const base = { assessment_id: started.id, customer_id: c.id, provider_label: 'pore', engine_version: 'demo-1' }

    const ok = await admin.from('skin_metrics').insert({ ...base, metric_key: 'pores', zone: 'nose', score: 61.5 })
    expect(ok.error).toBeNull()
    for (const claim of ['hydration', 'moisture', 'firmness', 'collagen']) {
      const bad = await admin.from('skin_metrics').insert({ ...base, metric_key: claim, score: 50 })
      expect(bad.error).not.toBeNull()
    }
    const edit = await admin.from('skin_metrics').update({ score: 99 }).eq('assessment_id', started.id)
    expect(edit.error?.message).toMatch(/permanent/)
  })

  it("refuses a measurement filed under another customer's assessment", async () => {
    const a = await registeredCustomer('metric-a')
    const b = await registeredCustomer('metric-b')
    const started = await startAssessment(a.id)
    const { error } = await admin.from('skin_metrics').insert({
      assessment_id: started.id,
      customer_id: b.id,
      metric_key: 'redness',
      score: 40,
      provider_label: 'redness',
      engine_version: 'demo-1',
    })
    expect(error?.message).toMatch(/same customer/)
  })
})

describe('Clinic access follows consent', () => {
  it('a clinic professional sees a customer only with clinic-sharing consent', async () => {
    const otherClinic = await admin.from('clinics').insert({ name: 'Other Test Clinic' }).select().single()
    const pro = await newStaff('pro', 'clinic_professional', DEMO_CLINIC)
    const outsider = await newStaff('outsider', 'clinic_professional', otherClinic.data!.id)
    const c = await registeredCustomer('clinic-customer')
    await admin.from('customers').update({ clinic_id: DEMO_CLINIC }).eq('id', c.id)

    let seen = await pro.client.from('customers').select('id').eq('id', c.id)
    expect(seen.data).toEqual([])

    const consent = await c.client.rpc('link_clinic', { p_code: 'DEMO01', p_notice_version: '2026-12-test', p_categories: ['reports'] })
    expect(consent.error).toBeNull()

    seen = await pro.client.from('customers').select('id').eq('id', c.id)
    expect(seen.data).toHaveLength(1)
    const elsewhere = await outsider.client.from('customers').select('id').eq('id', c.id)
    expect(elsewhere.data).toEqual([])

    const note = await pro.client
      .from('consultation_notes')
      .insert({ customer_id: c.id, author_id: pro.id, note: 'Discussed results in clinic.' })
    expect(note.error).toBeNull()

    await c.client.rpc('set_consent', { p_type: 'clinic_sharing', p_granted: false, p_notice_version: '2026-12-test' })
    seen = await pro.client.from('customers').select('id').eq('id', c.id)
    expect(seen.data).toEqual([])
  })

  it('customers cannot change the required consents or grant AI training here', async () => {
    const c = await registeredCustomer('consent-limits')
    for (const type of ['privacy_notice', 'overseas_transfer', 'ai_training']) {
      const { error } = await c.client.rpc('set_consent', { p_type: type, p_granted: true, p_notice_version: 'x' })
      expect(error?.message).toMatch(/cannot be changed here/)
    }
  })

  it('a super admin sees the audit trail; a customer does not', async () => {
    const boss = await newStaff('boss', 'super_admin')
    const c = await registeredCustomer('audited')
    const { data } = await boss.client.from('audit_logs').select('action, target_table, customer_code').eq('customer_code', c.code)
    const tables = (data ?? []).map((r) => r.target_table)
    expect(tables).toEqual(expect.arrayContaining(['customers', 'customer_profiles', 'customer_consents']))
  })
})

describe('Rule 8: deletion runs only through a request', () => {
  it('deletes the whole account, keeps a tombstone, and never reuses the ID', async () => {
    const c = await registeredCustomer('delete-me')
    const started = await startAssessment(c.id)
    const metric = await admin.from('skin_metrics').insert({
      assessment_id: started.id,
      customer_id: c.id,
      metric_key: 'texture',
      score: 55,
      provider_label: 'texture',
      engine_version: 'demo-1',
    })
    expect(metric.error).toBeNull()
    await completeAssessment(started.id)

    const { data: requestId, error } = await c.client.rpc('request_deletion', { p_scope: 'account' })
    expect(error).toBeNull()
    const pending = await c.client.from('customers').select('status').single()
    expect(pending.data?.status).toBe('deletion_pending')

    const run = await admin.rpc('execute_deletion', { p_request: requestId })
    expect(run.error).toBeNull()

    for (const table of ['customer_profiles', 'customer_consents', 'skin_assessments', 'skin_metrics']) {
      const { data } = await admin.from(table).select('id').eq('customer_id', c.id)
      expect(data, table).toEqual([])
    }
    const req = await admin.from('deletion_requests').select('status, customer_id, customer_code').eq('id', requestId).single()
    expect(req.data).toEqual({ status: 'executed', customer_id: null, customer_code: c.code })
    const tomb = await admin.from('audit_logs').select('action').eq('customer_code', c.code).eq('action', 'deletion_executed')
    expect(tomb.data).toHaveLength(1)

    const removeLogin = await admin.auth.admin.deleteUser(c.id)
    expect(removeLogin.error).toBeNull()

    const next = await registeredCustomer('after-delete')
    expect(Number(next.code.slice(7))).toBeGreaterThan(Number(c.code.slice(7)))
  })

  it('a request cannot be run twice', async () => {
    const c = await registeredCustomer('delete-twice')
    const { data: requestId } = await c.client.rpc('request_deletion', { p_scope: 'account' })
    await admin.rpc('execute_deletion', { p_request: requestId })
    const again = await admin.rpc('execute_deletion', { p_request: requestId })
    expect(again.error?.message).toMatch(/already executed/)
  })
})
