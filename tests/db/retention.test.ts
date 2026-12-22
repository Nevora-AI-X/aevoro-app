import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { carryOutDeletion } from '@/lib/deletion'
import type { Mail } from '@/lib/mail'
import { runRetention, warnAboutBackups } from '@/lib/retention'
import { admin, anonClient, DEMO_CLINIC, newStaff, registeredCustomer, type TestUser } from './helpers'

const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (text: string) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', text]).toString().trim()

/** Moves everything that counts as use back in time, as if the customer had last signed in that long ago. */
const lastUsed = (u: TestUser, ago: string) =>
  sql(`update auth.users set created_at = now() - interval '${ago}', last_sign_in_at = now() - interval '${ago}' where id = '${u.id}';
       delete from auth.sessions where user_id = '${u.id}';`)
const remindedAgo = (u: TestUser, days: number) =>
  sql(`update public.inactivity_reminders set reminded_at = now() - interval '${days} days' where customer_id = '${u.id}'`)

/** A mailbox for the test. Only this test's own customers matter; others in the test database are left alone. */
function outbox(fail = () => false) {
  const sent: Mail[] = []
  return { sent, send: async (m: Mail) => { if (fail()) throw Object.assign(new Error(`550 ${m.to} refused`), { code: 'EENVELOPE' }); sent.push(m) } }
}
const run = (box: ReturnType<typeof outbox>) => runRetention(admin, box.send, 'https://app.example/login')
const to = (box: ReturnType<typeof outbox>, u: TestUser) => box.sent.filter((m) => m.to === u.email)
const reminder = async (u: TestUser) => (await admin.from('inactivity_reminders').select('*').eq('customer_id', u.id).maybeSingle()).data
const exists = async (u: TestUser) => ({
  record: (await admin.from('customers').select('id').eq('id', u.id)).data?.length === 1,
  signIn: Boolean((await admin.auth.admin.getUserById(u.id)).data.user),
})
const customers: TestUser[] = []
async function customer(label: string, ago: string) {
  const c = await registeredCustomer(label)
  customers.push(c)
  lastUsed(c, ago)
  return c
}
// Leave no unused account behind for other tests.
afterEach(() => { for (const c of customers.splice(0)) sql(`update auth.users set last_sign_in_at = now() where id = '${c.id}'`) })

describe('the daily job for unused accounts', () => {
  it('leaves an account alone just before 24 months, and emails it just after', async () => {
    const [before, after] = [await customer('r23', '23 months 29 days'), await customer('r24', '24 months 1 day')]
    const box = outbox()
    await run(box)
    expect(to(box, before)).toHaveLength(0)
    expect(to(box, after)).toHaveLength(1)
    expect(to(box, after)[0].text).toMatch(/sign in before/)
    expect((await reminder(after))?.reminded_at).toBeTruthy()
    // The next day it isn't emailed again.
    await run(box)
    expect(to(box, after)).toHaveLength(1)
  })

  it('counts use, not the age of the account', async () => {
    const c = await customer('rage', '40 months')
    sql(`update auth.users set last_sign_in_at = now() - interval '2 months' where id = '${c.id}'`)
    const box = outbox()
    await run(box)
    expect(to(box, c)).toHaveLength(0)
  })

  it('reminds again a week before the end, once', async () => {
    const c = await customer('rfol', '25 months')
    const box = outbox()
    await run(box)
    remindedAgo(c, 22)
    await run(box)
    expect(to(box, c)).toHaveLength(1)
    remindedAgo(c, 23)
    await run(box)
    await run(box)
    expect(to(box, c).map((m) => m.subject)).toEqual(['Your AEVORO account is not being used', 'Last reminder: your AEVORO account will be deleted'])
  })

  it('keeps the account of someone who comes back, and starts afresh next time', async () => {
    const c = await customer('rback', '25 months')
    const box = outbox()
    await run(box)
    remindedAgo(c, 31)
    const signIn = await anonClient().auth.signInWithPassword({ email: c.email, password: 'Test-password-123' })
    expect(signIn.error).toBeNull()
    await run(box)
    expect(await exists(c)).toEqual({ record: true, signIn: true })
    expect((await admin.rpc('start_unused_deletion', { p_customer: c.id, p_actor: null })).error?.message).toMatch(/in use/)
    // Unused for another two years: the old reminder doesn't count.
    lastUsed(c, '24 months 2 days')
    remindedAgo(c, 24 * 31)
    await run(box)
    expect(to(box, c)).toHaveLength(2)
    expect(await exists(c)).toEqual({ record: true, signIn: true })
  })

  it('deletes the account 30 days after the reminder, not on day 29, and keeps only proof of consent', async () => {
    const c = await registeredCustomer('rdel')
    lastUsed(c, '25 months')
    await admin.storage.from('assessment-images').upload(`${c.id}/1.jpg`, Buffer.from([255, 216, 255, 224]), { contentType: 'image/jpeg' })
    const box = outbox()
    await run(box)
    remindedAgo(c, 29)
    await run(box)
    expect(await exists(c)).toEqual({ record: true, signIn: true })
    remindedAgo(c, 30)
    const result = await run(box)
    expect(result.deleted).toBeGreaterThanOrEqual(1)
    expect(await exists(c)).toEqual({ record: false, signIn: false })
    expect((await admin.storage.from('assessment-images').list(c.id)).data).toEqual([])

    const { data: request } = await admin.from('deletion_requests').select('status, reason, executed_by').eq('customer_code', c.code).single()
    expect(request).toMatchObject({ status: 'executed', executed_by: null, reason: expect.stringMatching(/not by the customer/) })
    const { data: log } = await admin.from('audit_logs').select('action').eq('customer_code', c.code).eq('actor_kind', 'system')
    expect((log ?? []).map((l) => l.action)).toEqual(expect.arrayContaining(['inactivity_email_sent', 'inactive_deletion_started', 'deletion_executed']))

    const { data: proof } = await admin.from('consent_evidence').select('*').eq('customer_code', c.code).single()
    expect(proof.consents.map((x: { type: string }) => x.type).sort()).toEqual(['image_processing', 'marketing', 'notice_read', 'overseas_transfer', 'report_storage'])
    expect(proof.email_fingerprint).toBe(createHash('sha256').update(c.email.toLowerCase()).digest('hex'))
    expect(JSON.stringify(proof)).not.toContain(c.email)
    expect(JSON.stringify(proof)).not.toMatch(/Test Customer|12-345/)
    expect(Math.round((Date.parse(proof.keep_until) - Date.now()) / 86400e3 / 365.25)).toBe(6)
  })

  it('does not start the 30 days when the email fails, and tries again the next day', async () => {
    const c = await customer('rfail', '25 months')
    let down = true
    const box = outbox(() => down)
    expect((await run(box)).failed).toBeGreaterThanOrEqual(1)
    await run(box)
    expect(await reminder(c)).toMatchObject({ reminded_at: null, failed_attempts: 2, last_error: 'EENVELOPE' })
    down = false
    await run(box)
    expect(to(box, c)).toHaveLength(1)
    expect(await reminder(c)).toMatchObject({ failed_attempts: 0, last_error: null, reminded_at: expect.any(String) })
  })

  it('finishes a deletion that stopped half-way the day before', async () => {
    const c = await registeredCustomer('rhalf')
    lastUsed(c, '25 months')
    const box = outbox()
    await run(box)
    remindedAgo(c, 31)
    await admin.rpc('start_unused_deletion', { p_customer: c.id, p_actor: null })
    expect(await exists(c)).toEqual({ record: true, signIn: true })
    await run(box)
    expect(await exists(c)).toEqual({ record: false, signIn: false })
  })

  it('leaves accounts with a clinic’s own entries to a person', async () => {
    const c = await customer('rclin', '30 months')
    await sql(`update public.customers set clinic_id = '${DEMO_CLINIC}' where id = '${c.id}'`)
    const staff = await newStaff('rclin', 'clinic_professional', DEMO_CLINIC)
    await admin.from('customer_consents').insert({ customer_id: c.id, consent_type: 'clinic_sharing', granted: true, notice_version: 'test' })
    const { data: type } = await admin.from('treatment_types').select('id').limit(1).single()
    const visit = await staff.client.rpc('create_treatment_session', { p_customer: c.id, p_treatment_type: type!.id, p_performed_at: new Date().toISOString(), p_areas: [], p_notes: 'x' })
    expect(visit.error).toBeNull()
    sql(`alter table public.treatment_sessions disable trigger user; update public.treatment_sessions set created_at = now() - interval '30 months' where customer_id = '${c.id}'; alter table public.treatment_sessions enable trigger user`)
    const box = outbox()
    await run(box)
    remindedAgo(c, 40)
    await run(box)
    expect(to(box, c)).toHaveLength(1)
    expect(await exists(c)).toEqual({ record: true, signIn: true })
  })
})

describe('legal holds', () => {
  it('stop every kind of deletion until released, and only the administrator can use them', async () => {
    const c = await customer('hold', '30 months')
    const [boss, pro] = [await newStaff('hold', 'super_admin'), await newStaff('holdp', 'clinic_professional', DEMO_CLINIC)]
    const args = { p_customer_code: c.code, p_reason: 'Complaint under investigation' }
    for (const u of [c.client, pro.client, anonClient()]) expect((await u.rpc('admin_place_hold', args)).error).not.toBeNull()
    expect((await boss.client.rpc('admin_place_hold', args)).error).toBeNull()

    const box = outbox()
    await run(box)
    expect(to(box, c)).toHaveLength(0)

    const photo = `${c.id}/1.jpg`
    await admin.storage.from('assessment-images').upload(photo, Buffer.from([255, 216, 255, 224]), { contentType: 'image/jpeg' })
    const { data: request } = await c.client.rpc('request_deletion', { p_scope: 'account', p_target: null, p_reason: null })
    await expect(carryOutDeletion(admin, request, boss.id)).rejects.toThrow(/legal hold/)
    expect((await admin.storage.from('assessment-images').list(c.id)).data).toHaveLength(1)
    expect((await admin.rpc('execute_deletion', { p_request: request, p_executed_by: boss.id })).error?.message).toMatch(/legal hold/)
    expect(await exists(c)).toEqual({ record: true, signIn: true })

    const { data: holds } = await boss.client.rpc('admin_holds')
    const hold = (holds as { id: string; customer_code: string }[]).find((h) => h.customer_code === c.code)!
    expect((await pro.client.rpc('admin_release_hold', { p_hold: hold.id })).error).not.toBeNull()
    expect((await boss.client.rpc('admin_release_hold', { p_hold: hold.id })).error).toBeNull()
    await carryOutDeletion(admin, request, boss.id)
    expect(await exists(c)).toEqual({ record: false, signIn: false })
  })
})

describe('the backup warning', () => {
  it('emails when the last good backup is too old, says why, and stays quiet otherwise', async () => {
    const box = outbox()
    sql('truncate public.backup_runs')
    expect(await warnAboutBackups(admin, box.send, 'owner@example.com')).toBe(true)
    expect(box.sent[0].text).toMatch(/never made/)
    await admin.from('backup_runs').insert({ started_at: new Date().toISOString(), ok: true })
    expect(await warnAboutBackups(admin, box.send, 'owner@example.com')).toBe(false)
    sql(`update public.backup_runs set finished_at = now() - interval '27 hours'`)
    await admin.from('backup_runs').insert({ started_at: new Date().toISOString(), ok: false, detail: 'disk full' })
    expect(await warnAboutBackups(admin, box.send, 'owner@example.com')).toBe(true)
    expect(box.sent.at(-1)!.text).toMatch(/disk full/)
    const c = await registeredCustomer('bk')
    for (const client of [c.client, anonClient()]) {
      expect((await client.rpc('admin_backup_status')).error).not.toBeNull()
      expect((await client.from('backup_runs').select('*')).data ?? []).toEqual([])
      expect((await client.from('consent_evidence').select('*')).data ?? []).toEqual([])
      expect((await client.from('legal_holds').select('*')).data ?? []).toEqual([])
    }
    sql('truncate public.backup_runs')
  })
})
