-- Overseas transfer consent, accepting a new notice, "who opened my record", and the clean-up
-- of old security records and unused accounts.

-- 1. Registration also needs the overseas transfer consent.
drop function public.register_customer(
  text, integer, text, text, text[], text, boolean, boolean, boolean, boolean, boolean,
  text, text, text, text, text, text
);
create function public.register_customer(
  p_full_name text,
  p_age_years integer,
  p_mobile text,
  p_country text,
  p_main_concerns text[],
  p_notice_version text,
  p_consent_privacy boolean,
  p_consent_image_processing boolean,
  p_consent_report_storage boolean,
  p_consent_overseas_transfer boolean default false,
  p_consent_marketing boolean default false,
  p_consent_clinic_sharing boolean default false,
  p_gender text default null,
  p_skin_type text default null,
  p_skincare_routine text default null,
  p_sensitivities text default null,
  p_previous_treatments text default null,
  p_notes text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_code text;
begin
  if v_uid is null then
    raise exception 'Please sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from public.customers where id = v_uid) then
    raise exception 'This account is already registered' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.clinic_users where id = v_uid) then
    raise exception 'Staff accounts cannot register as customers' using errcode = 'P0001';
  end if;
  if not (coalesce(p_consent_privacy, false)
          and coalesce(p_consent_image_processing, false)
          and coalesce(p_consent_report_storage, false)
          and coalesce(p_consent_overseas_transfer, false)) then
    raise exception 'The privacy notice, photo processing, report storage and overseas transfer consents are required'
      using errcode = 'P0001';
  end if;
  if v_email is null then
    raise exception 'The account has no email address' using errcode = 'P0001';
  end if;

  insert into public.customers (id) values (v_uid) returning customer_code into v_code;

  insert into public.customer_profiles (
    customer_id, version, full_name, age_years, gender, email, mobile, country,
    skin_type, main_concerns, skincare_routine, sensitivities, previous_treatments, notes, created_by
  ) values (
    v_uid, 1, btrim(p_full_name), p_age_years, nullif(p_gender, ''), lower(v_email), btrim(p_mobile),
    upper(p_country), nullif(p_skin_type, ''), p_main_concerns, nullif(btrim(p_skincare_routine), ''),
    nullif(btrim(p_sensitivities), ''), nullif(btrim(p_previous_treatments), ''), nullif(btrim(p_notes), ''),
    v_uid
  );

  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
  values
    (v_uid, 'privacy_notice', true, p_notice_version, v_uid),
    (v_uid, 'image_processing', true, p_notice_version, v_uid),
    (v_uid, 'report_storage', true, p_notice_version, v_uid),
    (v_uid, 'overseas_transfer', true, p_notice_version, v_uid),
    (v_uid, 'marketing', coalesce(p_consent_marketing, false), p_notice_version, v_uid),
    (v_uid, 'clinic_sharing', coalesce(p_consent_clinic_sharing, false), p_notice_version, v_uid);

  return v_code;
end;
$$;

-- 2. An existing customer accepts a new notice. Their other choices stay as they were.
create function public.accept_notice(p_notice_version text, p_consent_privacy boolean, p_consent_overseas_transfer boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  perform 1 from public.customers where id = v_uid for update;
  if v_uid is null or not found then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  if not (coalesce(p_consent_privacy, false) and coalesce(p_consent_overseas_transfer, false)) then
    raise exception 'Both consents are needed to start new analyses' using errcode = 'P0001';
  end if;
  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
  select v_uid, t.kind, true, p_notice_version, v_uid
  from unnest(array['privacy_notice', 'overseas_transfer']::public.consent_type[]) as t(kind)
  where not exists (
    select 1 from public.current_consents c
    where c.customer_id = v_uid and c.consent_type = t.kind and c.granted and c.notice_version = p_notice_version
  );
end;
$$;

-- 3. No new analysis, by the customer or a clinic, without the overseas transfer consent.
create function public.tg_assessment_needs_transfer_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_consent(new.customer_id, 'overseas_transfer') then
    raise exception 'The overseas transfer consent is missing' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger skin_assessments_transfer_consent before insert on public.skin_assessments
  for each row execute function public.tg_assessment_needs_transfer_consent();

-- 4. When clinic staff or AEVORO opened the signed-in customer's record in the app.
-- Shows the clinic, not the staff member's name.
create function public.my_record_views()
returns table (viewed_at timestamptz, viewer text, page text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.created_at,
    case when s.role = 'super_admin' then 'AEVORO' else coalesce(k.name, 'A clinic') end,
    l.detail ->> 'page'
  from public.customers c
  join public.audit_logs l on l.customer_code = c.customer_code
  left join public.clinic_users s on s.id = l.actor_id
  left join public.clinics k on k.id = s.clinic_id
  where c.id = (select auth.uid()) and l.action = 'view' and l.actor_kind = 'staff'
  order by l.created_at desc, l.id desc
$$;

-- 5. Unused accounts. AEVORO's administrator sends the reminder and records it here; the account
-- can be deleted only after the notice period, and only if it is still unused.
create table public.inactivity_reminders (
  customer_id uuid primary key references public.customers (id) on delete cascade,
  reminded_at timestamptz not null default now(),
  reminded_by uuid
);
alter table public.inactivity_reminders enable row level security;
revoke all on public.inactivity_reminders from anon, authenticated;
grant select, insert, update, delete on public.inactivity_reminders to service_role;

create function public.retention_value(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select r.value from public.retention_settings r where r.key = p_key), p_default)
$$;

-- Sign-ins can last for months, so a session still in use counts as well as the last sign-in.
create function public.customer_last_active(p_customer uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    u.created_at,
    u.last_sign_in_at,
    (select max(coalesce(s.refreshed_at at time zone 'utc', s.created_at)) from auth.sessions s where s.user_id = u.id),
    (select max(a.assessed_at) from public.skin_assessments a where a.customer_id = u.id),
    (select max(t.created_at) from public.treatment_sessions t where t.customer_id = u.id)
  )
  from auth.users u where u.id = p_customer
$$;

create function public.admin_inactive_accounts()
returns table (
  customer_id uuid, customer_code text, full_name text, email text,
  last_active timestamptz, reminded_at timestamptz, delete_from timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select c.id, c.customer_code, p.full_name, u.email::text, a.last_active, r.reminded_at,
    r.reminded_at + make_interval(days => public.retention_value('inactivity_notice_days', 30))
  from public.customers c
  join auth.users u on u.id = c.id
  cross join lateral (select public.customer_last_active(c.id) as last_active) a
  left join public.current_profiles p on p.customer_id = c.id
  -- A reminder sent before the customer last came back doesn't count.
  left join public.inactivity_reminders r on r.customer_id = c.id and r.reminded_at > a.last_active
  where c.status = 'active'
    and a.last_active < now() - make_interval(months => public.retention_value('inactive_months', 24))
    and not exists (select 1 from public.clinic_users s where s.id = c.id)
  order by a.last_active;
end;
$$;

create function public.admin_record_reminder(p_customer uuid)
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
  insert into public.inactivity_reminders (customer_id, reminded_by) values (p_customer, auth.uid())
  on conflict (customer_id) do update set reminded_at = now(), reminded_by = excluded.reminded_by;
  perform public.log_admin_action('inactivity_reminder', 'customers', p_customer);
end;
$$;

-- Puts the account on the deletion list. The administrator still confirms the deletion there.
create function public.admin_request_inactive_deletion(p_customer uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.customers;
  v_reminded timestamptz;
begin
  perform public.assert_super_admin();
  select * into v from public.customers where id = p_customer for update;
  select i.reminded_at into v_reminded from public.admin_inactive_accounts() i
  where i.customer_id = p_customer and i.delete_from <= now();
  if v_reminded is null then
    raise exception 'This account is in use, or its notice period is not over' using errcode = 'P0001';
  end if;
  update public.customers set status = 'deletion_pending' where id = p_customer;
  insert into public.deletion_requests (customer_id, customer_code, scope, reason, requested_by)
  values (p_customer, v.customer_code, 'account',
          'Unused account, reminder sent ' || to_char(v_reminded at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY')
            || '. Started by AEVORO, not by the customer.', p_customer);
  perform public.log_admin_action('inactive_deletion_started', 'customers', p_customer);
end;
$$;

-- 6. Security records older than the period in retention_settings are removed every night.
create function public.purge_old_security_records()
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

create extension if not exists pg_cron with schema pg_catalog;
-- 19:15 UTC is 03:15 in Malaysia.
select cron.schedule('purge-old-security-records', '15 19 * * *', 'select public.purge_old_security_records()');

-- 7. Privileges.
revoke all on function
  public.register_customer(
    text, integer, text, text, text[], text, boolean, boolean, boolean, boolean, boolean, boolean,
    text, text, text, text, text, text
  ),
  public.accept_notice(text, boolean, boolean),
  public.tg_assessment_needs_transfer_consent(),
  public.my_record_views(),
  public.retention_value(text, integer),
  public.customer_last_active(uuid),
  public.admin_inactive_accounts(),
  public.admin_record_reminder(uuid),
  public.admin_request_inactive_deletion(uuid),
  public.purge_old_security_records()
from public, anon, authenticated;
grant execute on function
  public.register_customer(
    text, integer, text, text, text[], text, boolean, boolean, boolean, boolean, boolean, boolean,
    text, text, text, text, text, text
  ),
  public.accept_notice(text, boolean, boolean),
  public.my_record_views(),
  public.admin_inactive_accounts(),
  public.admin_record_reminder(uuid),
  public.admin_request_inactive_deletion(uuid)
to authenticated;
grant execute on function public.purge_old_security_records() to service_role;
