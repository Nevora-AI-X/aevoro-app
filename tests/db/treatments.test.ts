import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { admin, DEMO_CLINIC, enableTwoStep, newStaff, registeredCustomer, EVERYTHING } from './helpers'

const NOTICE = '2026-12-test'

async function vyraId() {
  const { data } = await admin.from('treatment_types').select('id, name').order('sort_order')
  return { vyra: data!.find((t) => t.name === 'VYRA')!.id as string, other: data!.find((t) => t.name !== 'VYRA')!.id as string }
}

/** A customer who linked the demo clinic with its code, which also turns on clinic sharing. */
async function linkedCustomer(label: string) {
  const c = await registeredCustomer(label)
  const { data, error } = await c.client.rpc('link_clinic', { p_code: 'demo01', p_notice_version: NOTICE, p_categories: EVERYTHING })
  expect(error).toBeNull()
  expect(data).toBe('AEVORO Demo Clinic')
  return c
}

/** What the server sends after a clinic photo passed its checks and the engine ran. */
function clinicScan(staffId: string, sessionId: string, customerId: string, timing: string) {
  return {
    p_staff: staffId,
    p_session: sessionId,
    p_timing: timing,
    p_provider: 'demo',
    p_model_version: 'demo-1',
    p_capture_quality: { source: 'camera', measures: { brightness: 120, yaw: 1, pitch: 2 } },
    p_image: { storage_path: `${customerId}/${randomUUID()}.jpg`, width: 900, height: 1200, sha256: 'a'.repeat(64) },
    p_provider_result: { demo: true },
    p_overall_score: null,
    p_metrics: [{ metric_key: 'texture', zone: 'whole', score: 61, provider_label: 'texture' }],
  }
}

describe('Clinic access needs two-step sign-in and the customer\'s link', () => {
  it('links a clinic by its code, and clinic codes stay private', async () => {
    const c = await linkedCustomer('link-code')
    const { data: customer } = await admin.from('customers').select('clinic_id').eq('id', c.id).single()
    expect(customer!.clinic_id).toBe(DEMO_CLINIC)
    const { data: consent } = await admin.rpc('has_consent', { target: c.id, kind: 'clinic_sharing' })
    expect(consent).toBe(true)

    const wrong = await c.client.rpc('link_clinic', { p_code: 'NOPE99', p_notice_version: NOTICE, p_categories: EVERYTHING })
    expect(wrong.error?.message).toMatch(/Clinic code not found/)
    const codes = await c.client.from('clinics').select('code')
    expect(codes.error?.message).toMatch(/permission denied/)
    const names = await c.client.from('clinics').select('name').eq('id', DEMO_CLINIC)
    expect(names.data).toEqual([{ name: 'AEVORO Demo Clinic' }])
  })

  it('a professional without two-step sign-in sees nothing, even with consent', async () => {
    const c = await linkedCustomer('aal-check')
    const pro = await newStaff('no-2fa', 'clinic_professional', DEMO_CLINIC, { twoStep: false })
    expect((await pro.client.from('customers').select('id').eq('id', c.id)).data).toEqual([])
    const attempt = await pro.client.rpc('create_treatment_session', {
      p_customer: c.id,
      p_treatment_type: (await vyraId()).vyra,
      p_performed_at: new Date().toISOString(),
    })
    expect(attempt.error?.message).toMatch(/two-step sign-in/)

    await enableTwoStep(pro)
    expect((await pro.client.from('customers').select('id').eq('id', c.id)).data).toHaveLength(1)
  })

  it('unlinking the clinic stops the sharing at once', async () => {
    const c = await linkedCustomer('unlink')
    const pro = await newStaff('unlink-pro', 'clinic_professional', DEMO_CLINIC)
    expect((await pro.client.from('customers').select('id').eq('id', c.id)).data).toHaveLength(1)
    expect((await c.client.rpc('unlink_clinic', { p_notice_version: NOTICE })).error).toBeNull()
    expect((await pro.client.from('customers').select('id').eq('id', c.id)).data).toEqual([])
    const { data: consent } = await admin.rpc('has_consent', { target: c.id, kind: 'clinic_sharing' })
    expect(consent).toBe(false)
  })

  it('every staff view of a record is audited', async () => {
    const c = await linkedCustomer('audit-view')
    const pro = await newStaff('viewer', 'clinic_professional', DEMO_CLINIC)
    expect((await pro.client.rpc('log_customer_view', { p_customer: c.id, p_page: 'record' })).error).toBeNull()
    const { data } = await admin.from('audit_logs').select('actor_id, action, detail').eq('customer_code', c.code).eq('action', 'view')
    expect(data).toEqual([{ actor_id: pro.id, action: 'view', detail: { page: 'record' } }])
    const self = await c.client.rpc('log_customer_view', { p_customer: c.id, p_page: 'x' })
    expect(self.error?.message).toMatch(/Not allowed/)
  })
})

describe('Treatment records', () => {
  it('numbers each treatment\'s visits 1st, 2nd and so on', async () => {
    const { vyra, other } = await vyraId()
    const c = await linkedCustomer('numbering')
    const pro = await newStaff('numbering-pro', 'clinic_professional', DEMO_CLINIC)
    const visit = async (type: string, daysAgo: number) => {
      const { data, error } = await pro.client.rpc('create_treatment_session', {
        p_customer: c.id,
        p_treatment_type: type,
        p_performed_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
        p_areas: ['forehead', 'left_cheek'],
        p_notes: 'Visit note',
      })
      expect(error).toBeNull()
      return data as string
    }
    const first = await visit(vyra, 20)
    const second = await visit(vyra, 10)
    await visit(other, 5)
    const { data: rows } = await admin
      .from('treatment_sessions')
      .select('id, treatment_type_id, session_number, recorded_by, clinic_id')
      .eq('customer_id', c.id)
      .order('performed_at')
    expect(rows!.map((r) => [r.treatment_type_id === vyra ? 'vyra' : 'other', r.session_number])).toEqual([
      ['vyra', 1],
      ['vyra', 2],
      ['other', 1],
    ])
    expect(rows!.every((r) => r.recorded_by === pro.id && r.clinic_id === DEMO_CLINIC)).toBe(true)

    // Visits must be recorded in date order.
    const late = await pro.client.rpc('create_treatment_session', {
      p_customer: c.id,
      p_treatment_type: vyra,
      p_performed_at: new Date(Date.now() - 15 * 86_400_000).toISOString(),
    })
    expect(late.error?.message).toMatch(/date order/)

    // A mistake is marked, never edited or deleted, and its number is free again.
    const noReason = await pro.client.rpc('mark_treatment_in_error', { p_session: second, p_reason: '' })
    expect(noReason.error?.message).toMatch(/reason/)
    expect((await pro.client.rpc('mark_treatment_in_error', { p_session: second, p_reason: 'Wrong client' })).error).toBeNull()
    const again = await pro.client.rpc('mark_treatment_in_error', { p_session: second, p_reason: 'Twice' })
    expect(again.error?.message).toMatch(/only be marked/)
    const third = await visit(vyra, 1)
    const { data: renumbered } = await admin.from('treatment_sessions').select('session_number').eq('id', third).single()
    expect(renumbered!.session_number).toBe(2)

    const edit = await admin.from('treatment_sessions').update({ notes: 'Changed' }).eq('id', first)
    expect(edit.error?.message).toMatch(/only be marked as entered in error/)
    const remove = await admin.from('treatment_sessions').delete().eq('id', first)
    expect(remove.error?.message).toMatch(/deletion request/)
  })

  it('only a professional of the linked clinic can record a visit', async () => {
    const { vyra } = await vyraId()
    const c = await linkedCustomer('who-records')
    const otherClinic = await admin.from('clinics').insert({ name: 'Elsewhere Clinic' }).select().single()
    const outsider = await newStaff('outsider-pro', 'clinic_professional', otherClinic.data!.id)
    const boss = await newStaff('boss-records', 'super_admin')
    const args = { p_customer: c.id, p_treatment_type: vyra, p_performed_at: new Date().toISOString() }

    expect((await c.client.rpc('create_treatment_session', args)).error?.message).toMatch(/Only clinic professionals/)
    expect((await outsider.client.rpc('create_treatment_session', args)).error?.message).toMatch(/not shared/)
    expect((await boss.client.rpc('create_treatment_session', args)).error?.message).toMatch(/Only clinic professionals/)
    const pro = await newStaff('records-pro', 'clinic_professional', DEMO_CLINIC)
    const future = await pro.client.rpc('create_treatment_session', {
      ...args,
      p_performed_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    expect(future.error?.message).toMatch(/within the last 30 days/)
    // The customer can read their own treatment record but can't write one directly.
    const { data: id } = await pro.client.rpc('create_treatment_session', args)
    expect((await c.client.from('treatment_sessions').select('session_number').eq('id', id)).data).toEqual([{ session_number: 1 }])
    const direct = await c.client.from('treatment_sessions').insert({ customer_id: c.id })
    expect(direct.error).not.toBeNull()
  })

  it('links clinic photos to the visit, taken by the professional', async () => {
    const { vyra } = await vyraId()
    const c = await linkedCustomer('clinic-photos')
    const pro = await newStaff('photo-pro', 'clinic_professional', DEMO_CLINIC)
    const { data: session } = await pro.client.rpc('create_treatment_session', {
      p_customer: c.id,
      p_treatment_type: vyra,
      p_performed_at: new Date().toISOString(),
    })
    const before = await admin.rpc('record_clinic_assessment', clinicScan(pro.id, session, c.id, 'before'))
    const after = await admin.rpc('record_clinic_assessment', clinicScan(pro.id, session, c.id, 'after'))
    expect(before.error).toBeNull()
    expect(after.error).toBeNull()

    const { data: photos } = await c.client.from('treatment_photos').select('assessment_id, timing, taken_by').eq('session_id', session).order('created_at')
    expect(photos!.map((p) => p.timing)).toEqual(['before', 'after'])
    const { data: a } = await admin.from('skin_assessments').select('created_by, status, age_at_assessment').eq('id', before.data).single()
    expect(a).toEqual({ created_by: pro.id, status: 'completed', age_at_assessment: 34 })

    const wrongTiming = await admin.rpc('record_clinic_assessment', clinicScan(pro.id, session, c.id, 'during'))
    expect(wrongTiming.error?.message).toMatch(/before or after/)
    const otherClinic = await admin.from('clinics').insert({ name: 'Photo Elsewhere' }).select().single()
    const outsider = await newStaff('photo-outsider', 'clinic_professional', otherClinic.data!.id)
    const foreign = await admin.rpc('record_clinic_assessment', clinicScan(outsider.id, session, c.id, 'after'))
    expect(foreign.error?.message).toMatch(/Not allowed/)

    await c.client.rpc('set_consent', { p_type: 'clinic_sharing', p_granted: false, p_notice_version: NOTICE })
    const noConsent = await admin.rpc('record_clinic_assessment', clinicScan(pro.id, session, c.id, 'after'))
    expect(noConsent.error?.message).toMatch(/turned off clinic sharing/)

    const relink = await admin.from('treatment_photos').update({ timing: 'before' }).eq('assessment_id', after.data)
    expect(relink.error?.message).toMatch(/permanent/)
  })

  it('refuses photos for a record marked as entered in error', async () => {
    const { vyra } = await vyraId()
    const c = await linkedCustomer('error-photos')
    const pro = await newStaff('error-pro', 'clinic_professional', DEMO_CLINIC)
    const { data: session } = await pro.client.rpc('create_treatment_session', {
      p_customer: c.id,
      p_treatment_type: vyra,
      p_performed_at: new Date().toISOString(),
    })
    await pro.client.rpc('mark_treatment_in_error', { p_session: session, p_reason: 'Duplicate' })
    const { error } = await admin.rpc('record_clinic_assessment', clinicScan(pro.id, session, c.id, 'before'))
    expect(error?.message).toMatch(/not active/)
  })

  it('a changed age confirmed at the clinic becomes a new profile version', async () => {
    const c = await linkedCustomer('clinic-age')
    const pro = await newStaff('age-pro', 'clinic_professional', DEMO_CLINIC)
    expect((await pro.client.rpc('staff_confirm_age', { p_customer: c.id, p_age: 34 })).data).toBe(1)
    expect((await pro.client.rpc('staff_confirm_age', { p_customer: c.id, p_age: 35 })).data).toBe(2)
    const { data } = await admin.from('customer_profiles').select('version, age_years, full_name, created_by').eq('customer_id', c.id).order('version')
    expect(data).toEqual([
      { version: 1, age_years: 34, full_name: 'Test Customer', created_by: c.id },
      { version: 2, age_years: 35, full_name: 'Test Customer', created_by: pro.id },
    ])
  })
})
