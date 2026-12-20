-- Phase 4: treatment records, clinic photos and before-and-after comparisons.
--
-- A clinic professional records each treatment visit (which treatment, its
-- session number, the areas and notes) and can take skin photos before and
-- after it. Every photo is an ordinary assessment with its own PDF; a link row
-- says which visit it belongs to and whether it was taken before or after.
-- Treatment records are permanent: a mistake is marked "entered in error",
-- never edited or deleted.
--
-- Staff privileges now need two-step sign-in (aal2), enforced here in the
-- database, so a stolen staff password alone opens no customer record.

-- ---------------------------------------------------------------------------
-- Staff access needs two-step sign-in
-- ---------------------------------------------------------------------------

create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.clinic_users s
  where s.id = (select auth.uid())
    and s.active
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

-- Customers see themselves; super admins see everyone; clinic professionals see
-- customers linked to their clinic who agreed to clinic sharing. Both staff
-- roles need a session that passed two-step sign-in.
create or replace function public.can_view_customer(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) = target
    or public.is_super_admin()
    or (
      public.current_staff_role() = 'clinic_professional'
      and exists (
        select 1
        from public.clinic_users s
        join public.customers c on c.clinic_id = s.clinic_id
        where s.id = (select auth.uid())
          and c.id = target
      )
      and public.has_consent(target, 'clinic_sharing')
    )
$$;

-- ---------------------------------------------------------------------------
-- Clinic codes: a customer links their record by entering the clinic's code
-- ---------------------------------------------------------------------------

alter table public.clinics add column code text unique check (code ~ '^[A-Z0-9]{4,12}$');
update public.clinics set code = 'DEMO01' where id = '00000000-0000-4000-8000-000000000001';

-- Codes are handed out by the clinic, so signed-in users can read every clinic
-- column except the code.
revoke select on public.clinics from authenticated;
grant select (id, name, country, created_at) on public.clinics to authenticated;

-- ---------------------------------------------------------------------------
-- Treatments
-- ---------------------------------------------------------------------------

create table public.treatment_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  description text check (char_length(description) <= 300),
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now()
);

insert into public.treatment_types (name, description, sort_order) values
  ('Vyra', 'A treatment with AEVORO''s Vyra device.', 10),
  ('Other treatment', 'Any other treatment. Describe it in the notes.', 90);

create table public.treatment_sessions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  clinic_id uuid not null references public.clinics (id),
  treatment_type_id uuid not null references public.treatment_types (id),
  session_number integer not null check (session_number >= 1),
  performed_at timestamptz not null,
  areas text[] not null default '{}' check (
    areas <@ array['whole_face', 'forehead', 'under_eyes', 'nose', 'left_cheek', 'right_cheek', 'chin', 'neck']
  ),
  notes text check (char_length(notes) <= 2000),
  recorded_by uuid not null references public.clinic_users (id),
  created_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'entered_in_error')),
  error_reason text check (char_length(error_reason) between 3 and 500),
  error_marked_by uuid references public.clinic_users (id),
  error_marked_at timestamptz,
  constraint error_mark_is_complete check (
    (status = 'active' and error_reason is null and error_marked_by is null and error_marked_at is null)
    or (status = 'entered_in_error' and error_reason is not null and error_marked_by is not null
        and error_marked_at is not null)
  )
);

-- Session numbers count the active visits of one treatment for one customer: 1st, 2nd, ...
create unique index treatment_sessions_number
  on public.treatment_sessions (customer_id, treatment_type_id, session_number)
  where status = 'active';
create index treatment_sessions_customer on public.treatment_sessions (customer_id, performed_at desc);

create function public.tg_treatment_session_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_last timestamptz;
begin
  -- Serialise numbering per customer.
  perform 1 from public.customers where id = new.customer_id for update;

  select max(t.performed_at) into v_last from public.treatment_sessions t
  where t.customer_id = new.customer_id
    and t.treatment_type_id = new.treatment_type_id
    and t.status = 'active';
  if v_last is not null and new.performed_at < v_last then
    raise exception 'Record visits in date order: a later visit of this treatment is already recorded'
      using errcode = 'P0001';
  end if;

  select coalesce(max(t.session_number), 0) + 1 into new.session_number
  from public.treatment_sessions t
  where t.customer_id = new.customer_id
    and t.treatment_type_id = new.treatment_type_id
    and t.status = 'active';

  new.created_at := now();
  new.status := 'active';
  new.error_reason := null;
  new.error_marked_by := null;
  new.error_marked_at := null;
  return new;
end;
$$;

-- The only change ever allowed: marking an active record as entered in error, once.
create function public.tg_treatment_session_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'active'
     or new.status <> 'entered_in_error'
     or new.id <> old.id
     or new.customer_id <> old.customer_id
     or new.clinic_id <> old.clinic_id
     or new.treatment_type_id <> old.treatment_type_id
     or new.session_number <> old.session_number
     or new.performed_at <> old.performed_at
     or new.areas <> old.areas
     or new.notes is distinct from old.notes
     or new.recorded_by <> old.recorded_by
     or new.created_at <> old.created_at then
    raise exception 'A treatment record can only be marked as entered in error, once'
      using errcode = 'P0001';
  end if;
  new.error_marked_at := now();
  return new;
end;
$$;

create trigger treatment_sessions_before_insert before insert on public.treatment_sessions
  for each row execute function public.tg_treatment_session_before_insert();
create trigger treatment_sessions_guard_update before update on public.treatment_sessions
  for each row execute function public.tg_treatment_session_guard_update();
create trigger treatment_sessions_guard_delete before delete on public.treatment_sessions
  for each row execute function public.tg_forbid_delete();

-- Which assessments were taken at a visit, and whether before or after the treatment.
create table public.treatment_photos (
  assessment_id uuid primary key references public.skin_assessments (id) on delete cascade,
  session_id uuid not null references public.treatment_sessions (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  timing text not null check (timing in ('before', 'after')),
  taken_by uuid not null references public.clinic_users (id),
  created_at timestamptz not null default now()
);

create index treatment_photos_session on public.treatment_photos (session_id);

create function public.tg_treatment_photo_matches()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.skin_assessments a
    where a.id = new.assessment_id and a.customer_id = new.customer_id and a.status = 'completed'
  ) then
    raise exception 'The photo must be a completed assessment of the same customer' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.treatment_sessions t
    where t.id = new.session_id and t.customer_id = new.customer_id and t.status = 'active'
  ) then
    raise exception 'The photo must belong to an active treatment record of the same customer'
      using errcode = 'P0001';
  end if;
  new.created_at := now();
  return new;
end;
$$;

create trigger treatment_photos_matches before insert on public.treatment_photos
  for each row execute function public.tg_treatment_photo_matches();
create trigger treatment_photos_forbid_update before update on public.treatment_photos
  for each row execute function public.tg_forbid_update();
create trigger treatment_photos_guard_delete before delete on public.treatment_photos
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Audit: clinic links and treatment records
-- ---------------------------------------------------------------------------

create or replace function public.tg_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_actor uuid := auth.uid();
  v_customer uuid;
  v_kind text;
begin
  v_customer := coalesce(
    (v_row ->> 'customer_id')::uuid,
    case when tg_table_name = 'customers' then (v_row ->> 'id')::uuid end
  );
  v_kind := case
    when v_actor is null then 'system'
    when exists (select 1 from public.clinic_users s where s.id = v_actor) then 'staff'
    when v_actor = v_customer then 'customer'
    else 'other'
  end;
  insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, customer_code, detail)
  values (
    v_actor,
    v_kind,
    lower(tg_op),
    tg_table_name,
    case when tg_table_name = 'treatment_photos' then (v_row ->> 'assessment_id')::uuid
         else (v_row ->> 'id')::uuid end,
    (select c.customer_code from public.customers c where c.id = v_customer),
    case
      when tg_table_name = 'skin_assessments' then jsonb_build_object('status', v_row ->> 'status')
      when tg_table_name = 'customer_consents' then
        jsonb_build_object('consent', v_row ->> 'consent_type', 'granted', v_row ->> 'granted')
      when tg_table_name = 'deletion_requests' then
        jsonb_build_object('scope', v_row ->> 'scope', 'status', v_row ->> 'status')
      when tg_table_name = 'customers' then
        jsonb_build_object('clinic_id', v_row ->> 'clinic_id', 'status', v_row ->> 'status')
      when tg_table_name = 'treatment_sessions' then
        jsonb_build_object('status', v_row ->> 'status', 'session_number', v_row ->> 'session_number')
      when tg_table_name = 'treatment_photos' then
        jsonb_build_object('session_id', v_row ->> 'session_id', 'timing', v_row ->> 'timing')
      else '{}'::jsonb
    end
  );
  return null;
end;
$$;

create trigger audit_customers_update after update on public.customers
  for each row execute function public.tg_audit();
create trigger audit_treatment_sessions after insert or update on public.treatment_sessions
  for each row execute function public.tg_audit();
create trigger audit_treatment_photos after insert on public.treatment_photos
  for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------------
-- Customer actions
-- ---------------------------------------------------------------------------

-- Links the signed-in customer's record to a clinic and turns on clinic sharing.
create function public.link_clinic(p_code text, p_notice_version text)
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
  select * into v_clinic from public.clinics where code = upper(btrim(coalesce(p_code, '')));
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

-- Stops sharing with the clinic. Records the clinic made stay in the customer's history.
create function public.unlink_clinic(p_notice_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.customers where id = v_uid) then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  update public.customers set clinic_id = null where id = v_uid and clinic_id is not null;
  if public.has_consent(v_uid, 'clinic_sharing') then
    insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
    values (v_uid, 'clinic_sharing', false, p_notice_version, v_uid);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Clinic professional actions (signed in with two-step sign-in)
-- ---------------------------------------------------------------------------

create function public.create_treatment_session(
  p_customer uuid,
  p_treatment_type uuid,
  p_performed_at timestamptz,
  p_areas text[] default '{}',
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clinic uuid;
  v_id uuid;
begin
  if public.current_staff_role() is distinct from 'clinic_professional' then
    raise exception 'Only clinic professionals signed in with two-step sign-in can record treatments'
      using errcode = '42501';
  end if;
  if not public.can_view_customer(p_customer) then
    raise exception 'This customer has not shared their record with your clinic' using errcode = '42501';
  end if;
  if not exists (select 1 from public.customers where id = p_customer and status = 'active') then
    raise exception 'This account is being deleted' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.treatment_types where id = p_treatment_type and active) then
    raise exception 'Choose a treatment from the list' using errcode = 'P0001';
  end if;
  if p_performed_at is null
     or p_performed_at > now() + interval '5 minutes'
     or p_performed_at < now() - interval '30 days' then
    raise exception 'The visit date must be today or within the last 30 days' using errcode = 'P0001';
  end if;

  select s.clinic_id into v_clinic from public.clinic_users s where s.id = v_uid;
  insert into public.treatment_sessions (
    customer_id, clinic_id, treatment_type_id, session_number, performed_at, areas, notes, recorded_by
  ) values (
    p_customer, v_clinic, p_treatment_type, 1, p_performed_at, coalesce(p_areas, '{}'),
    nullif(btrim(p_notes), ''), v_uid
  ) returning id into v_id;
  return v_id;
end;
$$;

create function public.mark_treatment_in_error(p_session uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.treatment_sessions;
begin
  if public.current_staff_role() is distinct from 'clinic_professional' then
    raise exception 'Only clinic professionals signed in with two-step sign-in can change treatment records'
      using errcode = '42501';
  end if;
  select * into v_session from public.treatment_sessions where id = p_session for update;
  if v_session.id is null
     or not public.can_view_customer(v_session.customer_id)
     or v_session.clinic_id is distinct from (select s.clinic_id from public.clinic_users s where s.id = v_uid) then
    raise exception 'Treatment record not found' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a short reason' using errcode = 'P0001';
  end if;
  update public.treatment_sessions
  set status = 'entered_in_error', error_reason = btrim(p_reason), error_marked_by = v_uid, error_marked_at = now()
  where id = p_session;
end;
$$;

-- The client confirms their age at every clinic scan. A changed age becomes a new
-- profile version, so older reports keep the age they were made with.
create function public.staff_confirm_age(p_customer uuid, p_age integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_prev public.customer_profiles;
begin
  if public.current_staff_role() is distinct from 'clinic_professional' or not public.can_view_customer(p_customer) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_prev from public.customer_profiles
  where customer_id = p_customer order by version desc limit 1 for update;
  if v_prev.age_years = p_age then
    return v_prev.version;
  end if;
  insert into public.customer_profiles (
    customer_id, version, full_name, age_years, gender, email, mobile, country, skin_type,
    main_concerns, skincare_routine, sensitivities, previous_treatments, notes, created_by
  ) values (
    p_customer, v_prev.version + 1, v_prev.full_name, p_age, v_prev.gender, v_prev.email, v_prev.mobile,
    v_prev.country, v_prev.skin_type, v_prev.main_concerns, v_prev.skincare_routine, v_prev.sensitivities,
    v_prev.previous_treatments, v_prev.notes, v_uid
  );
  return v_prev.version + 1;
end;
$$;

-- The professional's own clinic code, to give to clients who want to link their record.
create function public.staff_clinic_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.code
  from public.clinics c
  join public.clinic_users s on s.clinic_id = c.id
  where s.id = (select auth.uid())
    and public.current_staff_role() = 'clinic_professional'
$$;

-- Every time staff open a customer's record, the audit trail says who and what.
create function public.log_customer_view(p_customer uuid, p_page text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if public.current_staff_role() is null or not public.can_view_customer(p_customer) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, customer_code, detail)
  values (v_uid, 'staff', 'view', 'customers', p_customer,
          (select c.customer_code from public.customers c where c.id = p_customer),
          jsonb_build_object('page', left(coalesce(p_page, ''), 80)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Recording scans: who took the photo, and clinic scans linked to a visit
-- ---------------------------------------------------------------------------

drop function public.record_assessment(uuid, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb);

-- Same as Phase 2, plus p_created_by: the person who took the photo (the customer
-- themself, or the clinic professional).
create function public.record_assessment(
  p_customer uuid,
  p_provider text,
  p_model_version text,
  p_capture_quality jsonb,
  p_image jsonb,
  p_provider_result jsonb,
  p_overall_score numeric,
  p_metrics jsonb,
  p_regions jsonb default '[]'::jsonb,
  p_created_by uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_profile public.customer_profiles;
  v_limit integer;
  v_recent integer;
  v_id uuid;
begin
  select c.status into v_status from public.customers c where c.id = p_customer for update;
  if v_status is null then
    raise exception 'Customer not found' using errcode = 'P0001';
  end if;
  if v_status <> 'active' then
    raise exception 'This account is being deleted' using errcode = 'P0001';
  end if;
  if not public.has_consent(p_customer, 'image_processing') then
    raise exception 'Photo processing consent is off' using errcode = 'P0001';
  end if;

  select coalesce((select r.value from public.retention_settings r where r.key = 'daily_scan_limit'), 20) into v_limit;
  select count(*) into v_recent from public.skin_assessments a
  where a.customer_id = p_customer and a.assessed_at > now() - interval '24 hours';
  if v_recent >= v_limit then
    raise exception 'Daily scan limit reached' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_metrics) <> 'array' or jsonb_array_length(p_metrics) = 0 then
    raise exception 'An assessment needs at least one measurement' using errcode = 'P0001';
  end if;
  if coalesce(p_image ->> 'storage_path', '') not like p_customer::text || '/%' then
    raise exception 'The photo must be stored in the customer''s own folder' using errcode = 'P0001';
  end if;

  select * into v_profile from public.customer_profiles p
  where p.customer_id = p_customer order by p.version desc limit 1;

  insert into public.skin_assessments (
    customer_id, profile_id, age_at_assessment, provider, provider_model_version, is_demo,
    capture_quality, created_by
  ) values (
    p_customer, v_profile.id, v_profile.age_years, p_provider, p_model_version, p_provider = 'demo',
    coalesce(p_capture_quality, '{}'::jsonb), coalesce(p_created_by, p_customer)
  ) returning id into v_id;

  insert into public.assessment_images (
    assessment_id, customer_id, kind, storage_path, width, height, sha256, location_data_removed
  ) values (
    v_id, p_customer, 'capture', p_image ->> 'storage_path', (p_image ->> 'width')::integer,
    (p_image ->> 'height')::integer, p_image ->> 'sha256', true
  );

  insert into public.skin_metrics (
    assessment_id, customer_id, metric_key, zone, score, estimate, category, provider_label, engine_version
  )
  select v_id, p_customer, m ->> 'metric_key', coalesce(m ->> 'zone', 'whole'), (m ->> 'score')::numeric,
         (m ->> 'estimate')::numeric, m ->> 'category', m ->> 'provider_label', p_model_version
  from jsonb_array_elements(p_metrics) m;

  insert into public.facial_analysis_regions (assessment_id, customer_id, zone, outline)
  select v_id, p_customer, r ->> 'zone', r -> 'outline'
  from jsonb_array_elements(coalesce(p_regions, '[]'::jsonb)) r;

  update public.skin_assessments
  set status = 'completed', overall_score = p_overall_score, provider_result = p_provider_result
  where id = v_id;

  return v_id;
end;
$$;

-- A photo taken at the clinic for a treatment visit, recorded in one transaction
-- with its link to the visit. Called only by the server, after it has checked
-- that the professional is signed in with two-step sign-in.
create function public.record_clinic_assessment(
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
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

alter table public.treatment_types enable row level security;
alter table public.treatment_sessions enable row level security;
alter table public.treatment_photos enable row level security;

create policy treatment_types_read on public.treatment_types for select to authenticated using (true);
create policy treatment_sessions_read on public.treatment_sessions for select to authenticated
  using (public.can_view_customer(customer_id));
create policy treatment_photos_read on public.treatment_photos for select to authenticated
  using (public.can_view_customer(customer_id));

grant select on public.treatment_types, public.treatment_sessions, public.treatment_photos to authenticated;
grant all on public.treatment_types, public.treatment_sessions, public.treatment_photos to service_role;

revoke all on function
  public.link_clinic(text, text),
  public.unlink_clinic(text),
  public.create_treatment_session(uuid, uuid, timestamptz, text[], text),
  public.mark_treatment_in_error(uuid, text),
  public.staff_confirm_age(uuid, integer),
  public.log_customer_view(uuid, text),
  public.staff_clinic_code(),
  public.record_assessment(uuid, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb, uuid),
  public.record_clinic_assessment(uuid, uuid, text, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb)
from public, anon, authenticated;

grant execute on function
  public.link_clinic(text, text),
  public.unlink_clinic(text),
  public.create_treatment_session(uuid, uuid, timestamptz, text[], text),
  public.mark_treatment_in_error(uuid, text),
  public.staff_confirm_age(uuid, integer),
  public.log_customer_view(uuid, text),
  public.staff_clinic_code()
to authenticated;

grant execute on function
  public.link_clinic(text, text),
  public.unlink_clinic(text),
  public.create_treatment_session(uuid, uuid, timestamptz, text[], text),
  public.mark_treatment_in_error(uuid, text),
  public.staff_confirm_age(uuid, integer),
  public.log_customer_view(uuid, text),
  public.record_assessment(uuid, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb, uuid),
  public.record_clinic_assessment(uuid, uuid, text, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb)
to service_role;
