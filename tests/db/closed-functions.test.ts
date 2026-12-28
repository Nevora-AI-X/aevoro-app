import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { anonClient, DEMO_CLINIC, newStaff, registeredCustomer, type TestUser } from './helpers'

const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const rows = (text: string) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', text]).toString().trim().split('\n').filter(Boolean)
const FIVE = ['tg_action_plan_check', 'tg_assessment_face_areas', 'tg_consultation_answer_check', 'tg_quotation_guard', 'tg_quotation_number']
const SERVER_ONLY = ['execute_deletion', 'record_assessment', 'record_clinic_assessment', 'retention_due', 'start_unused_deletion', 'expired_assessments', 'remove_expired_assessment', 'purge_old_security_records', 'ai_allowance', 'remove_sign_in_log', 'newsletter_join', 'newsletter_not_sent', 'newsletter_check', 'newsletter_order', 'newsletter_stop', 'shop_order_start', 'shop_order_session', 'shop_order_close', 'shop_order_paid', 'shop_order_notified']

describe('database functions that only the server or the database itself may run', () => {
  it('refuse visitors, customers, clinics and the administrator', async () => {
    const people: Record<string, Pick<TestUser, 'client'>> = {
      visitor: { client: anonClient() },
      customer: await registeredCustomer('cf'),
      clinic: await newStaff('cf', 'clinic_professional', DEMO_CLINIC),
      administrator: await newStaff('cfa', 'super_admin'),
    }
    const args = rows(`select proname || '|' || coalesce(array_to_string(proargnames[1:pronargs], ','), '') from pg_proc where pronamespace = 'public'::regnamespace and proname = any (array['${[...FIVE, ...SERVER_ONLY].join("','")}'])`)
      .map((r) => r.split('|'))
    expect(args.map(([n]) => n).sort()).toEqual([...FIVE, ...SERVER_ONLY].sort())
    for (const [who, { client }] of Object.entries(people)) {
      for (const [name, names] of args) {
        const { error } = await client.rpc(name, Object.fromEntries(names.split(',').filter(Boolean).map((n) => [n, null])))
        expect(['42501', 'PGRST202'], `${who} called ${name}: ${error?.code} ${error?.message}`).toContain(error?.code)
      }
    }
  })

  it('includes every trigger function', () => {
    expect(rows(`select p.proname || ' ' || r.rolname from pg_proc p, pg_roles r where p.pronamespace = 'public'::regnamespace
      and p.prorettype = 'trigger'::regtype and r.rolname in ('anon', 'authenticated') and has_function_privilege(r.oid, p.oid, 'execute')`)).toEqual([])
  })

  it('leaves visitors who are not signed in with no function that runs with extra rights', () => {
    expect(rows(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('anon', oid, 'execute')`)).toEqual([])
  })

  it('keeps row-level security on for every table and no store public', () => {
    expect(rows(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).toEqual([])
    expect(rows(`select id from storage.buckets where public`)).toEqual([])
  })
})
