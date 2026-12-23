import { afterAll, describe, expect, it } from 'vitest'
import { customerExport } from '@/lib/data-export'
import { admin, anonClient, completeAssessment, DEMO_CLINIC, newStaff, registeredCustomer, startAssessment, type TestUser, EVERYTHING } from './helpers'

/** A customer from before the overseas transfer consent existed. */
async function olderCustomer(label: string) {
  const c = await registeredCustomer(label, { p_consent_marketing: true })
  const { error } = await admin.from('customer_consents').insert([
    { customer_id: c.id, consent_type: 'overseas_transfer', granted: false, notice_version: 'old' },
  ])
  if (error) throw error
  return c
}
const share = async (c: TestUser) => {
  const { error } = await c.client.rpc('link_clinic', { p_code: 'DEMO01', p_notice_version: 'test', p_categories: EVERYTHING })
  if (error) throw error
}

describe('overseas transfer consent', () => {
  it('blocks new analyses until the new notice is accepted, and leaves other choices alone', async () => {
    const c = await olderCustomer('ot')
    await expect(startAssessment(c.id)).rejects.toMatchObject({ message: expect.stringMatching(/overseas transfer/) })

    const half = await c.client.rpc('accept_notice', { p_notice_version: 'new', p_consent_privacy: true, p_consent_overseas_transfer: false })
    expect(half.error?.message).toMatch(/Both are needed/)
    for (let i = 0; i < 2; i++) {
      const { error } = await c.client.rpc('accept_notice', { p_notice_version: 'new', p_consent_privacy: true, p_consent_overseas_transfer: true })
      expect(error).toBeNull()
    }
    const { data } = await c.client.from('customer_consents').select('consent_type').eq('notice_version', 'new')
    expect(data).toEqual([{ consent_type: 'overseas_transfer' }])
    expect((await c.client.from('notice_acknowledgements').select('id').eq('notice_version', 'new')).data).toHaveLength(1)
    const { data: marketing } = await c.client.from('current_consents').select('granted').eq('consent_type', 'marketing').single()
    expect(marketing?.granted).toBe(true)
    expect((await startAssessment(c.id)).id).toBeTruthy()
  })

  it('needs a registered customer', async () => {
    const args = { p_notice_version: 'new', p_consent_privacy: true, p_consent_overseas_transfer: true }
    expect((await anonClient().rpc('accept_notice', args)).error).not.toBeNull()
    const staff = await newStaff('ots', 'clinic_professional', DEMO_CLINIC)
    expect((await staff.client.rpc('accept_notice', args)).error?.code).toBe('42501')
  })
})

describe('who opened my record', () => {
  it('shows the clinic and AEVORO, never a staff name, and only for the customer’s own record', async () => {
    const [c, other] = await Promise.all([registeredCustomer('vw'), registeredCustomer('vo')])
    await share(c)
    const [pro, boss] = await Promise.all([newStaff('vw', 'clinic_professional', DEMO_CLINIC), newStaff('vb', 'super_admin')])
    await pro.client.rpc('log_customer_view', { p_customer: c.id, p_page: 'record' })
    await boss.client.rpc('log_customer_view', { p_customer: c.id, p_page: 'analysis' })

    const { data, error } = await c.client.rpc('my_record_views')
    expect(error).toBeNull()
    const { data: clinic } = await admin.from('clinics').select('name').eq('id', DEMO_CLINIC).single()
    expect(data.map((v: { viewer: string; page: string }) => [v.viewer, v.page])).toEqual([['AEVORO', 'analysis'], [clinic!.name, 'record']])
    expect(JSON.stringify(data)).not.toMatch(/Staff v/)

    expect((await other.client.rpc('my_record_views')).data).toEqual([])
    expect((await pro.client.rpc('my_record_views')).data).toEqual([])
    expect((await anonClient().rpc('my_record_views')).error).not.toBeNull()
  })
})

describe('the customer’s copy of their data', () => {
  it('holds their record and nothing of anyone else’s', async () => {
    const [c, other] = await Promise.all([registeredCustomer('ex', { p_full_name: 'Export Person' }), registeredCustomer('eo', { p_full_name: 'Someone Else' })])
    for (const u of [c, other]) await completeAssessment((await startAssessment(u.id)).id)
    const copy = await customerExport(c.client, { id: c.id, customer_code: c.code, created_at: '2026-01-01' }, c.email) as unknown as Record<string, unknown[]>
    expect(copy.profile_versions).toHaveLength(1)
    expect(copy.skin_analyses).toHaveLength(1)
    expect(copy.consents).toHaveLength(4)
    expect(copy.privacy_notices_read).toHaveLength(1)
    const text = JSON.stringify(copy)
    expect(text).toContain('Export Person')
    expect(text).not.toContain('Someone Else')
    expect(text).not.toContain(other.id)
    expect(text).not.toMatch(/storage_path|created_by/)

    // Asking for another customer's id with one's own sign-in finds nothing.
    const wrong = await customerExport(c.client, { id: other.id, customer_code: other.code, created_at: '2026-01-01' }, c.email) as unknown as Record<string, unknown[]>
    expect(wrong.profile_versions).toEqual([])
    expect(wrong.skin_analyses).toEqual([])
  })
})

describe('unused accounts', () => {
  const setting = async (key: string, value: number) => {
    const { error } = await admin.from('retention_settings').update({ value }).eq('key', key)
    if (error) throw error
  }
  afterAll(async () => {
    await setting('inactive_months', 24)
  })
  type Row = { customer_id: string; reminded_at: string | null }
  const listed = async (boss: TestUser, id: string) =>
    ((await boss.client.rpc('admin_inactive_accounts')).data as Row[]).find((r) => r.customer_id === id)

  it('can only be deleted after a reminder and the notice period, by the administrator', async () => {
    const [c, boss, pro] = await Promise.all([registeredCustomer('un'), newStaff('ub', 'super_admin'), newStaff('up', 'clinic_professional', DEMO_CLINIC)])
    expect(await listed(boss, c.id)).toBeUndefined()
    expect((await boss.client.rpc('admin_record_reminder', { p_customer: c.id })).error?.message).toMatch(/no longer unused/)

    // With the period at 0 months, every account counts as unused.
    await setting('inactive_months', 0)
    expect(await listed(boss, c.id)).toMatchObject({ reminded_at: null })
    for (const u of [c, pro]) {
      expect((await u.client.rpc('admin_inactive_accounts')).error?.code).toBe('42501')
      expect((await u.client.rpc('admin_record_reminder', { p_customer: c.id })).error?.code).toBe('42501')
      expect((await u.client.rpc('admin_request_inactive_deletion', { p_customer: c.id })).error?.code).toBe('42501')
    }
    const tooSoon = () => boss.client.rpc('admin_request_inactive_deletion', { p_customer: c.id })
    expect((await tooSoon()).error?.message).toMatch(/notice period/)
    expect((await boss.client.rpc('admin_record_reminder', { p_customer: c.id })).error).toBeNull()
    expect((await listed(boss, c.id))?.reminded_at).toBeTruthy()
    expect((await tooSoon()).error?.message).toMatch(/notice period/)

    // A reminder from before the customer last came back doesn't count.
    await admin.from('inactivity_reminders').update({ reminded_at: new Date(Date.now() - 40 * 86400e3).toISOString() }).eq('customer_id', c.id)
    expect((await listed(boss, c.id))?.reminded_at).toBeNull()
    expect((await tooSoon()).error?.message).toMatch(/notice period/)

    const { data: requests } = await admin.from('deletion_requests').select('id').eq('customer_id', c.id)
    expect(requests).toEqual([])
  })

  it('is put on the deletion list once the notice period is over', async () => {
    await setting('inactive_months', 0)
    const [c, boss] = await Promise.all([registeredCustomer('uo'), newStaff('uq', 'super_admin')])
    await boss.client.rpc('admin_record_reminder', { p_customer: c.id })
    await setting('inactivity_notice_days', 0)
    const { error } = await boss.client.rpc('admin_request_inactive_deletion', { p_customer: c.id })
    await setting('inactivity_notice_days', 30)
    expect(error).toBeNull()
    const { data } = await boss.client.rpc('admin_deletion_requests')
    const row = (data as { customer_code: string; reason: string; email: string }[]).find((r) => r.customer_code === c.code)
    expect(row).toMatchObject({ email: c.email, reason: expect.stringMatching(/Started by AEVORO, not by the customer/) })
  })
})

describe('old security records', () => {
  it('are removed after 24 months, and newer ones stay', async () => {
    const marker = `test_${crypto.randomUUID().slice(0, 8)}`
    const months = (n: number) => new Date(new Date().setMonth(new Date().getMonth() - n)).toISOString()
    const { error } = await admin.from('audit_logs').insert([
      { created_at: months(25), actor_kind: 'system', action: `${marker}_old` },
      { created_at: months(23), actor_kind: 'system', action: `${marker}_new` },
    ])
    if (error) throw error
    const c = await registeredCustomer('pu')
    expect((await c.client.rpc('purge_old_security_records')).error).not.toBeNull()
    expect((await admin.rpc('purge_old_security_records')).error).toBeNull()
    const { data } = await admin.from('audit_logs').select('action').like('action', `${marker}%`)
    expect(data).toEqual([{ action: `${marker}_new` }])
    // The clean-up doesn't leave the records open to deletion.
    expect((await admin.from('audit_logs').delete().like('action', `${marker}%`)).error?.message).toMatch(/only be removed/)
  })
})
