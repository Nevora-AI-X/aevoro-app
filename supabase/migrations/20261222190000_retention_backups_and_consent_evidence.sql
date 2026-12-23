-- Unused accounts are reminded and deleted by a daily job, with legal holds; a small proof of consent
-- outlives the account; and each backup leaves a record, so a missed one is noticed.

-- 1. A documented reason to keep a customer's record. While it is active nothing can delete the account.
create table public.legal_holds (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  reason text not null check (char_length(btrim(reason)) between 10 and 500),
  placed_by uuid,
  placed_at timestamptz not null default now(),
  released_by uuid,
  released_at timestamptz
);
create unique index legal_holds_one_active on public.legal_holds (customer_id) where released_at is null;
alter table public.legal_holds enable row level security;
revoke all on public.legal_holds from anon, authenticated;
grant select, insert, update, delete on public.legal_holds to service_role;

create function public.on_legal_hold(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.legal_holds h where h.customer_id = p_customer and h.released_at is null)
$$;

create function public.admin_place_hold(p_customer_code text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.assert_super_admin();
  select id into v_id from public.customers where customer_code = upper(btrim(p_customer_code)) for update;
  if v_id is null then
    raise exception 'Customer not found' using errcode = 'P0001';
  end if;
  if public.on_legal_hold(v_id) then
    raise exception 'This customer already has a hold' using errcode = 'P0001';
  end if;
  insert into public.legal_holds (customer_id, reason, placed_by) values (v_id, btrim(p_reason), auth.uid());
  perform public.log_admin_action('legal_hold_placed', 'customers', v_id);
end;
$$;

create function public.admin_release_hold(p_hold uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid;
begin
  perform public.assert_super_admin();
  update public.legal_holds set released_at = now(), released_by = auth.uid()
  where id = p_hold and released_at is null returning customer_id into v_customer;
  if v_customer is null then
    raise exception 'This hold is no longer active' using errcode = 'P0001';
  end if;
  perform public.log_admin_action('legal_hold_released', 'customers', v_customer);
end;
$$;

create function public.admin_holds()
returns table (id uuid, customer_code text, full_name text, reason text, placed_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select h.id, c.customer_code, p.full_name, h.reason, h.placed_at
  from public.legal_holds h
  join public.customers c on c.id = h.customer_id
  left join public.current_profiles p on p.customer_id = c.id
  where h.released_at is null
  order by h.placed_at;
end;
$$;

-- 2. Proof of consent kept after deletion: which consents, when, and under which wording. No name,
-- contact detail, photo or result. The email is kept only as a fingerprint, to match a later complaint.
create table public.consent_evidence (
  id uuid primary key default gen_random_uuid(),
  customer_code text not null,
  email_fingerprint text,
  consents jsonb not null,
  account_deleted_at timestamptz not null default now(),
  keep_until timestamptz not null
);
create index consent_evidence_keep_until on public.consent_evidence (keep_until);
alter table public.consent_evidence enable row level security;
revoke all on public.consent_evidence from anon, authenticated;
grant select, insert, delete on public.consent_evidence to service_role;

insert into public.retention_settings (key, value, description) values
  ('consent_evidence_months', 72, 'Months the proof of consent is kept after an account is deleted'),
  ('inactivity_followup_days', 23, 'Days after the first reminder before the second one is sent')
on conflict (key) do nothing;
update public.retention_settings set value = 30 where key = 'backup_rolloff_days';

-- Runs for every way an account can be deleted, in the same transaction as the deletion.
create function public.tg_customer_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.on_legal_hold(old.id) then
    raise exception 'This account is on legal hold and can''t be deleted' using errcode = 'P0001';
  end if;
  insert into public.consent_evidence (customer_code, email_fingerprint, consents, keep_until)
  select old.customer_code,
    (select encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex') from auth.users u where u.id = old.id),
    coalesce((select jsonb_agg(jsonb_build_object('type', c.consent_type, 'granted', c.granted,
      'version', c.notice_version, 'at', c.created_at) order by c.seq)
      from public.customer_consents c where c.customer_id = old.id), '[]'),
    now() + make_interval(months => public.retention_value('consent_evidence_months', 72));
  delete from public.legal_holds where customer_id = old.id;
  return old;
end;
$$;
create trigger customers_before_delete before delete on public.customers
  for each row execute function public.tg_customer_before_delete();

-- 3. The daily job. It reminds, reminds again a week before the end, and starts the deletion.
alter table public.inactivity_reminders
  alter column reminded_at drop not null,
  alter column reminded_at drop default,
  add column followup_at timestamptz,
  add column failed_attempts integer not null default 0,
  add column last_failed_at timestamptz,
  add column last_error text;

-- One definition of "unused" for the administrator's page and the job. "clinic_records" marks accounts
-- that hold a clinic's own entries: a person decides about those.
create function public.unused_accounts()
returns table (
  customer_id uuid, customer_code text, full_name text, email text, last_active timestamptz,
  reminded_at timestamptz, delete_from timestamptz, followup_at timestamptz, failed_attempts integer, clinic_records boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.customer_code, p.full_name, u.email::text, a.last_active, r.reminded_at,
    r.reminded_at + make_interval(days => public.retention_value('inactivity_notice_days', 30)),
    r.followup_at, coalesce(f.failed_attempts, 0),
    exists (select 1 from public.treatment_sessions t where t.customer_id = c.id)
      or exists (select 1 from public.consultation_notes n where n.customer_id = c.id)
      or exists (select 1 from public.action_plans n where n.customer_id = c.id)
      or exists (select 1 from public.treatment_photos n where n.customer_id = c.id)
  from public.customers c
  join auth.users u on u.id = c.id
  cross join lateral (select public.customer_last_active(c.id) as last_active) a
  left join public.current_profiles p on p.customer_id = c.id
  -- A reminder sent before the customer last came back doesn't count.
  left join public.inactivity_reminders r on r.customer_id = c.id and r.reminded_at > a.last_active
  left join public.inactivity_reminders f on f.customer_id = c.id
  where c.status = 'active'
    and a.last_active < now() - make_interval(months => public.retention_value('inactive_months', 24))
    and not exists (select 1 from public.clinic_users s where s.id = c.id)
    and not public.on_legal_hold(c.id)
$$;

drop function public.admin_inactive_accounts();
create function public.admin_inactive_accounts()
returns table (
  customer_id uuid, customer_code text, full_name text, email text, last_active timestamptz,
  reminded_at timestamptz, delete_from timestamptz, failed_attempts integer, clinic_records boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select a.customer_id, a.customer_code, a.full_name, a.email, a.last_active, a.reminded_at, a.delete_from, a.failed_attempts, a.clinic_records
  from public.unused_accounts() a order by a.last_active;
end;
$$;

create or replace function public.admin_record_reminder(p_customer uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.admin_inactive_accounts() i where i.customer_id = p_customer) then
    raise exception 'This account is no longer unused' using errcode = 'P0001';
  end if;
  -- Recording it twice must not restart the notice period.
  if exists (select 1 from public.admin_inactive_accounts() i where i.customer_id = p_customer and i.reminded_at is not null) then
    return;
  end if;
  insert into public.inactivity_reminders (customer_id, reminded_at, reminded_by) values (p_customer, now(), auth.uid())
  on conflict (customer_id) do update set reminded_at = now(), reminded_by = excluded.reminded_by, followup_at = null, failed_attempts = 0, last_error = null;
  perform public.log_admin_action('inactivity_reminder', 'customers', p_customer);
end;
$$;

-- What the job has to do today, one step per account.
create function public.retention_due()
returns table (customer_id uuid, full_name text, email text, last_active timestamptz, delete_from timestamptz, step text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.customer_id, a.full_name, a.email, a.last_active, a.delete_from,
    case
      when a.reminded_at is null then 'remind'
      when a.delete_from <= now() then 'delete'
      else 'follow_up'
    end
  from public.unused_accounts() a
  where a.reminded_at is null
    or (a.delete_from <= now() and not a.clinic_records)
    or (a.followup_at is null and a.delete_from > now()
        and a.reminded_at <= now() - make_interval(days => public.retention_value('inactivity_followup_days', 23)))
  order by a.last_active
$$;

-- Records what happened to one email. A failed email never starts the notice period; the next run tries again.
create function public.retention_email_result(p_customer uuid, p_step text, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step not in ('remind', 'follow_up') then
    raise exception 'Unknown step' using errcode = 'P0001';
  end if;
  insert into public.inactivity_reminders (customer_id) values (p_customer) on conflict (customer_id) do nothing;
  if p_error is not null then
    update public.inactivity_reminders
    set failed_attempts = failed_attempts + 1, last_failed_at = now(), last_error = left(p_error, 200)
    where customer_id = p_customer;
  elsif p_step = 'remind' then
    update public.inactivity_reminders
    set reminded_at = now(), reminded_by = null, followup_at = null, failed_attempts = 0, last_error = null
    where customer_id = p_customer;
  else
    update public.inactivity_reminders set followup_at = now(), failed_attempts = 0, last_error = null where customer_id = p_customer;
  end if;
  insert into public.audit_logs (actor_kind, action, target_table, target_id, customer_code, detail)
  values ('system', case when p_error is null then 'inactivity_email_sent' else 'inactivity_email_failed' end, 'customers', p_customer,
    (select c.customer_code from public.customers c where c.id = p_customer), jsonb_build_object('step', p_step));
end;
$$;

-- Checks everything again and puts the account on the deletion list. Used by the job and the administrator.
create function public.start_unused_deletion(p_customer uuid, p_actor uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.customers;
  v_reminded timestamptz;
  v_id uuid;
begin
  select * into v from public.customers where id = p_customer for update;
  select a.reminded_at into v_reminded from public.unused_accounts() a
  where a.customer_id = p_customer and a.delete_from <= now() and (p_actor is not null or not a.clinic_records);
  if v_reminded is null then
    raise exception 'This account is in use, or its notice period is not over' using errcode = 'P0001';
  end if;
  update public.customers set status = 'deletion_pending' where id = p_customer;
  insert into public.deletion_requests (customer_id, customer_code, scope, reason, requested_by)
  values (p_customer, v.customer_code, 'account',
          'Unused account, reminder sent ' || to_char(v_reminded at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY')
            || '. Started by AEVORO, not by the customer.', p_customer)
  returning id into v_id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, customer_code)
  values (p_actor, case when p_actor is null then 'system' else 'staff' end, 'inactive_deletion_started', 'customers', p_customer, v.customer_code);
  return v_id;
end;
$$;

create or replace function public.admin_request_inactive_deletion(p_customer uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  perform public.start_unused_deletion(p_customer, auth.uid());
end;
$$;

-- 4. One row for each backup, good or failed.
create table public.backup_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  ok boolean not null,
  bytes bigint,
  stored_files integer,
  detail text check (char_length(detail) <= 300)
);
alter table public.backup_runs enable row level security;
revoke all on public.backup_runs from anon, authenticated;
grant select, insert on public.backup_runs to service_role;

create function public.admin_backup_status()
returns table (last_good timestamptz, last_failed timestamptz, last_failure text, overdue boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform public.assert_super_admin();
  end if;
  return query
  select g.at, f.at, f.detail, coalesce(g.at < now() - interval '26 hours', true)
  from (select max(b.finished_at) as at from public.backup_runs b where b.ok) g
  left join lateral (
    select b.finished_at as at, b.detail from public.backup_runs b
    where not b.ok and b.finished_at > coalesce(g.at, '-infinity') order by b.id desc limit 1
  ) f on true;
end;
$$;

-- 5. The nightly clean-up also removes expired proof of consent and old backup records.
create or replace function public.purge_old_security_records()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before timestamptz := now() - make_interval(months => greatest(public.retention_value('audit_log_months', 24), 1));
  v_removed integer;
begin
  perform set_config('aevoro.deletion_process', 'on', true);
  delete from public.audit_logs where created_at < v_before;
  get diagnostics v_removed = row_count;
  perform set_config('aevoro.deletion_process', 'off', true);
  delete from public.consent_evidence where keep_until < now();
  delete from public.backup_runs where finished_at < v_before;
  -- The sign-in service keeps its own log, with email and IP addresses.
  if has_table_privilege('auth.audit_log_entries', 'delete') then
    delete from auth.audit_log_entries where created_at < v_before;
  end if;
  if v_removed > 0 then
    insert into public.audit_logs (actor_kind, action, target_table, detail)
    values ('system', 'old_records_removed', 'audit_logs', jsonb_build_object('removed', v_removed));
  end if;
  return v_removed;
end;
$$;

-- 6. Privileges. No function in this schema is open to visitors who aren't signed in, unless listed.
revoke all on function
  public.on_legal_hold(uuid), public.admin_place_hold(text, text), public.admin_release_hold(uuid), public.admin_holds(),
  public.tg_customer_before_delete(), public.unused_accounts(), public.admin_inactive_accounts(), public.retention_due(),
  public.retention_email_result(uuid, text, text), public.start_unused_deletion(uuid, uuid), public.admin_backup_status()
from public, anon, authenticated;
grant execute on function
  public.admin_place_hold(text, text), public.admin_release_hold(uuid), public.admin_holds(), public.admin_inactive_accounts(), public.admin_backup_status()
to authenticated;
grant execute on function
  public.on_legal_hold(uuid), public.retention_due(), public.retention_email_result(uuid, text, text),
  public.start_unused_deletion(uuid, uuid), public.admin_backup_status()
to service_role;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
