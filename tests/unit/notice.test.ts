import { describe, expect, it } from 'vitest'
import { CONSENTS, FAQ, NOTICE, PHOTO_DISCLOSURE } from '@/lib/notice'
import { COUNTRIES } from '@/lib/options'
import { registrationSchema } from '@/lib/validation'

describe('privacy notice', () => {
  it('has the same sections, lists and blanks in both languages', () => {
    const shape = (sections: (typeof NOTICE)['en' | 'ms']) =>
      sections.map((s) => s.body.map((b) => {
        const text = JSON.stringify(b)
        return [typeof b === 'string' ? 'text' : b.list.map((l) => (typeof l === 'string' ? 'line' : 'label')), text.match(/\[[^\]"]+\]/g)?.length ?? 0].flat()
      }).map((x) => x.join()))
    expect(shape(NOTICE.ms)).toEqual(shape(NOTICE.en))
    expect(FAQ.ms).toHaveLength(FAQ.en.length)
    expect(PHOTO_DISCLOSURE.ms).toHaveLength(PHOTO_DISCLOSURE.en.length)
  })

  it('has wording in both languages for every consent', () => {
    for (const c of Object.values(CONSENTS)) {
      expect(c.en).toBeTruthy()
      expect(c.ms).toBeTruthy()
      expect(c.ms).not.toBe(c.en)
    }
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
  it('is open to people in Malaysia only', () => {
    for (const { value } of COUNTRIES) {
      expect(registrationSchema.safeParse({ ...form, country: value }).success).toBe(value === 'MY')
    }
  })
})
