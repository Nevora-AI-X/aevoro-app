import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONSENTS, SHARING, sharingWording, WORDING_VERSION } from '@/lib/notice'
import { COUNTRIES } from '@/lib/options'
import { registrationSchema } from '@/lib/validation'

const sql = readdirSync('supabase/migrations').sort().map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n')
const stored = [...sql.matchAll(/^ {2}\('(\w+)', '([^']+)', '((?:[^']|'')*)'\)/gm)]
  .filter((m) => m[2] === WORDING_VERSION)
  .map((m) => [m[1], m[3].replaceAll("''", "'")])

describe('consent wording', () => {
  it('is on the page exactly as the database stores it', () => {
    expect(Object.fromEntries(stored)).toEqual(Object.fromEntries(Object.entries(CONSENTS).map(([k, c]) => [k, c.wording])))
  })

  it('names the clinic and only what was chosen', () => {
    const text = sharingWording('Klinik Contoh', ['profile', 'reports'])
    expect(text).toContain('with Klinik Contoh through')
    expect(text).not.toMatch(/\[|original photographs|health/)
    for (const s of SHARING) expect(sql).toContain(`when '${s.key}' then '${s.label}'`)
  })

  it('does not call reading the notice a consent', () => {
    expect(Object.keys(CONSENTS)).not.toContain('privacy_notice')
  })
})

describe('registration', () => {
  const form = {
    fullName: 'Test Person', age: '34', mobile: '+60 12-345 6789', country: 'MY', mainConcerns: ['pores'],
    consentPrivacy: 'on', consentImages: 'on', consentReports: 'on', consentTransfer: 'on',
  }
  it('needs the overseas transfer consent', () => {
    expect(registrationSchema.safeParse(form).success).toBe(true)
    expect(registrationSchema.safeParse({ ...form, consentTransfer: undefined }).success).toBe(false)
  })
  it('does not make saving photos or marketing a condition', () => {
    expect(registrationSchema.safeParse({ ...form, consentReports: undefined, consentMarketing: undefined }).success).toBe(true)
  })
  it('is open to people in Malaysia only', () => {
    for (const { value } of COUNTRIES) {
      expect(registrationSchema.safeParse({ ...form, country: value }).success).toBe(value === 'MY')
    }
  })
})
