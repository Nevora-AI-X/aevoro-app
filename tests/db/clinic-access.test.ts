import { createHash, randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { admin, newStaff, newUser, registeredCustomer, EVERYTHING } from './helpers'

const NOTICE = '2026-12-test'
const hash = () => createHash('sha256').update(randomUUID()).digest('hex')
const mail = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`

function clinicArgs(overrides: Record<string, unknown> = {}) {
  return {
    p_name: 'Bought It Clinic',
    p_country: 'MY',
    p_purchase_reference: 'INV-1',
    p_full_name: 'Dr First',
    p_email: mail('first'),
    p_token_hash: hash(),
    ...overrides,
  }
}

async function addClinic(boss: Awaited<ReturnType<typeof newStaff>>, overrides: Record<string, unknown> = {}) {
  const args = clinicArgs(overrides)
  const { data, error } = await boss.client.rpc('admin_add_clinic', args)
  expect(error).toBeNull()
  const { data: row } = await admin.from('clinics').select('*').eq('id', data).single()
  return { id: data as string, code: row!.code as string, args }
}

const sees = async (who: { client: typeof admin }, customer: string) =>
  ((await who.client.from('customers').select('id').eq('id', customer)).data ?? []).length === 1

describe('Only the administrator, with two-step sign-in, manages clinics', () => {
  it('refuses customers, professionals and an administrator without two-step sign-in', async () => {
    const boss = await newStaff('ca-boss', 'super_admin')
    const clinic = await addClinic(boss)
    const outsiders = [
      await registeredCustomer('ca-customer'),
      await newStaff('ca-pro', 'clinic_professional', clinic.id),
      await newStaff('ca-boss-no2fa', 'super_admin', undefined, { twoStep: false }),
    ]
    for (const who of outsiders) {
      const calls = await Promise.all([
        who.client.rpc('admin_add_clinic', clinicArgs()),
        who.client.rpc('admin_clinics'),
        who.client.rpc('admin_clinic_people', { p_clinic: clinic.id }),
        who.client.rpc('admin_clinic_invites', { p_clinic: clinic.id }),
        who.client.rpc('admin_invite_professional', { p_clinic: clinic.id, p_full_name: 'Me Too', p_email: mail('x'), p_token_hash: hash() }),
        who.client.rpc('admin_cancel_invite', { p_invite: randomUUID() }),
        who.client.rpc('admin_set_clinic_active', { p_clinic: clinic.id, p_active: false }),
        who.client.rpc('admin_set_professional_active', { p_user: who.id, p_active: true }),
      ])
      for (const c of calls) expect(c.error?.message).toMatch(/Only the AEVORO administrator/)
    }
  })

  it('keeps the helpers, invitations and joining away from signed-in users', async () => {
    const boss = await newStaff('ca-boss-priv', 'super_admin')
    const { args } = await addClinic(boss)
    for (const who of [boss, await newUser('ca-stranger')]) {
      const calls = await Promise.all([
        who.client.rpc('add_clinic_invite', { p_clinic: randomUUID(), p_full_name: 'Xx', p_email: mail('x'), p_token_hash: hash() }),
        who.client.rpc('log_admin_action', { p_action: 'fake', p_table: 'clinics', p_target: randomUUID() }),
        who.client.rpc('open_clinic_invite', { p_token_hash: args.p_token_hash }),
        who.client.rpc('accept_clinic_invite', { p_token_hash: args.p_token_hash, p_user: who.id }),
        who.client.from('clinic_invites').select('id'),
        who.client.from('clinics').select('purchase_reference'),
        who.client.from('clinics').update({ active: false }).eq('name', 'x'),
        who.client.from('clinic_users').insert({ id: who.id, role: 'super_admin', full_name: 'Me' }),
      ])
      for (const c of calls) expect(c.error?.message).toMatch(/permission denied/)
    }
  })
})

describe('Adding a clinic and joining it', () => {
  it('makes a clinic with its own code, and the link works once for the invited email', async () => {
    const boss = await newStaff('ca-boss-add', 'super_admin')
    const { id, code, args } = await addClinic(boss)
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/)
    const row = (await boss.client.rpc('admin_clinics', { p_clinic: id })).data![0]
    expect(row).toMatchObject({ name: 'Bought It Clinic', active: true, purchase_reference: 'INV-1', professionals: 0, open_invites: 1 })

    const open = await admin.rpc('open_clinic_invite', { p_token_hash: args.p_token_hash })
    expect(open.data).toEqual([{ full_name: 'Dr First', email: args.p_email, clinic_name: 'Bought It Clinic' }])

    const stranger = await newUser('ca-wrong-email')
    const wrong = await admin.rpc('accept_clinic_invite', { p_token_hash: args.p_token_hash, p_user: stranger.id })
    expect(wrong.error?.message).toMatch(/does not match/)

    const { data: made } = await admin.auth.admin.createUser({ email: args.p_email, password: 'Test-password-123', email_confirm: true })
    const accept = () => admin.rpc('accept_clinic_invite', { p_token_hash: args.p_token_hash, p_user: made.user!.id })
    expect((await accept()).error).toBeNull()
    expect((await accept()).error?.message).toMatch(/no longer valid/)
    expect((await admin.rpc('open_clinic_invite', { p_token_hash: args.p_token_hash })).data).toEqual([])
    const people = (await boss.client.rpc('admin_clinic_people', { p_clinic: id })).data
    expect(people).toMatchObject([{ full_name: 'Dr First', email: args.p_email, active: true }])
    const { data: role } = await admin.from('clinic_users').select('role, clinic_id').eq('id', made.user!.id).single()
    expect(role).toEqual({ role: 'clinic_professional', clinic_id: id })
  })

  it('refuses an email that already has an account, and then adds no clinic', async () => {
    const boss = await newStaff('ca-boss-dup', 'super_admin')
    const c = await registeredCustomer('ca-existing')
    const name = `Half Clinic ${randomUUID()}`
    const { error } = await boss.client.rpc('admin_add_clinic', clinicArgs({ p_name: name, p_email: c.email.toUpperCase() }))
    expect(error?.message).toMatch(/already has an AEVORO account/)
    expect((await admin.from('clinics').select('id').eq('name', name)).data).toEqual([])
  })

  it('a new link replaces the old one, and cancelled or expired links stop working', async () => {
    const boss = await newStaff('ca-boss-links', 'super_admin')
    const { id, args } = await addClinic(boss)
    const works = async (h: string) => (await admin.rpc('open_clinic_invite', { p_token_hash: h })).data!.length === 1
    const second = hash()
    const again = await boss.client.rpc('admin_invite_professional', { p_clinic: id, p_full_name: 'Dr First', p_email: args.p_email, p_token_hash: second })
    expect(again.error).toBeNull()
    expect([await works(args.p_token_hash), await works(second)]).toEqual([false, true])

    const elsewhere = await boss.client.rpc('admin_add_clinic', clinicArgs({ p_email: args.p_email }))
    expect(elsewhere.error?.message).toMatch(/open invitation from another clinic/)

    expect((await boss.client.rpc('admin_cancel_invite', { p_invite: again.data })).error).toBeNull()
    expect(await works(second)).toBe(false)

    const third = hash()
    const { data: inviteId } = await boss.client.rpc('admin_invite_professional', { p_clinic: id, p_full_name: 'Dr First', p_email: args.p_email, p_token_hash: third })
    await admin.from('clinic_invites').update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('id', inviteId)
    expect(await works(third)).toBe(false)
  })
})

describe('Switching access off and on', () => {
  it('stops a whole clinic at once, and brings it back unchanged', async () => {
    const boss = await newStaff('ca-boss-off', 'super_admin')
    const { id, code } = await addClinic(boss)
    const pro = await newStaff('ca-off-pro', 'clinic_professional', id)
    const c = await registeredCustomer('ca-off-client')
    expect((await c.client.rpc('link_clinic', { p_code: code, p_notice_version: NOTICE, p_categories: EVERYTHING })).error).toBeNull()
    expect(await sees(pro, c.id)).toBe(true)
    const { data: types } = await admin.from('treatment_types').select('id').limit(1)
    const visit = { p_customer: c.id, p_treatment_type: types![0].id, p_performed_at: new Date().toISOString() }
    const { data: session } = await pro.client.rpc('create_treatment_session', visit)

    const openLink = hash()
    await boss.client.rpc('admin_invite_professional', { p_clinic: id, p_full_name: 'Dr Second', p_email: mail('second'), p_token_hash: openLink })
    expect((await boss.client.rpc('admin_set_clinic_active', { p_clinic: id, p_active: false })).error).toBeNull()

    // The professional's session is still signed in, but the database refuses everything.
    expect(await sees(pro, c.id)).toBe(false)
    expect((await pro.client.rpc('create_treatment_session', visit)).error?.message).toMatch(/Only clinic professionals/)
    const photo = await admin.rpc('record_clinic_assessment', {
      p_staff: pro.id, p_session: session, p_timing: 'before', p_provider: 'demo', p_model_version: 'demo-1', p_capture_quality: {},
      p_image: { storage_path: `${c.id}/${randomUUID()}.jpg`, width: 900, height: 1200, sha256: 'a'.repeat(64) },
      p_provider_result: { demo: true }, p_overall_score: null,
      p_metrics: [{ metric_key: 'texture', zone: 'whole', score: 61, provider_label: 'texture' }],
    })
    expect(photo.error?.message).toMatch(/Not allowed/)
    expect((await admin.rpc('open_clinic_invite', { p_token_hash: openLink })).data).toEqual([])
    const late = await registeredCustomer('ca-late-client')
    expect((await late.client.rpc('link_clinic', { p_code: code, p_notice_version: NOTICE, p_categories: EVERYTHING })).error?.message).toMatch(/code not found/)
    const invite = await boss.client.rpc('admin_invite_professional', { p_clinic: id, p_full_name: 'Dr Third', p_email: mail('third'), p_token_hash: hash() })
    expect(invite.error?.message).toMatch(/Switch the clinic on/)
    // The client keeps their own record.
    expect(await sees(c, c.id)).toBe(true)

    expect((await boss.client.rpc('admin_set_clinic_active', { p_clinic: id, p_active: true })).error).toBeNull()
    expect(await sees(pro, c.id)).toBe(true)

    const { data: log } = await admin.from('audit_logs').select('action, actor_id').eq('target_id', id).order('id')
    expect(log).toEqual(['clinic_added', 'clinic_switched_off', 'clinic_switched_on'].map((action) => ({ action, actor_id: boss.id })))
  })

  it('can stop one professional while a colleague keeps access, and never an administrator', async () => {
    const boss = await newStaff('ca-boss-one', 'super_admin')
    const { id, code } = await addClinic(boss)
    const [leaver, stayer] = [await newStaff('ca-leaver', 'clinic_professional', id), await newStaff('ca-stayer', 'clinic_professional', id)]
    const c = await registeredCustomer('ca-one-client')
    await c.client.rpc('link_clinic', { p_code: code, p_notice_version: NOTICE, p_categories: EVERYTHING })
    expect((await boss.client.rpc('admin_set_professional_active', { p_user: leaver.id, p_active: false })).error).toBeNull()
    expect([await sees(leaver, c.id), await sees(stayer, c.id)]).toEqual([false, true])
    expect((await boss.client.rpc('admin_set_professional_active', { p_user: leaver.id, p_active: true })).error).toBeNull()
    expect(await sees(leaver, c.id)).toBe(true)
    const self = await boss.client.rpc('admin_set_professional_active', { p_user: boss.id, p_active: false })
    expect(self.error?.message).toMatch(/not found/)
  })
})
