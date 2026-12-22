import { createHmac } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
const secretKey = process.env.SUPABASE_SECRET_KEY!

if (!url?.startsWith('http://127.0.0.1') && !url?.startsWith('http://localhost')) {
  throw new Error('Database tests only run against the local Supabase stack')
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

/** Server-side client. Bypasses row-level security, but never the permanence triggers. */
export const admin = createClient(url, secretKey, noSession)

export function anonClient(): SupabaseClient {
  return createClient(url, publishableKey, noSession)
}

export type TestUser = { id: string; email: string; client: SupabaseClient }

export async function newUser(label: string): Promise<TestUser> {
  const email = `${label}-${crypto.randomUUID().slice(0, 8)}@example.com`
  const password = 'Test-password-123'
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const client = anonClient()
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return { id: data.user.id, email, client }
}

export function registration(overrides: Record<string, unknown> = {}) {
  return {
    p_full_name: 'Test Customer',
    p_age_years: 34,
    p_mobile: '+60 12-345 6789',
    p_country: 'MY',
    p_main_concerns: ['pores', 'redness'],
    p_notice_version: '2026-12-test',
    p_consent_privacy: true,
    p_consent_image_processing: true,
    p_consent_report_storage: true,
    p_consent_overseas_transfer: true,
    ...overrides,
  }
}

export async function registeredCustomer(label: string, overrides: Record<string, unknown> = {}) {
  const user = await newUser(label)
  const { data, error } = await user.client.rpc('register_customer', registration(overrides))
  if (error) throw error
  return { ...user, code: data as string }
}

export async function latestProfile(customerId: string) {
  const { data, error } = await admin
    .from('customer_profiles')
    .select('*')
    .eq('customer_id', customerId)
    .order('version', { ascending: false })
    .limit(1)
    .single()
  if (error) throw error
  return data
}

/** Starts an assessment the way the server will in Phase 2: as the service role. */
export async function startAssessment(customerId: string) {
  const profile = await latestProfile(customerId)
  const { data, error } = await admin
    .from('skin_assessments')
    .insert({
      customer_id: customerId,
      profile_id: profile.id,
      age_at_assessment: profile.age_years,
      provider: 'demo',
      provider_model_version: 'demo-engine-1',
      is_demo: true,
      capture_quality: { passed: true },
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function completeAssessment(id: string, score = 72) {
  const { data, error } = await admin
    .from('skin_assessments')
    .update({ status: 'completed', overall_score: score, provider_result: { demo: true } })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

/** RFC 6238 code for an authenticator secret (base32), as an authenticator app would show it. */
export function totp(secret: string, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)))
  const h = createHmac('sha1', key).update(counter).digest()
  const o = h[h.length - 1] & 0xf
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0')
}

/** Turns on two-step sign-in for the user and upgrades their session to aal2. */
export async function enableTwoStep(user: TestUser) {
  const { data, error } = await user.client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Test app' })
  if (error) throw error
  const verified = await user.client.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) })
  if (verified.error) throw verified.error
}

/** A staff account. Staff rights need two-step sign-in, so it is on unless twoStep is false. */
export async function newStaff(
  label: string,
  role: 'super_admin' | 'clinic_professional',
  clinicId?: string,
  { twoStep = true }: { twoStep?: boolean } = {},
) {
  const user = await newUser(label)
  const { error } = await admin.from('clinic_users').insert({
    id: user.id,
    role,
    clinic_id: clinicId ?? null,
    full_name: `Staff ${label}`,
  })
  if (error) throw error
  if (twoStep) await enableTwoStep(user)
  return user
}

export const DEMO_CLINIC = '00000000-0000-4000-8000-000000000001'

/** Every kind of information a customer can share with a clinic. */
export const EVERYTHING = ['profile', 'reports', 'photos', 'lifestyle', 'health', 'history']
