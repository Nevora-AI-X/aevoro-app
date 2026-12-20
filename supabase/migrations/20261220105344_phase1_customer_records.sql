-- AEVORO AI Skin Intelligence, Phase 1: customer record schema.
--
-- The eight customer record rules are enforced here, in the database, so no
-- later application change can quietly break them:
--   1. Unique Customer ID          -> customers.customer_code from a sequence, never reused
--   2. Age stored per assessment   -> skin_assessments.age_at_assessment, frozen once written
--   3. Never overwrite or delete   -> insert-only tables guarded by triggers
--   4. A PDF for every assessment  -> report_documents, versioned, insert-only
--   5. Secure login                -> Supabase Auth + row-level security on every table
--   6. Compare reports             -> stored metrics are permanent and carry engine versions
--   7. History survives edits      -> customer_profiles are versions; assessments copy name and age
--   8. Deletion and retention      -> deletion_requests + execute_deletion(), retention_settings

-- ---------------------------------------------------------------------------
-- Types and sequences
-- ---------------------------------------------------------------------------

create type public.staff_role as enum ('super_admin', 'clinic_professional');
create type public.consent_type as enum (
  'privacy_notice', 'image_processing', 'report_storage',
  'clinic_sharing', 'marketing', 'ai_training'
);
create type public.assessment_status as enum ('pending', 'completed', 'failed');
create type public.deletion_scope as enum ('image', 'report', 'account');
create type public.deletion_status as enum ('requested', 'verified', 'executed', 'cancelled');

-- Customer IDs and report numbers come from sequences, so a number is never reused.
create sequence public.customer_code_seq start 1;
create sequence public.report_number_seq start 1;

-- ---------------------------------------------------------------------------
-- Guard functions shared by the permanent tables
-- ---------------------------------------------------------------------------

-- Rows in permanent tables can never be edited.
create function public.tg_forbid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Records in % are permanent and cannot be changed', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- Rows can only be removed by the deletion process, which sets a transaction flag.
create function public.tg_forbid_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('aevoro.deletion_process', true), '') = 'on' then
    return old;
  end if;
  raise exception 'Records in % can only be removed through a deletion request', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- Clinics and staff
-- ---------------------------------------------------------------------------

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  country text not null default 'MY' check (country ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now()
);

create table public.clinic_users (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.staff_role not null,
  clinic_id uuid references public.clinics (id),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint clinic_professional_needs_clinic
    check (role = 'super_admin' or clinic_id is not null)
);

-- ---------------------------------------------------------------------------
-- Customers (rule 1)
-- ---------------------------------------------------------------------------

create table public.customers (
  id uuid primary key references auth.users (id) on delete cascade,
  customer_code text not null unique
    default ('AEVORO-' || lpad(nextval('public.customer_code_seq')::text, 6, '0')),
  clinic_id uuid references public.clinics (id),
  status text not null default 'active' check (status in ('active', 'deletion_pending')),
  created_at timestamptz not null default now()
);

-- Only the status and clinic link of a customer may change; the ID never does.
create function public.tg_customers_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.customer_code <> old.customer_code
     or new.created_at <> old.created_at then
    raise exception 'A customer''s ID and registration date cannot be changed'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger customers_guard_update before update on public.customers
  for each row execute function public.tg_customers_guard_update();
create trigger customers_guard_delete before delete on public.customers
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Profiles: every edit is a new version (rule 7)
-- ---------------------------------------------------------------------------

create table public.customer_profiles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  version integer not null check (version >= 1),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  age_years integer not null check (age_years between 18 and 120),
  gender text check (gender in ('female', 'male', 'non_binary', 'prefer_not_to_say')),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  mobile text not null check (mobile ~ '^\+?[0-9 ()-]{7,20}$'),
  country text not null check (country ~ '^[A-Z]{2}$'),
  skin_type text check (skin_type in ('normal', 'dry', 'oily', 'combination', 'sensitive', 'not_sure')),
  main_concerns text[] not null check (
    cardinality(main_concerns) between 1 and 10
    and main_concerns <@ array['lines', 'pores', 'pigmentation', 'redness', 'breakouts',
                               'texture', 'uneven_tone', 'oiliness', 'under_eye', 'other']
  ),
  skincare_routine text check (char_length(skincare_routine) <= 1000),
  sensitivities text check (char_length(sensitivities) <= 1000),
  previous_treatments text check (char_length(previous_treatments) <= 1000),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (customer_id, version)
);

create trigger customer_profiles_forbid_update before update on public.customer_profiles
  for each row execute function public.tg_forbid_update();
create trigger customer_profiles_guard_delete before delete on public.customer_profiles
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Consents: one row per decision, never edited
-- ---------------------------------------------------------------------------

create table public.customer_consents (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  customer_id uuid not null references public.customers (id) on delete cascade,
  consent_type public.consent_type not null,
  granted boolean not null,
  notice_version text not null check (char_length(notice_version) between 1 and 40),
  created_at timestamptz not null default now(),
  created_by uuid
);

create index customer_consents_latest on public.customer_consents (customer_id, consent_type, seq desc);

create trigger customer_consents_forbid_update before update on public.customer_consents
  for each row execute function public.tg_forbid_update();
create trigger customer_consents_guard_delete before delete on public.customer_consents
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Skin assessments (rules 2, 3, 6)
-- ---------------------------------------------------------------------------

create table public.skin_assessments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  assessment_number integer not null,
  report_number text not null unique,
  assessed_at timestamptz not null default now(),
  age_at_assessment integer not null check (age_at_assessment between 18 and 120),
  profile_id uuid not null references public.customer_profiles (id),
  full_name_at_assessment text not null,
  provider text not null check (provider in ('demo', 'perfect_corp', 'haut_ai')),
  provider_model_version text not null check (char_length(provider_model_version) between 1 and 80),
  is_demo boolean not null,
  status public.assessment_status not null default 'pending',
  capture_quality jsonb not null default '{}'::jsonb,
  overall_score numeric(5, 2) check (overall_score between 0 and 100),
  provider_result jsonb,
  failure_reason text check (char_length(failure_reason) <= 500),
  completed_at timestamptz,
  supersedes_id uuid references public.skin_assessments (id),
  created_by uuid,
  unique (customer_id, assessment_number),
  constraint demo_flag_matches_provider check (is_demo = (provider = 'demo'))
);

create index skin_assessments_customer on public.skin_assessments (customer_id, assessed_at desc);

-- On insert: number the assessment, issue a report number, and copy the
-- customer's name from the profile version in force.
create function public.tg_assessment_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_name text;
begin
  -- Serialise numbering per customer.
  perform 1 from public.customers where id = new.customer_id for update;

  select p.full_name into v_name
  from public.customer_profiles p
  where p.id = new.profile_id and p.customer_id = new.customer_id;
  if v_name is null then
    raise exception 'The profile version does not belong to this customer' using errcode = 'P0001';
  end if;

  if new.supersedes_id is not null and not exists (
    select 1 from public.skin_assessments a
    where a.id = new.supersedes_id and a.customer_id = new.customer_id
  ) then
    raise exception 'A correction must point to the same customer''s assessment' using errcode = 'P0001';
  end if;

  select coalesce(max(a.assessment_number), 0) + 1 into new.assessment_number
  from public.skin_assessments a where a.customer_id = new.customer_id;

  new.report_number := 'AEVORO-R-'
    || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY') || '-'
    || lpad(nextval('public.report_number_seq')::text, 6, '0');
  new.assessed_at := now();
  new.full_name_at_assessment := v_name;
  new.status := 'pending';
  new.overall_score := null;
  new.provider_result := null;
  new.failure_reason := null;
  new.completed_at := null;
  return new;
end;
$$;

-- A pending assessment may receive its result exactly once. After that it is permanent.
create function public.tg_assessment_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'pending' then
    raise exception 'Assessment % is % and can never be changed', old.report_number, old.status
      using errcode = 'P0001';
  end if;

  if new.id <> old.id
     or new.customer_id <> old.customer_id
     or new.assessment_number <> old.assessment_number
     or new.report_number <> old.report_number
     or new.assessed_at <> old.assessed_at
     or new.age_at_assessment <> old.age_at_assessment
     or new.profile_id <> old.profile_id
     or new.full_name_at_assessment <> old.full_name_at_assessment
     or new.provider <> old.provider
     or new.provider_model_version <> old.provider_model_version
     or new.is_demo <> old.is_demo
     or new.capture_quality <> old.capture_quality
     or new.supersedes_id is distinct from old.supersedes_id
     or new.created_by is distinct from old.created_by then
    raise exception 'Only the result of a pending assessment can be recorded' using errcode = 'P0001';
  end if;

  if new.status = 'pending' then
    raise exception 'A pending assessment can only move to completed or failed' using errcode = 'P0001';
  end if;

  if new.status = 'completed' and new.provider_result is null then
    raise exception 'A completed assessment needs the engine result' using errcode = 'P0001';
  end if;

  if new.status = 'failed' then
    new.overall_score := null;
  end if;

  new.completed_at := now();
  return new;
end;
$$;

create trigger skin_assessments_before_insert before insert on public.skin_assessments
  for each row execute function public.tg_assessment_before_insert();
create trigger skin_assessments_guard_update before update on public.skin_assessments
  for each row execute function public.tg_assessment_guard_update();
create trigger skin_assessments_guard_delete before delete on public.skin_assessments
  for each row execute function public.tg_forbid_delete();

-- Child rows must belong to the same customer as their assessment.
create function public.tg_child_matches_assessment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_owner uuid;
  v_status public.assessment_status;
begin
  select a.customer_id, a.status into v_owner, v_status
  from public.skin_assessments a where a.id = new.assessment_id;
  if v_owner is null or v_owner <> new.customer_id then
    raise exception 'This record must belong to the same customer as its assessment' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Images, metrics, regions (rule 6)
-- ---------------------------------------------------------------------------

create table public.assessment_images (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  kind text not null check (kind in ('capture', 'mask', 'overlay')),
  storage_path text not null unique check (char_length(storage_path) between 3 and 300),
  width integer check (width > 0),
  height integer check (height > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  location_data_removed boolean not null,
  created_at timestamptz not null default now(),
  constraint capture_has_no_location check (kind <> 'capture' or location_data_removed)
);

create table public.skin_metrics (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  metric_key text not null check (metric_key in (
    'lines', 'pores', 'texture', 'breakouts', 'redness', 'spots_pigmentation',
    'radiance', 'evenness', 'oiliness', 'dark_circles', 'eye_bags', 'tear_trough',
    'skin_type', 'skin_age'
  )),
  -- Measurements a photo cannot support are refused outright.
  constraint no_unsupported_claims check (metric_key not in (
    'moisture', 'hydration', 'firmness', 'sagging', 'collagen', 'elastin', 'barrier'
  )),
  zone text not null default 'whole' check (zone in (
    'whole', 'forehead', 'left_cheek', 'right_cheek', 'cheeks', 'nose', 'chin',
    'under_eyes', 't_zone', 'u_zone', 'between_brows', 'crows_feet', 'periocular',
    'nasolabial', 'marionette'
  )),
  score numeric(6, 2) check (score between 0 and 100),
  estimate numeric(6, 2) check (estimate between 0 and 120),
  category text check (char_length(category) <= 40),
  provider_label text not null check (char_length(provider_label) between 1 and 80),
  engine_version text not null check (char_length(engine_version) between 1 and 80),
  created_at timestamptz not null default now(),
  constraint one_value check (num_nonnulls(score, estimate, category) = 1),
  unique (assessment_id, metric_key, zone)
);

create table public.facial_analysis_regions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  zone text not null check (zone in (
    'forehead', 'left_cheek', 'right_cheek', 'nose', 'chin', 'under_eyes'
  )),
  outline jsonb not null,
  mask_image_id uuid references public.assessment_images (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (assessment_id, zone)
);

-- ---------------------------------------------------------------------------
-- Recommendations from reviewed rules only
-- ---------------------------------------------------------------------------

create table public.recommendation_rules (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null check (rule_key ~ '^[a-z0-9_]{3,60}$'),
  version integer not null check (version >= 1),
  section text not null check (section in (
    'primary', 'secondary', 'approach', 'consultation', 'follow_up', 'vyra'
  )),
  condition jsonb not null,
  wording text not null check (char_length(wording) between 10 and 1500),
  limitations text check (char_length(limitations) <= 1000),
  approved_by text not null check (char_length(approved_by) between 3 and 120),
  approved_at timestamptz not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (rule_key, version)
);

-- A rule's wording never changes; only its active switch can be turned off or on.
create function public.tg_rules_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'active') <> (to_jsonb(old) - 'active') then
    raise exception 'Approved rules cannot be edited; add a new version instead' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger recommendation_rules_guard_update before update on public.recommendation_rules
  for each row execute function public.tg_rules_guard_update();
create trigger recommendation_rules_guard_delete before delete on public.recommendation_rules
  for each row execute function public.tg_forbid_delete();

create table public.treatment_recommendations (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  rule_id uuid not null references public.recommendation_rules (id),
  rule_version integer not null,
  section text not null,
  wording_shown text not null,
  requires_consultation boolean not null default false,
  created_at timestamptz not null default now()
);

-- What is shown must be exactly what the clinician approved.
create function public.tg_recommendation_matches_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r public.recommendation_rules;
begin
  select * into r from public.recommendation_rules where id = new.rule_id;
  if r.id is null or not r.active then
    raise exception 'Recommendations must come from an active approved rule' using errcode = 'P0001';
  end if;
  if new.rule_version <> r.version or new.section <> r.section or new.wording_shown <> r.wording then
    raise exception 'The recommendation must match its approved rule exactly' using errcode = 'P0001';
  end if;
  if r.section in ('consultation', 'vyra') then
    new.requires_consultation := true;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Consultation notes, reports, audit, deletion, retention
-- ---------------------------------------------------------------------------

create table public.consultation_notes (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  author_id uuid not null references public.clinic_users (id),
  note text not null check (char_length(btrim(note)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table public.report_documents (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  version integer not null check (version >= 1),
  storage_path text not null unique check (char_length(storage_path) between 3 and 300),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  template_version text not null check (char_length(template_version) between 1 and 40),
  generated_at timestamptz not null default now(),
  unique (assessment_id, version)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_kind text not null check (actor_kind in ('customer', 'staff', 'system', 'other')),
  action text not null check (char_length(action) between 2 and 60),
  target_table text,
  target_id uuid,
  customer_code text,
  detail jsonb not null default '{}'::jsonb
);

create index audit_logs_customer on public.audit_logs (customer_code, created_at desc);

create trigger audit_logs_forbid_update before update on public.audit_logs
  for each row execute function public.tg_forbid_update();
create trigger audit_logs_guard_delete before delete on public.audit_logs
  for each row execute function public.tg_forbid_delete();

create table public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete set null,
  customer_code text not null,
  scope public.deletion_scope not null,
  target_id uuid,
  reason text check (char_length(reason) <= 500),
  status public.deletion_status not null default 'requested',
  requested_at timestamptz not null default now(),
  requested_by uuid,
  verified_at timestamptz,
  executed_at timestamptz,
  executed_by uuid,
  constraint target_for_item_scopes check ((scope = 'account') = (target_id is null))
);

create table public.retention_settings (
  key text primary key check (key ~ '^[a-z_]{3,60}$'),
  value integer not null check (value >= 0),
  description text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.retention_settings (key, value, description) values
  ('inactive_months', 24, 'Months without sign-in before the customer is reminded'),
  ('inactivity_notice_days', 30, 'Days after the reminder before an inactive account is deleted'),
  ('deletion_completion_days', 21, 'Days within which an account deletion request is completed'),
  ('backup_rolloff_days', 7, 'Days until deleted data leaves the backups'),
  ('audit_log_months', 24, 'Months audit entries are kept; they hold no photos or results');

-- Child-row checks and permanence for the remaining tables.
create trigger assessment_images_matches before insert on public.assessment_images
  for each row execute function public.tg_child_matches_assessment();
create trigger skin_metrics_matches before insert on public.skin_metrics
  for each row execute function public.tg_child_matches_assessment();
create trigger facial_regions_matches before insert on public.facial_analysis_regions
  for each row execute function public.tg_child_matches_assessment();
create trigger treatment_recs_matches before insert on public.treatment_recommendations
  for each row execute function public.tg_child_matches_assessment();
create trigger treatment_recs_rule before insert on public.treatment_recommendations
  for each row execute function public.tg_recommendation_matches_rule();
create trigger report_documents_matches before insert on public.report_documents
  for each row execute function public.tg_child_matches_assessment();

create trigger assessment_images_forbid_update before update on public.assessment_images
  for each row execute function public.tg_forbid_update();
create trigger skin_metrics_forbid_update before update on public.skin_metrics
  for each row execute function public.tg_forbid_update();
create trigger facial_regions_forbid_update before update on public.facial_analysis_regions
  for each row execute function public.tg_forbid_update();
create trigger treatment_recs_forbid_update before update on public.treatment_recommendations
  for each row execute function public.tg_forbid_update();
create trigger consultation_notes_forbid_update before update on public.consultation_notes
  for each row execute function public.tg_forbid_update();
create trigger report_documents_forbid_update before update on public.report_documents
  for each row execute function public.tg_forbid_update();

create trigger assessment_images_guard_delete before delete on public.assessment_images
  for each row execute function public.tg_forbid_delete();
create trigger skin_metrics_guard_delete before delete on public.skin_metrics
  for each row execute function public.tg_forbid_delete();
create trigger facial_regions_guard_delete before delete on public.facial_analysis_regions
  for each row execute function public.tg_forbid_delete();
create trigger treatment_recs_guard_delete before delete on public.treatment_recommendations
  for each row execute function public.tg_forbid_delete();
create trigger consultation_notes_guard_delete before delete on public.consultation_notes
  for each row execute function public.tg_forbid_delete();
create trigger report_documents_guard_delete before delete on public.report_documents
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

create function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.clinic_users s
  where s.id = (select auth.uid()) and s.active
$$;

create function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_staff_role() = 'super_admin', false)
$$;

create function public.has_consent(target uuid, kind public.consent_type)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select c.granted from public.customer_consents c
    where c.customer_id = target and c.consent_type = kind
    order by c.seq desc
    limit 1
  ), false)
$$;

-- Customers see themselves; super admins see everyone; clinic professionals
-- see customers linked to their clinic who agreed to clinic sharing.
create function public.can_view_customer(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) = target
    or public.is_super_admin()
    or exists (
      select 1
      from public.clinic_users s
      join public.customers c on c.clinic_id = s.clinic_id
      where s.id = (select auth.uid())
        and s.active
        and s.role = 'clinic_professional'
        and c.id = target
        and public.has_consent(target, 'clinic_sharing')
    )
$$;

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------

create function public.tg_audit()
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
    (v_row ->> 'id')::uuid,
    (select c.customer_code from public.customers c where c.id = v_customer),
    case
      when tg_table_name = 'skin_assessments' then jsonb_build_object('status', v_row ->> 'status')
      when tg_table_name = 'customer_consents' then
        jsonb_build_object('consent', v_row ->> 'consent_type', 'granted', v_row ->> 'granted')
      when tg_table_name = 'deletion_requests' then
        jsonb_build_object('scope', v_row ->> 'scope', 'status', v_row ->> 'status')
      else '{}'::jsonb
    end
  );
  return null;
end;
$$;

create trigger audit_customers after insert on public.customers
  for each row execute function public.tg_audit();
create trigger audit_profiles after insert on public.customer_profiles
  for each row execute function public.tg_audit();
create trigger audit_consents after insert on public.customer_consents
  for each row execute function public.tg_audit();
create trigger audit_assessments after insert or update on public.skin_assessments
  for each row execute function public.tg_audit();
create trigger audit_notes after insert on public.consultation_notes
  for each row execute function public.tg_audit();
create trigger audit_reports after insert on public.report_documents
  for each row execute function public.tg_audit();
create trigger audit_deletions after insert or update on public.deletion_requests
  for each row execute function public.tg_audit();
create trigger audit_rules after insert or update on public.recommendation_rules
  for each row execute function public.tg_audit();
create trigger audit_staff after insert or update on public.clinic_users
  for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------------
-- Customer actions (called from the app as the signed-in customer)
-- ---------------------------------------------------------------------------

-- Creates the customer, profile version 1 and the consent records in one step.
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
          and coalesce(p_consent_report_storage, false)) then
    raise exception 'The privacy notice, photo processing and report storage consents are required'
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
    (v_uid, 'marketing', coalesce(p_consent_marketing, false), p_notice_version, v_uid),
    (v_uid, 'clinic_sharing', coalesce(p_consent_clinic_sharing, false), p_notice_version, v_uid);

  return v_code;
end;
$$;

-- Saves an edited profile as a new version; earlier versions stay as they were.
create function public.update_profile(
  p_full_name text,
  p_age_years integer,
  p_mobile text,
  p_country text,
  p_main_concerns text[],
  p_gender text default null,
  p_skin_type text default null,
  p_skincare_routine text default null,
  p_sensitivities text default null,
  p_previous_treatments text default null,
  p_notes text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_prev public.customer_profiles;
  v_next integer;
begin
  if v_uid is null then
    raise exception 'Please sign in first' using errcode = '42501';
  end if;
  select * into v_prev from public.customer_profiles
  where customer_id = v_uid order by version desc limit 1 for update;
  if v_prev.id is null then
    raise exception 'Please complete registration first' using errcode = 'P0001';
  end if;
  v_next := v_prev.version + 1;

  insert into public.customer_profiles (
    customer_id, version, full_name, age_years, gender, email, mobile, country,
    skin_type, main_concerns, skincare_routine, sensitivities, previous_treatments, notes, created_by
  ) values (
    v_uid, v_next, btrim(p_full_name), p_age_years, nullif(p_gender, ''),
    coalesce(lower(auth.jwt() ->> 'email'), v_prev.email), btrim(p_mobile), upper(p_country),
    nullif(p_skin_type, ''), p_main_concerns, nullif(btrim(p_skincare_routine), ''),
    nullif(btrim(p_sensitivities), ''), nullif(btrim(p_previous_treatments), ''), nullif(btrim(p_notes), ''),
    v_uid
  );
  return v_next;
end;
$$;

-- Customers may change their optional consents and photo processing.
-- The privacy notice and report storage are withdrawn by deleting the account.
create function public.set_consent(p_type public.consent_type, p_granted boolean, p_notice_version text)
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
  if p_type not in ('image_processing', 'clinic_sharing', 'marketing') then
    raise exception 'This consent cannot be changed here' using errcode = 'P0001';
  end if;
  if public.has_consent(v_uid, p_type) = p_granted then
    return;
  end if;
  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
  values (v_uid, p_type, p_granted, p_notice_version, v_uid);
end;
$$;

-- Records a request to delete one photo, one report, or the whole account.
create function public.request_deletion(
  p_scope public.deletion_scope,
  p_target uuid default null,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_id uuid;
begin
  select customer_code into v_code from public.customers where id = v_uid;
  if v_code is null then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  if p_scope = 'image' and not exists (
    select 1 from public.assessment_images where id = p_target and customer_id = v_uid
  ) then
    raise exception 'Photo not found' using errcode = 'P0001';
  end if;
  if p_scope = 'report' and not exists (
    select 1 from public.report_documents where id = p_target and customer_id = v_uid
  ) then
    raise exception 'Report not found' using errcode = 'P0001';
  end if;
  if p_scope = 'account' then
    p_target := null;
    if exists (
      select 1 from public.deletion_requests
      where customer_id = v_uid and scope = 'account' and status in ('requested', 'verified')
    ) then
      raise exception 'An account deletion request is already in progress' using errcode = 'P0001';
    end if;
    update public.customers set status = 'deletion_pending' where id = v_uid;
  end if;

  insert into public.deletion_requests (customer_id, customer_code, scope, target_id, reason, requested_by)
  values (v_uid, v_code, p_scope, p_target, nullif(btrim(p_reason), ''), v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

-- Carries out a verified deletion request. Only the server (service role) may call it,
-- after it has removed the matching files from storage.
create function public.execute_deletion(p_request uuid, p_executed_by uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.deletion_requests;
begin
  select * into r from public.deletion_requests where id = p_request for update;
  if r.id is null then
    raise exception 'Deletion request not found' using errcode = 'P0001';
  end if;
  if r.status not in ('requested', 'verified') then
    raise exception 'This deletion request is already %', r.status using errcode = 'P0001';
  end if;

  perform set_config('aevoro.deletion_process', 'on', true);

  if r.scope = 'image' then
    delete from public.assessment_images where id = r.target_id and customer_id = r.customer_id;
  elsif r.scope = 'report' then
    delete from public.report_documents where id = r.target_id and customer_id = r.customer_id;
  else
    delete from public.customers where id = r.customer_id;
  end if;

  update public.deletion_requests
  set status = 'executed', executed_at = now(), executed_by = p_executed_by,
      verified_at = coalesce(verified_at, now())
  where id = r.id;

  insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, customer_code, detail)
  values (p_executed_by, case when p_executed_by is null then 'system' else 'staff' end,
          'deletion_executed', 'deletion_requests', r.id, r.customer_code,
          jsonb_build_object('scope', r.scope));

  perform set_config('aevoro.deletion_process', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Convenience views (they respect the caller's row-level security)
-- ---------------------------------------------------------------------------

create view public.current_profiles with (security_invoker = true) as
  select distinct on (customer_id) *
  from public.customer_profiles
  order by customer_id, version desc;

create view public.current_consents with (security_invoker = true) as
  select distinct on (customer_id, consent_type) customer_id, consent_type, granted, notice_version, created_at
  from public.customer_consents
  order by customer_id, consent_type, seq desc;

-- ---------------------------------------------------------------------------
-- Row-level security (rule 5)
-- ---------------------------------------------------------------------------

alter table public.clinics enable row level security;
alter table public.clinic_users enable row level security;
alter table public.customers enable row level security;
alter table public.customer_profiles enable row level security;
alter table public.customer_consents enable row level security;
alter table public.skin_assessments enable row level security;
alter table public.assessment_images enable row level security;
alter table public.skin_metrics enable row level security;
alter table public.facial_analysis_regions enable row level security;
alter table public.recommendation_rules enable row level security;
alter table public.treatment_recommendations enable row level security;
alter table public.consultation_notes enable row level security;
alter table public.report_documents enable row level security;
alter table public.audit_logs enable row level security;
alter table public.deletion_requests enable row level security;
alter table public.retention_settings enable row level security;

create policy clinics_read on public.clinics for select to authenticated using (true);
create policy clinic_users_read on public.clinic_users for select to authenticated
  using (id = (select auth.uid()) or public.is_super_admin());

create policy customers_read on public.customers for select to authenticated
  using (public.can_view_customer(id));
create policy profiles_read on public.customer_profiles for select to authenticated
  using (public.can_view_customer(customer_id));
create policy consents_read on public.customer_consents for select to authenticated
  using (public.can_view_customer(customer_id));
create policy assessments_read on public.skin_assessments for select to authenticated
  using (public.can_view_customer(customer_id));
create policy images_read on public.assessment_images for select to authenticated
  using (public.can_view_customer(customer_id));
create policy metrics_read on public.skin_metrics for select to authenticated
  using (public.can_view_customer(customer_id));
create policy regions_read on public.facial_analysis_regions for select to authenticated
  using (public.can_view_customer(customer_id));
create policy recommendations_read on public.treatment_recommendations for select to authenticated
  using (public.can_view_customer(customer_id));
create policy reports_read on public.report_documents for select to authenticated
  using (public.can_view_customer(customer_id));
create policy notes_read on public.consultation_notes for select to authenticated
  using (public.can_view_customer(customer_id));
create policy notes_write on public.consultation_notes for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.current_staff_role() is not null
    and public.can_view_customer(customer_id)
  );

create policy rules_read on public.recommendation_rules for select to authenticated using (true);
create policy audit_read on public.audit_logs for select to authenticated using (public.is_super_admin());
create policy deletion_read on public.deletion_requests for select to authenticated
  using (customer_id = (select auth.uid()) or public.is_super_admin());
create policy retention_read on public.retention_settings for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Privileges: nothing is open to anonymous visitors, customers only read,
-- and every change goes through the functions above.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on
  public.clinics, public.clinic_users, public.customers, public.customer_profiles,
  public.customer_consents, public.skin_assessments, public.assessment_images,
  public.skin_metrics, public.facial_analysis_regions, public.recommendation_rules,
  public.treatment_recommendations, public.consultation_notes, public.report_documents,
  public.audit_logs, public.deletion_requests, public.retention_settings,
  public.current_profiles, public.current_consents
to authenticated;
grant insert on public.consultation_notes to authenticated;

grant execute on function
  public.current_staff_role(), public.is_super_admin(),
  public.has_consent(uuid, public.consent_type), public.can_view_customer(uuid),
  public.register_customer(text, integer, text, text, text[], text, boolean, boolean, boolean,
                           boolean, boolean, text, text, text, text, text, text),
  public.update_profile(text, integer, text, text, text[], text, text, text, text, text, text),
  public.set_consent(public.consent_type, boolean, text),
  public.request_deletion(public.deletion_scope, uuid, text)
to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Private storage: no public buckets and no direct customer access.
-- The server hands out 60-second signed links after checking access.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('assessment-images', 'assessment-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('reports', 'reports', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

-- Objects added by later migrations start closed; each must grant what it needs.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
