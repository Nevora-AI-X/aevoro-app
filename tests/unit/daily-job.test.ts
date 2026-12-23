import { beforeEach, describe, expect, it, vi } from 'vitest'

const unsaved = vi.fn()
const unused = vi.fn()
const backups = vi.fn()
const mailer = vi.fn()
vi.mock('@/lib/retention', () => ({ removeUnsavedAnalyses: unsaved, runRetention: unused, warnAboutBackups: backups }))
vi.mock('@/lib/mail', () => ({ mailer }))
const { runDailyJob } = await import('@/lib/daily-job')

const admin = {} as never
const send = vi.fn()

describe('the daily job', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mailer.mockReturnValue(send)
    unsaved.mockResolvedValue({ removed: 1, failed: 0 })
    unused.mockResolvedValue({ reminded: 0, followed_up: 0, deleted: 0, failed: 0 })
    backups.mockResolvedValue(false)
  })

  it('runs every part and points reminders at the sign-in page', async () => {
    expect(await runDailyJob(admin, 'https://app.example.com/', 'owner@example.com')).toMatchObject({ ok: true, unsaved: { removed: 1 }, backup_warning_sent: false })
    expect(unused).toHaveBeenCalledWith(admin, send, 'https://app.example.com/login')
    expect(backups).toHaveBeenCalledWith(admin, send, 'owner@example.com')
  })

  it('still removes unsaved analyses when no mailbox is set, and reports the failure', async () => {
    mailer.mockReturnValue(null)
    const result = await runDailyJob(admin, 'https://app.example.com', 'owner@example.com')
    expect(result).toMatchObject({ ok: false, unsaved: { removed: 1 }, unused: 'failed', backup_warning_sent: 'failed' })
  })

  it('goes on after one part breaks, and counts a partial failure as a failure', async () => {
    unsaved.mockRejectedValue(new Error('storage is down'))
    expect(await runDailyJob(admin, 'https://app.example.com', 'owner@example.com')).toMatchObject({ ok: false, unsaved: 'failed', backup_warning_sent: false })
    unsaved.mockResolvedValue({ removed: 0, failed: 2 })
    expect((await runDailyJob(admin, 'https://app.example.com', 'owner@example.com')).ok).toBe(false)
  })
})
