import { describe, expect, it } from 'vitest'
import { attachmentHeader, reportFileName } from '@/lib/report/file-name'
import { cleanQuery, clientMatches, reportMatches } from '@/lib/report-search'

// 20 December 2026, 14:05 in Kuala Lumpur
const report = {
  full_name_at_assessment: 'Siti Aishah binti Ahmad',
  report_number: 'AEVORO-R-2026-000012',
  assessed_at: '2026-12-20T06:05:00Z',
  customer_code: 'AEVORO-000007',
}

describe('report search', () => {
  it('finds a report by name, in any letter case and with extra spaces', () => {
    expect(reportMatches(report, 'siti')).toBe(true)
    expect(reportMatches(report, '  SITI   aishah ')).toBe(true)
    expect(reportMatches(report, 'aishah siti')).toBe(true)
    expect(reportMatches(report, 'nurul')).toBe(false)
  })

  it('ignores accents', () => {
    expect(reportMatches({ ...report, full_name_at_assessment: 'Zoë Tan' }, 'zoe')).toBe(true)
  })

  it('finds a report by report number or part of it, and by Customer ID', () => {
    expect(reportMatches(report, 'AEVORO-R-2026-000012')).toBe(true)
    expect(reportMatches(report, '000012')).toBe(true)
    expect(reportMatches(report, 'aevoro-000007')).toBe(true)
    expect(reportMatches(report, '000013')).toBe(false)
  })

  it('still finds reports issued with the earlier AEVORA prefix', () => {
    expect(reportMatches({ ...report, report_number: 'AEVORA-R-2026-000001' }, 'AEVORA-R-2026-000001')).toBe(true)
  })

  it('finds a report by its date in Malaysia time, in the forms people type', () => {
    for (const q of ['20 December 2026', '20 dec 2026', 'december 2026', '2026-12-20', '20/12/2026', '20-12-2026', '20.12.2026'])
      expect(reportMatches(report, q), q).toBe(true)
    expect(reportMatches(report, '19/12/2026')).toBe(false)
    // 23:30 UTC on 19 December is already 20 December in Kuala Lumpur
    expect(reportMatches({ ...report, assessed_at: '2026-12-19T23:30:00Z' }, '20/12/2026')).toBe(true)
  })

  it('combines words: every word must match', () => {
    expect(reportMatches(report, 'siti 2026-12-20')).toBe(true)
    expect(reportMatches(report, 'siti 2026-12-21')).toBe(false)
  })

  it('finds clients by name or Customer ID', () => {
    expect(clientMatches({ full_name: 'Siti Aishah', customer_code: 'AEVORO-000001' }, 'aishah')).toBe(true)
    expect(clientMatches({ full_name: 'Siti Aishah', customer_code: 'AEVORA-000001' }, 'aevora-000001')).toBe(true)
    expect(clientMatches({ full_name: 'Siti Aishah', customer_code: 'AEVORO-000001' }, 'lim')).toBe(false)
  })

  it('cleans what was typed', () => {
    expect(cleanQuery('  a   b ')).toBe('a b')
    expect(cleanQuery(['a'])).toBe('')
    expect(cleanQuery('x'.repeat(200))).toHaveLength(80)
  })
})

describe('PDF file name', () => {
  it('has the name, the Malaysian date and the report number', () => {
    expect(reportFileName(report)).toBe('AEVORO report - Siti Aishah binti Ahmad - 2026-12-20 - AEVORO-R-2026-000012.pdf')
  })

  it('drops characters that are not allowed in file names', () => {
    expect(reportFileName({ ...report, full_name_at_assessment: 'A/B: "C"' })).toBe(
      'AEVORO report - A B C - 2026-12-20 - AEVORO-R-2026-000012.pdf',
    )
  })

  it('keeps names as written for modern browsers, with a plain copy for old ones', () => {
    const header = attachmentHeader(reportFileName({ ...report, full_name_at_assessment: "Nur'ain Zoë 陈美玲" }))
    expect(header).toContain('filename="AEVORO report - Nur\'ain Zoe ___ - 2026-12-20 - AEVORO-R-2026-000012.pdf"')
    expect(header).toContain("filename*=UTF-8''AEVORO%20report%20-%20Nur%27ain%20Zo%C3%AB%20%E9%99%88%E7%BE%8E%E7%8E%B2%20-")
    expect(header).not.toMatch(/[^\x20-\x7e]/)
  })
})

describe('WhatsApp number from the profile', () => {
  it('reads Malaysian and Singapore numbers as people type them', async () => {
    const { whatsappNumber } = await import('@/lib/phone')
    expect(whatsappNumber('012-345 6789', 'MY')).toBe('60123456789')
    expect(whatsappNumber('+60 12-345 6789', 'MY')).toBe('60123456789')
    expect(whatsappNumber('60123456789', 'MY')).toBe('60123456789')
    expect(whatsappNumber('0060 12 345 6789', 'MY')).toBe('60123456789')
    expect(whatsappNumber('9123 4567', 'SG')).toBe('6591234567')
    expect(whatsappNumber('6512 3456', 'SG')).toBe('6565123456')
    expect(whatsappNumber('+65 9123 4567', 'MY')).toBe('6591234567')
  })

  it('gives up rather than guess', async () => {
    const { whatsappNumber } = await import('@/lib/phone')
    expect(whatsappNumber('', 'MY')).toBeNull()
    expect(whatsappNumber('12345', 'ZZ')).toBeNull()
    expect(whatsappNumber('+123', 'MY')).toBeNull()
  })
})
