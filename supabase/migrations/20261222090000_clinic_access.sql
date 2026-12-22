-- Clinic access: the AEVORO administrator adds a clinic after it buys, sends its first
-- professional a one-time link, and can switch a clinic or one professional off and on.
--
-- Nobody can make themselves a professional: every change here needs the super_admin role
-- in a session that passed two-step sign-in. Switching off is immediate, because the
-- database checks it on every request. Nothing is deleted, so switching back on restores
-- the clinic exactly as it was.

-- ---------------------------------------------------------------------------
-- Clinics can be switched off
-- ---------------------------------------------------------------------------

alter table public.clinics
  add column active boolean not null default true,
  add column purchase_reference text check (char_length(purchase_reference) <= 120);

-- Staff pages read "active". The code and purchase reference stay unreadable.
grant select (active) on public.clinics to authenticated;

-- A professional has staff rights only while both their account and their clinic are on.
create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
  from public.clinic_users s
  left join public.clinics c on c.id = s.clinic_id
  where s.id = (select auth.uid())
    and s.active
    and (s.role = 'super_admin' or c.active)
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

-- ---------------------------------------------------------------------------
-- Invitations: one-time links. Only a fingerprint of the link is kept.
-- ---------------------------------------------------------------------------

create table public.clinic_invites (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  email text not null check (
    char_length(email) <= 254 and email = lower(email)
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  created_by uuid,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  cancelled_at timestamptz
);

create index clinic_invites_clinic on public.clinic_invites (clinic_id);
-- One open invitation per email.
create unique index clinic_invites_open on public.clinic_invites (email)
  where used_at is null and cancelled_at is null;

alter table public.clinic_invites enable row level security;
revoke all on public.clinic_invites from anon, authenticated;
grant all on public.clinic_invites to service_role;

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable from the app)
-- ---------------------------------------------------------------------------

create function public.assert_super_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Only the AEVORO administrator, signed in with two-step sign-in, can do this'
      using errcode = '42501';
  end if;
end;
$$;

create function public.log_admin_action(p_action text, p_table text, p_target uuid, p_detail jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, detail)
  values (auth.uid(), 'staff', p_action, p_table, p_target, p_detail)
$$;

-- Six characters without look-alikes (no 0/O, 1/I/L).
create function public.new_clinic_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    select string_agg(substr(v_letters, 1 + floor(random() * length(v_letters))::integer, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.clinics where code = v_code);
  end loop;
  return v_code;
end;
$$;

create function public.add_clinic_invite(p_clinic uuid, p_full_name text, p_email text, p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'This email already has an AEVORO account' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.clinic_invites i
    where i.email = v_email and i.clinic_id <> p_clinic
      and i.used_at is null and i.cancelled_at is null and i.expires_at > now()
  ) then
    raise exception 'This email already has an open invitation from another clinic' using errcode = 'P0001';
  end if;
  -- A new link replaces the earlier one for the same email.
  update public.clinic_invites set cancelled_at = now()
  where email = v_email and used_at is null and cancelled_at is null;
  insert into public.clinic_invites (clinic_id, full_name, email, token_hash, created_by)
  values (p_clinic, btrim(p_full_name), v_email, p_token_hash, auth.uid())
  returning id into v_id;
  perform public.log_admin_action('professional_invited', 'clinic_invites', v_id, jsonb_build_object('clinic_id', p_clinic));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Administrator actions
-- ---------------------------------------------------------------------------

create function public.admin_clinics(p_clinic uuid default null)
returns table (
  id uuid, name text, country text, code text, active boolean, purchase_reference text,
  created_at timestamptz, professionals bigint, open_invites bigint, clients bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select c.id, c.name, c.country, c.code, c.active, c.purchase_reference, c.created_at,
    (select count(*) from public.clinic_users s where s.clinic_id = c.id and s.active and s.role = 'clinic_professional'),
    (select count(*) from public.clinic_invites i
      where i.clinic_id = c.id and i.used_at is null and i.cancelled_at is null and i.expires_at > now()),
    (select count(*) from public.customers k where k.clinic_id = c.id)
  from public.clinics c
  where p_clinic is null or c.id = p_clinic
  order by c.created_at desc;
end;
$$;

create function public.admin_clinic_people(p_clinic uuid)
returns table (id uuid, full_name text, email text, active boolean, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select s.id, s.full_name, u.email::text, s.active, s.created_at, u.last_sign_in_at
  from public.clinic_users s
  join auth.users u on u.id = s.id
  where s.clinic_id = p_clinic and s.role = 'clinic_professional'
  order by s.created_at;
end;
$$;

create function public.admin_clinic_invites(p_clinic uuid)
returns table (id uuid, full_name text, email text, expires_at timestamptz, expired boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select i.id, i.full_name, i.email, i.expires_at, i.expires_at <= now()
  from public.clinic_invites i
  where i.clinic_id = p_clinic and i.used_at is null and i.cancelled_at is null
  order by i.created_at;
end;
$$;

-- Adds a clinic and the invitation for its first professional, or neither.
create function public.admin_add_clinic(
  p_name text, p_country text, p_purchase_reference text,
  p_full_name text, p_email text, p_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.assert_super_admin();
  insert into public.clinics (name, country, code, purchase_reference)
  values (btrim(p_name), upper(p_country), public.new_clinic_code(), nullif(btrim(p_purchase_reference), ''))
  returning id into v_id;
  perform public.log_admin_action('clinic_added', 'clinics', v_id);
  perform public.add_clinic_invite(v_id, p_full_name, p_email, p_token_hash);
  return v_id;
end;
$$;

-- Invites another professional, or makes a new link for someone who hasn't joined yet.
create function public.admin_invite_professional(p_clinic uuid, p_full_name text, p_email text, p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  if not exists (select 1 from public.clinics c where c.id = p_clinic and c.active) then
    raise exception 'Switch the clinic on before inviting someone' using errcode = 'P0001';
  end if;
  return public.add_clinic_invite(p_clinic, p_full_name, p_email, p_token_hash);
end;
$$;

create function public.admin_cancel_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  update public.clinic_invites set cancelled_at = now()
  where id = p_invite and used_at is null and cancelled_at is null;
  if not found then
    raise exception 'Invitation not found' using errcode = 'P0001';
  end if;
  perform public.log_admin_action('invitation_cancelled', 'clinic_invites', p_invite);
end;
$$;

create function public.admin_set_clinic_active(p_clinic uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  update public.clinics set active = p_active where id = p_clinic;
  if not found then
    raise exception 'Clinic not found' using errcode = 'P0001';
  end if;
  perform public.log_admin_action(
    case when p_active then 'clinic_switched_on' else 'clinic_switched_off' end, 'clinics', p_clinic);
end;
$$;

-- Professionals only: an administrator can't be switched off here, so nobody locks AEVORO out.
create function public.admin_set_professional_active(p_user uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  update public.clinic_users set active = p_active where id = p_user and role = 'clinic_professional';
  if not found then
    raise exception 'Professional not found' using errcode = 'P0001';
  end if;
  perform public.log_admin_action(
    case when p_active then 'professional_switched_on' else 'professional_switched_off' end, 'clinic_users', p_user);
end;
$$;

-- ---------------------------------------------------------------------------
-- Joining with a link. Called only by the server.
-- ---------------------------------------------------------------------------

create function public.open_clinic_invite(p_token_hash text)
returns table (full_name text, email text, clinic_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.full_name, i.email, c.name
  from public.clinic_invites i
  join public.clinics c on c.id = i.clinic_id
  where i.token_hash = p_token_hash
    and i.used_at is null and i.cancelled_at is null and i.expires_at > now()
    and c.active
$$;

-- Turns the new sign-in into a professional of the inviting clinic. Works once per link.
create function public.accept_clinic_invite(p_token_hash text, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.clinic_invites;
begin
  select * into v_invite from public.clinic_invites where token_hash = p_token_hash for update;
  if v_invite.id is null
     or v_invite.used_at is not null or v_invite.cancelled_at is not null or v_invite.expires_at <= now()
     or not exists (select 1 from public.clinics c where c.id = v_invite.clinic_id and c.active) then
    raise exception 'This link is no longer valid' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user and lower(u.email) = v_invite.email) then
    raise exception 'The account does not match the invitation' using errcode = 'P0001';
  end if;
  insert into public.clinic_users (id, role, clinic_id, full_name)
  values (p_user, 'clinic_professional', v_invite.clinic_id, v_invite.full_name);
  update public.clinic_invites set used_at = now() where id = v_invite.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Clients can't link a clinic that is switched off, and its photos are refused
-- ---------------------------------------------------------------------------

create or replace function public.link_clinic(p_code text, p_notice_version text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clinic public.clinics;
begin
  if v_uid is null or not exists (select 1 from public.customers where id = v_uid and status = 'active') then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  select * into v_clinic from public.clinics where code = upper(btrim(coalesce(p_code, ''))) and active;
  if v_clinic.id is null then
    raise exception 'Clinic code not found' using errcode = 'P0001';
  end if;
  update public.customers set clinic_id = v_clinic.id where id = v_uid;
  if not public.has_consent(v_uid, 'clinic_sharing') then
    insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
    values (v_uid, 'clinic_sharing', true, p_notice_version, v_uid);
  end if;
  return v_clinic.name;
end;
$$;

create or replace function public.record_clinic_assessment(
  p_staff uuid,
  p_session uuid,
  p_timing text,
  p_provider text,
  p_model_version text,
  p_capture_quality jsonb,
  p_image jsonb,
  p_provider_result jsonb,
  p_overall_score numeric,
  p_metrics jsonb,
  p_regions jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.treatment_sessions;
  v_staff public.clinic_users;
  v_id uuid;
begin
  if p_timing not in ('before', 'after') then
    raise exception 'Say whether the photo is before or after the treatment' using errcode = 'P0001';
  end if;
  select * into v_session from public.treatment_sessions where id = p_session for update;
  if v_session.id is null or v_session.status <> 'active' then
    raise exception 'This treatment record is not active' using errcode = 'P0001';
  end if;
  select * into v_staff from public.clinic_users where id = p_staff;
  if v_staff.id is null
     or not v_staff.active
     or not exists (select 1 from public.clinics c where c.id = v_staff.clinic_id and c.active)
     or v_staff.role <> 'clinic_professional'
     or v_staff.clinic_id is distinct from (select c.clinic_id from public.customers c where c.id = v_session.customer_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not public.has_consent(v_session.customer_id, 'clinic_sharing') then
    raise exception 'The customer has turned off clinic sharing' using errcode = 'P0001';
  end if;

  v_id := public.record_assessment(
    v_session.customer_id, p_provider, p_model_version, p_capture_quality, p_image, p_provider_result,
    p_overall_score, p_metrics, p_regions, p_staff
  );
  insert into public.treatment_photos (assessment_id, session_id, customer_id, timing, taken_by)
  values (v_id, v_session.id, v_session.customer_id, p_timing, p_staff);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function
  public.assert_super_admin(),
  public.log_admin_action(text, text, uuid, jsonb),
  public.new_clinic_code(),
  public.add_clinic_invite(uuid, text, text, text),
  public.admin_clinics(uuid),
  public.admin_clinic_people(uuid),
  public.admin_clinic_invites(uuid),
  public.admin_add_clinic(text, text, text, text, text, text),
  public.admin_invite_professional(uuid, text, text, text),
  public.admin_cancel_invite(uuid),
  public.admin_set_clinic_active(uuid, boolean),
  public.admin_set_professional_active(uuid, boolean),
  public.open_clinic_invite(text),
  public.accept_clinic_invite(text, uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.admin_clinics(uuid),
  public.admin_clinic_people(uuid),
  public.admin_clinic_invites(uuid),
  public.admin_add_clinic(text, text, text, text, text, text),
  public.admin_invite_professional(uuid, text, text, text),
  public.admin_cancel_invite(uuid),
  public.admin_set_clinic_active(uuid, boolean),
  public.admin_set_professional_active(uuid, boolean)
to authenticated;

grant execute on function
  public.open_clinic_invite(text),
  public.accept_clinic_invite(text, uuid)
to service_role;
