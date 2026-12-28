import { createHash, randomBytes } from 'node:crypto'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { CaptureReport } from '@/lib/assessments/capture'
import { admin, anonClient, enableTwoStep, newStaff, newUser, registeredCustomer, type TestUser } from '../db/helpers'
import { call, FUNCTIONS } from './helpers'

// The real functions in Supabase's own runtime. Needs `npm run build:functions` and the local stack
// with its edge runtime, and tests/e2e/mock-anthropic.cjs in place of the AI.

const capture: CaptureReport = {
  source: 'camera',
  faces: 1,
  checks: { centred: true, lighting: true, sharp: true, straight: true, eyesOpen: true, unobstructed: true },
  measures: { brightness: 128, sharpness: 300, yaw: 2, pitch: -3, roll: 1, faceWidth: 0.45 },
  zones: { forehead: [[[0.4, 0.2], [0.5, 0.2], [0.45, 0.3]]], nose: [[[0.45, 0.45], [0.55, 0.45], [0.5, 0.55]]] },
}

let picture: Buffer<ArrayBuffer>
beforeAll(async () => {
  const noise = Buffer.alloc(900 * 1200 * 3)
  for (let i = 0; i < noise.length; i++) noise[i] = 98 + ((i * 7919) % 61)
  picture = Buffer.from(await sharp(noise, { raw: { width: 900, height: 1200, channels: 3 } }).jpeg().toBuffer())
})

function scanForm(extra: Record<string, string> = {}) {
  const form = new FormData()
  form.set('photo', new Blob([picture], { type: 'image/jpeg' }), 'photo.jpg')
  for (const [name, value] of Object.entries({ age: '34', capture: JSON.stringify(capture), ...extra })) form.set(name, value)
  return form
}

async function scanned(user: TestUser, extra?: Record<string, string>) {
  const answer = await (await call('scan', scanForm(extra), user)).json()
  if (!answer.ok) throw new Error(answer.reason)
  return answer.id as string
}

describe('scan', () => {
  it('records a scan and then makes its report without being asked', async () => {
    const c = await registeredCustomer('fn-scan')
    const id = await scanned(c, { age: '35' })
    const { data: a } = await c.client.from('skin_assessments').select('status, age_at_assessment').eq('id', id).single()
    expect(a).toEqual({ status: 'completed', age_at_assessment: 35 })
    await expect
      .poll(async () => (await admin.from('report_documents').select('id').eq('assessment_id', id)).data?.length, { timeout: 15_000 })
      .toBe(1)
  })

  it('refuses a wrong age, a file that is not a photo and failed checks', async () => {
    const c = await registeredCustomer('fn-scan-bad')
    const reason = async (form: FormData) => (await (await call('scan', form, c)).json()).reason
    expect(await reason(scanForm({ age: '17' }))).toBe('age')
    expect(await reason(scanForm({ capture: '{}' }))).toBe('capture')
    const text = scanForm()
    text.set('photo', new Blob(['hello'], { type: 'image/jpeg' }), 'photo.jpg')
    expect(await reason(text)).toBe('bad_image')
    expect((await admin.from('skin_assessments').select('id').eq('customer_id', c.id)).data).toEqual([])
  })

  it("lets nobody but the client's own clinic add a photo to a visit", async () => {
    const c = await registeredCustomer('fn-visit')
    const { data: clinic } = await admin.from('clinics').insert({ name: 'Other clinic', country: 'MY' }).select('id').single()
    const outsider = await newStaff('fn-outsider', 'clinic_professional', clinic!.id)
    for (const user of [outsider, c]) {
      const answer = await (await call('scan', scanForm({ session: crypto.randomUUID(), timing: 'before' }), user)).json()
      expect(answer).toEqual({ ok: false, reason: 'visit' })
    }
  })
})

describe('private answers', () => {
  it('needs a sign-in, and the second step where the account has one', async () => {
    for (const name of ['account', 'scan', 'report']) expect((await call(name, { action: 'scan-status' })).status).toBe(401)
    const c = await registeredCustomer('fn-two-step')
    expect((await call('account', { action: 'scan-status' }, c)).status).toBe(200)
    await enableTwoStep(c)
    expect((await call('account', { action: 'scan-status' }, c)).status).toBe(200)
    // The password alone, without the code.
    const half = { ...c, client: anonClient() }
    await half.client.auth.signInWithPassword({ email: c.email, password: 'Test-password-123' })
    expect((await call('account', { action: 'scan-status' }, half)).status).toBe(401)
  })

  it('gives a report and photos only to their owner', async () => {
    const c = await registeredCustomer('fn-owner')
    const other = await registeredCustomer('fn-other')
    const id = await scanned(c)

    const mine = await call('report', { id, kind: 'report' }, c)
    expect(mine.status).toBe(200)
    expect(mine.headers.get('content-disposition')).toMatch(/filename="AEVORO report/)
    expect(Buffer.from(await mine.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    expect((await call('report', { id, kind: 'report' }, other)).status).toBe(404)
    expect((await call('report', { id, kind: 'insights', mode: 'therapist' }, c)).status).toBe(404)

    const links = async (user: TestUser) => (await (await call('account', { action: 'photo-links', ids: [id] }, user)).json()).links
    expect(await links(other)).toEqual({})
    const photo = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + (await links(c))[id])
    expect(photo.headers.get('content-type')).toBe('image/jpeg')

    const { data: image } = await admin.from('assessment_images').select('id').eq('assessment_id', id).single()
    expect((await call('account', { action: 'photo-file', id: image!.id }, c)).status).toBe(200)
    expect((await call('account', { action: 'photo-file', id: image!.id }, other)).status).toBe(404)
  })
})

describe('clinic invitations', () => {
  it('sets up the account once, then the link is gone', async () => {
    const boss = await newStaff('fn-boss', 'super_admin')
    const token = randomBytes(32).toString('base64url')
    const email = `fn-join-${crypto.randomUUID().slice(0, 8)}@example.com`
    const { error } = await boss.client.rpc('admin_add_clinic', {
      p_name: 'Function Clinic', p_country: 'MY', p_purchase_reference: '', p_full_name: 'Dr Test', p_email: email,
      p_token_hash: createHash('sha256').update(token).digest('hex'),
    })
    expect(error).toBeNull()

    expect(await (await call('account', { action: 'invite', token })).json()).toMatchObject({ email, clinic_name: 'Function Clinic' })
    expect((await call('account', { action: 'join', token, password: 'short' })).status).toBe(400)
    expect((await call('account', { action: 'join', token, password: 'Test-password-123' })).status).toBe(200)
    expect((await anonClient().auth.signInWithPassword({ email, password: 'Test-password-123' })).error).toBeNull()
    expect((await call('account', { action: 'join', token, password: 'Test-password-123' })).status).toBe(404)
    expect((await call('account', { action: 'invite', token })).status).toBe(404)
  })
})

describe('deletion', () => {
  it('is carried out only by the administrator, and only when it was asked for', async () => {
    const c = await registeredCustomer('fn-delete')
    await scanned(c)
    await c.client.rpc('request_deletion', { p_scope: 'account', p_target: null, p_reason: null })
    const { data: request } = await admin.from('deletion_requests').select('id').eq('customer_id', c.id).single()
    const finish = (user: TestUser, id = request!.id) => call('account', { action: 'finish-deletion', id }, user)

    expect((await finish(c)).status).toBe(404)
    expect((await finish(await newUser('fn-nobody'))).status).toBe(404)
    const boss = await newStaff('fn-boss-2', 'super_admin')
    expect((await finish(boss, crypto.randomUUID())).status).toBe(404)
    expect((await finish(boss)).status).toBe(200)
    expect((await admin.from('customers').select('id').eq('id', c.id)).data).toEqual([])
    expect((await admin.auth.admin.getUserById(c.id)).data.user).toBeNull()
  })
})

describe('daily job', () => {
  it('runs only with the key the database made', async () => {
    expect((await call('daily', {})).status).toBe(401)
    expect((await fetch(`${FUNCTIONS}/daily`, { method: 'POST', headers: { 'x-job-key': 'guess' } })).status).toBe(401)
  })
})
