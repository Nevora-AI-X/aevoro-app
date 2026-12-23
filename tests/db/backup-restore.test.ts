import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { carryOutDeletion } from '@/lib/deletion'
import { admin, completeAssessment, newStaff, registeredCustomer, startAssessment, type TestUser } from './helpers'

// A real backup and a real restore into a second, empty Supabase stack. It runs only when that stack is given:
// RESTORE_DB_URL, RESTORE_SUPABASE_URL, RESTORE_SECRET_KEY, and RESTORE_PG_TOOLS / PG_TOOLS for the database tools.
const ready = Boolean(process.env.RESTORE_DB_URL && process.env.RESTORE_SUPABASE_URL && process.env.RESTORE_SECRET_KEY)
const run = promisify(execFile)
const photo = Buffer.from('/9j/4AAQSkZJRg==', 'base64')

/** Asks a database directly, for what the API is not allowed to read. */
async function psql(tools: string | undefined, url: string, text: string) {
  const [cmd, ...args] = [...(tools ? tools.split(' ') : []), 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', url, '-c', text]
  return (await run(cmd, args)).stdout.trim()
}

describe.skipIf(!ready)('backup and restore', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aevoro-backup-test-'))
  const keyFile = join(dir, 'key.txt')
  const env = () => ({
    ...process.env,
    BACKUP_DB_URL: process.env.BACKUP_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/postgres',
    BACKUP_DIR: join(dir, 'store'),
    BACKUP_KEEP_DAYS: '30',
  })
  const backup = (extra: Record<string, string> = {}) => run('node', ['scripts/backup/backup.mjs'], { env: { ...env(), BACKUP_AGE_RECIPIENT: recipient, ...extra } })
  const restore = (file: string, ledger: string, extra: Record<string, string> = {}) =>
    run('node', ['scripts/backup/restore.mjs', file, ledger], {
      env: { ...env(), PG_TOOLS: process.env.RESTORE_PG_TOOLS ?? '', RESTORE_DB_URL: process.env.RESTORE_DB_URL!, LIVE_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL!, BACKUP_AGE_KEY_FILE: keyFile, ...extra },
    })
  let recipient = ''

  const withPhoto = async (label: string) => {
    const c = await registeredCustomer(label)
    const a = await startAssessment(c.id)
    await completeAssessment(a.id)
    const path = `${c.id}/${crypto.randomUUID()}.jpg`
    await admin.storage.from('assessment-images').upload(path, photo, { contentType: 'image/jpeg' })
    return { ...c, assessment: a.id as string, path }
  }
  const healthAnswer = async (c: TestUser & { assessment: string }) => {
    await c.client.rpc('set_consent', { p_type: 'health_information', p_granted: true, p_notice_version: 'test' })
    const { data } = await c.client.from('consultations').insert({ customer_id: c.id, assessment_id: c.assessment, form_version: 'test-1', started_by: c.id }).select('id').single()
    const { error } = await c.client.from('consultation_answers').insert({ consultation_id: data!.id, customer_id: c.id, question_key: 'health_allergies', answer: 'yes', is_health: true, answered_by: c.id })
    if (error) throw error
  }

  it('brings everything back except what was deleted or withdrawn after the backup', async () => {
    execFileSync('age-keygen', ['-o', keyFile], { stdio: 'pipe' })
    recipient = readFileSync(keyFile, 'utf8').match(/public key: (\S+)/)![1]
    const [deleted, kept, withdrew] = [await withPhoto('bdel'), await withPhoto('bkeep'), await withPhoto('bwith')]
    await healthAnswer(withdrew)
    const boss = await newStaff('bboss', 'super_admin')
    const reader = `reader-${crypto.randomUUID()}@example.com`
    const live = (text: string) => psql(process.env.PG_TOOLS, env().BACKUP_DB_URL, text)
    const restored = (text: string) => psql(process.env.RESTORE_PG_TOOLS, process.env.RESTORE_DB_URL!, text)
    await live(`insert into public.newsletter_subscribers (email, code, notice_version, confirmed_at) values ('${reader}', '${reader}', 'test', now())`)

    // 1. Backup while all three are customers.
    const first = JSON.parse((await backup()).stdout)
    expect(first.ok).toBe(true)
    const file = join(dir, 'store', first.file)
    expect(statSync(file).mode & 0o077).toBe(0)
    const sealed = readFileSync(file)
    expect(sealed.subarray(0, 21).toString()).toBe('age-encryption.org/v1')
    for (const secret of [deleted.email, kept.email, 'Test Customer']) expect(sealed.includes(secret)).toBe(false)

    // 2. One customer is deleted and one withdraws health consent. An expired backup is lying around.
    const { data: request } = await deleted.client.rpc('request_deletion', { p_scope: 'account', p_target: null, p_reason: null })
    await carryOutDeletion(admin, request, boss.id)
    await withdrew.client.rpc('set_consent', { p_type: 'health_information', p_granted: false, p_notice_version: 'test' })
    await live(`update public.newsletter_subscribers set stopped_at = now() where email = '${reader}'`)
    const old = new Date(Date.now() - 31 * 86400e3).toISOString().replace(/[:.]/g, '-')
    const recent = new Date(Date.now() - 29 * 86400e3).toISOString().replace(/[:.]/g, '-')
    for (const at of [old, recent]) writeFileSync(join(dir, 'store', `aevoro-${at}.tar.age`), 'x')

    // 3. The next backup removes the expired one, keeps the others and has the newest ledger.
    const second = JSON.parse((await backup()).stdout)
    expect(second.old_backups_removed).toBe(1)
    const names = readdirSync(join(dir, 'store'))
    expect(names).not.toContain(`aevoro-${old}.tar.age`)
    expect(names).toEqual(expect.arrayContaining([`aevoro-${recent}.tar.age`, first.file, second.file, 'latest-ledger.tar.age']))
    const ledger = join(dir, 'store', 'latest-ledger.tar.age')

    // 4. It refuses the live project, a wrong key and a damaged file.
    await expect(restore(file, ledger, { RESTORE_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL! })).rejects.toThrow(/live project/)
    const wrongKey = join(dir, 'wrong.txt')
    execFileSync('age-keygen', ['-o', wrongKey], { stdio: 'pipe' })
    await expect(restore(file, ledger, { BACKUP_AGE_KEY_FILE: wrongKey })).rejects.toThrow(/could not be opened/)
    const damaged = join(dir, 'damaged.age')
    const bytes = Buffer.from(sealed)
    bytes[Math.floor(bytes.length / 2)] ^= 1
    writeFileSync(damaged, bytes)
    await expect(restore(damaged, ledger)).rejects.toThrow()

    // 5. The FIRST backup, in which the deleted customer still exists, goes into the empty stack.
    const result = JSON.parse((await restore(file, ledger)).stdout)
    console.log('BACKUP', JSON.stringify(first))
    console.log('RESTORE', JSON.stringify(result))
    expect(result).toMatchObject({ ok: true, tables_checked: expect.any(Number) })

    const copy = createClient(process.env.RESTORE_SUPABASE_URL!, process.env.RESTORE_SECRET_KEY!, { auth: { persistSession: false } })
    const inCopy = async (c: { id: string }) => ({
      record: (await copy.from('customers').select('id').eq('id', c.id)).data?.length,
      profile: (await copy.from('customer_profiles').select('id').eq('customer_id', c.id)).data?.length,
      signIn: Boolean((await copy.auth.admin.getUserById(c.id)).data.user),
      files: (await copy.storage.from('assessment-images').list(c.id)).data?.length,
    })
    expect(await inCopy(deleted)).toEqual({ record: 0, profile: 0, signIn: false, files: 0 })
    expect(await inCopy(kept)).toEqual({ record: 1, profile: 1, signIn: true, files: 1 })
    const { data: same } = await copy.storage.from('assessment-images').download(kept.path)
    expect(Buffer.from(await same!.arrayBuffer()).equals(photo)).toBe(true)
    expect((await copy.from('consultation_answers').select('id').eq('customer_id', withdrew.id)).data).toEqual([])
    expect((await copy.from('current_consents').select('granted').eq('customer_id', withdrew.id).eq('consent_type', 'health_information').single()).data).toEqual({ granted: false })

    expect(await restored(`select stopped_at is not null from public.newsletter_subscribers where email = '${reader}'`)).toBe('t')

    // 6. People can sign in to the copy with their own password, and the access rules came back with it.
    const visitor = () => createClient(process.env.RESTORE_SUPABASE_URL!, process.env.RESTORE_PUBLISHABLE_KEY!, { auth: { persistSession: false } })
    const again = visitor()
    expect((await again.auth.signInWithPassword({ email: kept.email, password: 'Test-password-123' })).error).toBeNull()
    expect((await again.from('customers').select('id')).data).toEqual([{ id: kept.id }])
    expect((await visitor().from('customers').select('id')).data ?? []).toEqual([])
    expect((await visitor().auth.signInWithPassword({ email: deleted.email, password: 'Test-password-123' })).error).not.toBeNull()

    // 7. What lives outside the public schema came back too: the stores' limits and the scheduled clean-up.
    expect(result.settings_restored).toBe(true)
    for (const bucket of ['assessment-images', 'reports']) {
      const [{ data: live }, { data: back }] = await Promise.all([admin.storage.getBucket(bucket), copy.storage.getBucket(bucket)])
      expect(back).toMatchObject({ public: false, file_size_limit: live!.file_size_limit, allowed_mime_types: live!.allowed_mime_types })
    }
    expect(await restored('select jobname, command from cron.job')).toContain('purge-old-security-records|select public.purge_old_security_records()')

    // 8. A second restore over existing data is refused.
    await expect(restore(file, ledger)).rejects.toThrow(/already has accounts/)
  }, 600_000)

  it('records a failure with its reason, without the database address', async () => {
    await expect(backup({ BACKUP_DB_URL: 'postgresql://postgres:secret-word@127.0.0.1:1/postgres' })).rejects.toThrow(/Backup failed/)
    const { data } = await admin.from('backup_runs').select('ok, detail').order('id', { ascending: false }).limit(1).single()
    expect(data?.ok).toBe(false)
    expect(data?.detail).not.toContain('secret-word')
  })
})
