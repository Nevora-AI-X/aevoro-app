-- Separate consents with their exact wording kept, saving photos as a choice, and clinic sharing that
-- names the clinic and the kinds of information shared.

-- 1. The wording of each consent. A new wording is a new row; old ones never change.
create table public.consent_wordings (
  consent_type public.consent_type not null,
  version text not null,
  wording text not null,
  created_at timestamptz not null default now(),
  primary key (consent_type, version)
);
alter table public.consent_wordings enable row level security;
create policy consent_wordings_read on public.consent_wordings for select to authenticated using (true);
revoke all on public.consent_wordings from anon, authenticated;
grant select on public.consent_wordings to authenticated, service_role;
create trigger consent_wordings_forbid_update before update on public.consent_wordings
  for each row execute function public.tg_forbid_update();
create trigger consent_wordings_forbid_delete before delete on public.consent_wordings
  for each row execute function public.tg_forbid_delete();

insert into public.consent_wordings (consent_type, version, wording) values
  ('image_processing', '1.0-draft', 'I explicitly agree that AEVORO may process my face photograph and related image information to analyse the visible appearance of my skin and generate my cosmetic skin-analysis report. This processing may involve AI services provided by Anthropic and infrastructure providers identified in the AEVORO Privacy Notice. I understand that some image-derived information may constitute sensitive personal data under applicable law. I understand that AI results may be inaccurate and are not a medical diagnosis.'),
  ('report_storage', '1.0-draft', 'I agree that AEVORO may securely save my submitted photographs, image-analysis information and skin reports in my account so that I can review my history and compare results over time. I understand that I can withdraw this permission or request account deletion, subject to applicable legal retention requirements.'),
  ('lifestyle_questionnaire', '1.0-draft', 'I choose to provide answers to AEVORO''s optional lifestyle questionnaire. I understand that these answers will be used to provide additional context for my cosmetic skin-analysis report. I may leave these questions unanswered.'),
  ('health_information', '1.0-draft', 'I explicitly agree that AEVORO may collect and process the health information I choose to provide, such as allergies, pregnancy or breastfeeding status, menstrual-cycle-related skin changes and recent prescription skin treatments. I understand that this information may constitute sensitive personal data. It will be used only for the purposes explained in the AEVORO Privacy Notice. I may withdraw this consent through the available privacy controls or by contacting AEVORO.'),
  ('clinic_sharing', '1.0-draft', 'I authorise AEVORO to share the information I have selected ([selected information]) with [clinic] through the AEVORO platform so that its authorised professionals can discuss my cosmetic skin concerns and provide relevant services. I understand that the clinic may maintain its own treatment records and that stopping sharing will revoke future access through AEVORO but may not delete copies already downloaded or records the clinic is required to retain.'),
  ('marketing', '1.0-draft', 'I agree to receive marketing news, product updates and promotional offers from AEVORO by email. I can unsubscribe at any time.'),
  ('overseas_transfer', '1.0-draft', 'I explicitly agree that AEVORO may transfer my personal data, including the information described in the AEVORO Privacy Notice, to the overseas service providers and countries identified in that notice for the purposes of hosting, storage, AI analysis and operation of the service. I understand that the applicable safeguards and transfer arrangements are explained in the Privacy Notice.');

-- Rows made before this migration keep null: their wording was not stored and isn't guessed now.
alter table public.customer_consents
  add column wording_version text,
  add column wording text,
  add column clinic_name text,
  add column shared_categories text[],
  add column outcome text;

create or replace view public.current_consents with (security_invoker = true) as
  select distinct on (customer_id, consent_type)
    customer_id, consent_type, granted, notice_version, created_at, wording_version, wording, clinic_name, shared_categories
  from public.customer_consents
  order by customer_id, consent_type, seq desc;

-- What each kind of clinic sharing is called in the wording.
create function public.sharing_label(p_category text) returns text
language sql immutable set search_path = '' as $$
  select case p_category
    when 'profile' then 'my contact details and skin profile'
    when 'reports' then 'my skin results and PDF reports, which show the photograph they were made from'
    when 'photos' then 'my original photographs'
    when 'lifestyle' then 'my lifestyle answers'
    when 'health' then 'my health answers'
    when 'history' then 'results from before I linked this clinic'
  end
$$;

create function public.tg_consent_wording() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_last public.customer_consents;
  v_text public.consent_wordings;
begin
  if new.granted then
    select * into v_text from public.consent_wordings w
    where w.consent_type = new.consent_type order by w.created_at desc, w.version desc limit 1;
    new.wording_version := v_text.version;
    new.wording := replace(replace(v_text.wording,
      '[clinic]', coalesce(new.clinic_name, 'my clinic')),
      '[selected information]', coalesce((select string_agg(public.sharing_label(c), '; ' order by n)
        from unnest(new.shared_categories) with ordinality as t(c, n)), 'none'));
  else
    -- A withdrawal points to the wording that was agreed to.
    select * into v_last from public.customer_consents c
    where c.customer_id = new.customer_id and c.consent_type = new.consent_type and c.granted
    order by c.seq desc limit 1;
    new.wording_version := v_last.wording_version;
    new.wording := v_last.wording;
    new.clinic_name := coalesce(new.clinic_name, v_last.clinic_name);
    new.shared_categories := coalesce(new.shared_categories, v_last.shared_categories);
  end if;
  return new;
end;
$$;
create trigger customer_consents_wording before insert on public.customer_consents
  for each row execute function public.tg_consent_wording();

-- 2. Reading the privacy notice is an acknowledgement, not a consent, so it has its own record.
create table public.notice_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  notice_version text not null,
  created_at timestamptz not null default now(),
  unique (customer_id, notice_version)
);
alter table public.notice_acknowledgements enable row level security;
create policy notice_acknowledgements_read on public.notice_acknowledgements for select to authenticated
  using (customer_id = (select auth.uid()) or public.is_super_admin());
revoke all on public.notice_acknowledgements from anon, authenticated;
grant select on public.notice_acknowledgements to authenticated;
grant select, insert on public.notice_acknowledgements to service_role;
create trigger notice_acknowledgements_forbid_update before update on public.notice_acknowledgements
  for each row execute function public.tg_forbid_update();
create trigger notice_acknowledgements_guard_delete before delete on public.notice_acknowledgements
  for each row execute function public.tg_forbid_delete();
insert into public.notice_acknowledgements (customer_id, notice_version, created_at)
  select customer_id, notice_version, min(created_at) from public.customer_consents
  where consent_type = 'privacy_notice' and granted group by 1, 2;

-- 3. What a clinic may see: the kinds the customer chose, for the clinic they chose, from the day they linked it.
alter table public.customers
  add column shared_categories text[] not null default '{}'
    check (shared_categories <@ array['profile', 'reports', 'photos', 'lifestyle', 'health', 'history']),
  add column clinic_linked_at timestamptz;
-- Links made before this choice existed were agreed to as one: profile, photos, reports and answers.
update public.customers set clinic_linked_at = now(),
  shared_categories = array['profile', 'reports', 'photos', 'lifestyle', 'health', 'history']
  where clinic_id is not null;

alter table public.skin_assessments
  add column expires_at timestamptz,
  add column content_removed_at timestamptz;

create function public.can_view_assessment(p_customer uuid, p_assessment uuid, p_photo boolean default false)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_view_customer(p_customer) and exists (
    select 1 from public.skin_assessments a
    where a.id = p_assessment and a.customer_id = p_customer
      and (a.expires_at is null or a.expires_at > now())
      and (
        (select auth.uid()) = p_customer
        or public.is_super_admin()
        -- The clinic's own before and after photos are its treatment record.
        or exists (
          select 1 from public.treatment_photos p
          join public.treatment_sessions t on t.id = p.session_id
          join public.clinic_users s on s.id = (select auth.uid()) and s.clinic_id = t.clinic_id
          where p.assessment_id = a.id
        )
        or exists (
          select 1 from public.customers c
          where c.id = p_customer and 'reports' = any (c.shared_categories)
            and (not p_photo or 'photos' = any (c.shared_categories))
            and ('history' = any (c.shared_categories) or a.assessed_at >= c.clinic_linked_at)
        )
      )
  )
$$;

create function public.can_view_answer(p_customer uuid, p_health boolean, p_by uuid, p_at timestamptz)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_view_customer(p_customer)
    and (
      (select auth.uid()) = p_customer
      or (
        (not p_health or public.has_consent(p_customer, 'health_information'))
        and (
          public.is_super_admin()
          or (select auth.uid()) = p_by
          or exists (
            select 1 from public.customers c
            where c.id = p_customer
              and (case when p_health then 'health' else 'lifestyle' end) = any (c.shared_categories)
              and ('history' = any (c.shared_categories) or p_at >= c.clinic_linked_at)
          )
        )
      )
    )
$$;
revoke execute on function public.can_view_assessment(uuid, uuid, boolean), public.can_view_answer(uuid, boolean, uuid, timestamptz), public.sharing_label(text) from public, anon;
grant execute on function public.can_view_assessment(uuid, uuid, boolean), public.can_view_answer(uuid, boolean, uuid, timestamptz), public.sharing_label(text) to authenticated, service_role;

alter policy assessments_read on public.skin_assessments using (public.can_view_assessment(customer_id, id));
alter policy metrics_read on public.skin_metrics using (public.can_view_assessment(customer_id, assessment_id));
alter policy regions_read on public.facial_analysis_regions using (public.can_view_assessment(customer_id, assessment_id));
alter policy face_areas_read on public.face_areas using (public.can_view_assessment(customer_id, assessment_id));
alter policy area_findings_read on public.area_findings using (public.can_view_assessment(customer_id, assessment_id));
alter policy referral_flags_read on public.referral_flags using (public.can_view_assessment(customer_id, assessment_id));
alter policy recommendations_read on public.treatment_recommendations using (public.can_view_assessment(customer_id, assessment_id));
alter policy reports_read on public.report_documents using (public.can_view_assessment(customer_id, assessment_id));
alter policy images_read on public.assessment_images using (public.can_view_assessment(customer_id, assessment_id, true));
alter policy consultation_answers_read on public.consultation_answers using (public.can_view_answer(customer_id, is_health, answered_by, created_at));

-- 4. Registration: the notice is acknowledged, analysis and the transfer are needed, the rest is a choice.
create or replace function public.register_customer(
  p_full_name text, p_age_years integer, p_mobile text, p_country text, p_main_concerns text[], p_notice_version text,
  p_consent_privacy boolean, p_consent_image_processing boolean, p_consent_report_storage boolean,
  p_consent_overseas_transfer boolean default false, p_consent_marketing boolean default false,
  p_consent_clinic_sharing boolean default false, p_gender text default null, p_skin_type text default null,
  p_skincare_routine text default null, p_sensitivities text default null, p_previous_treatments text default null,
  p_notes text default null
)
returns text
language plpgsql security definer set search_path = '' as $$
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
  if not (coalesce(p_consent_privacy, false) and coalesce(p_consent_image_processing, false)
          and coalesce(p_consent_overseas_transfer, false)) then
    raise exception 'The privacy notice, photo processing and overseas transfer are required' using errcode = 'P0001';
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
  insert into public.notice_acknowledgements (customer_id, notice_version) values (v_uid, p_notice_version);
  -- p_consent_clinic_sharing is ignored: sharing is agreed to for a named clinic, when it is linked.
  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
  values
    (v_uid, 'image_processing', true, p_notice_version, v_uid),
    (v_uid, 'overseas_transfer', true, p_notice_version, v_uid),
    (v_uid, 'report_storage', coalesce(p_consent_report_storage, false), p_notice_version, v_uid),
    (v_uid, 'marketing', coalesce(p_consent_marketing, false), p_notice_version, v_uid);
  return v_code;
end;
$$;

create or replace function public.accept_notice(p_notice_version text, p_consent_privacy boolean, p_consent_overseas_transfer boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  perform 1 from public.customers where id = v_uid for update;
  if v_uid is null or not found then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  if not (coalesce(p_consent_privacy, false) and coalesce(p_consent_overseas_transfer, false)) then
    raise exception 'Both are needed to start new analyses' using errcode = 'P0001';
  end if;
  insert into public.notice_acknowledgements (customer_id, notice_version) values (v_uid, p_notice_version)
    on conflict do nothing;
  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
  select v_uid, 'overseas_transfer', true, p_notice_version, v_uid
  where not exists (
    select 1 from public.current_consents c
    where c.customer_id = v_uid and c.consent_type = 'overseas_transfer' and c.granted and c.notice_version = p_notice_version
  );
end;
$$;

-- 5. Giving and withdrawing a consent. A withdrawal acts at once and its result is kept with it.
create or replace function public.set_consent(p_type public.consent_type, p_granted boolean, p_notice_version text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
  v_outcome text;
begin
  -- The lock stops an answer or a photo being saved while its consent is being withdrawn.
  perform 1 from public.customers where id = v_uid for update;
  if v_uid is null or not found then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  if p_type::text not in ('image_processing', 'report_storage', 'lifestyle_questionnaire', 'health_information', 'marketing', 'clinic_sharing') then
    raise exception 'This consent cannot be changed here' using errcode = 'P0001';
  end if;
  if p_type = 'clinic_sharing' and p_granted then
    raise exception 'Choose the clinic and what to share with it' using errcode = 'P0001';
  end if;
  if public.has_consent(v_uid, p_type) = p_granted then
    return;
  end if;

  if p_granted then
    if p_type = 'report_storage' then
      perform set_config('aevoro.deletion_process', 'on', true);
      update public.skin_assessments set expires_at = null
        where customer_id = v_uid and expires_at > now() and content_removed_at is null;
      get diagnostics v_count = row_count;
      perform set_config('aevoro.deletion_process', 'off', true);
      if v_count > 0 then v_outcome := format('%s temporary analyses are now kept', v_count); end if;
    end if;
  elsif p_type::text in ('health_information', 'lifestyle_questionnaire') then
    perform set_config('aevoro.deletion_process', 'on', true);
    delete from public.consultation_answers where customer_id = v_uid and is_health = (p_type::text = 'health_information');
    get diagnostics v_count = row_count;
    perform set_config('aevoro.deletion_process', 'off', true);
    v_outcome := format('%s answers deleted', v_count);
    insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, customer_code, detail)
    values (v_uid, 'customer', case when p_type::text = 'health_information' then 'health_answers_deleted' else 'lifestyle_answers_deleted' end,
            'consultation_answers', v_uid, (select c.customer_code from public.customers c where c.id = v_uid),
            jsonb_build_object('answers', v_count));
  elsif p_type = 'report_storage' then
    perform set_config('aevoro.deletion_process', 'on', true);
    update public.skin_assessments a set expires_at = now() + interval '24 hours'
      where a.customer_id = v_uid and a.expires_at is null
        and not exists (select 1 from public.treatment_photos p where p.assessment_id = a.id);
    get diagnostics v_count = row_count;
    perform set_config('aevoro.deletion_process', 'off', true);
    v_outcome := format('%s saved analyses close in 24 hours and are then deleted', v_count);
  elsif p_type = 'image_processing' then
    v_outcome := 'New analyses are blocked';
  elsif p_type = 'marketing' then
    v_outcome := 'Marketing emails stopped';
  else
    v_outcome := 'The clinic''s access has ended';
  end if;

  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by, outcome)
  values (v_uid, p_type, p_granted, p_notice_version, v_uid, v_outcome);
end;
$$;

create function public.tg_lifestyle_answer_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (new.is_health or new.question_key like 'health\_%') then
    perform 1 from public.customers where id = new.customer_id for share;
    if not public.has_consent(new.customer_id, 'lifestyle_questionnaire') then
      raise exception 'Lifestyle answers need the customer''s agreement to the questionnaire' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger consultation_answers_lifestyle before insert on public.consultation_answers
  for each row execute function public.tg_lifestyle_answer_consent();
-- Answers given before this consent existed were typed in by choice; they stay, and the switch deletes them.
insert into public.customer_consents (customer_id, consent_type, granted, notice_version)
  select distinct a.customer_id, 'lifestyle_questionnaire'::public.consent_type, true, 'before-1.0'
  from public.consultation_answers a where not a.is_health;

-- 6. Linking a clinic: a named clinic and chosen kinds of information. Calling it again changes the choice.
drop function public.link_clinic(text, text);
create function public.link_clinic(p_code text, p_notice_version text, p_categories text[])
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_clinic public.clinics;
  v_before public.customers;
  v_categories text[];
begin
  select * into v_before from public.customers where id = v_uid and status = 'active' for update;
  if v_uid is null or v_before.id is null then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  select * into v_clinic from public.clinics where code = upper(btrim(coalesce(p_code, ''))) and active;
  if v_clinic.id is null then
    raise exception 'Clinic code not found' using errcode = 'P0001';
  end if;
  -- In one fixed order. The profile is always part of it: a clinic can't advise someone it can't identify.
  select array_agg(k order by n) into v_categories
  from unnest(array['profile', 'reports', 'photos', 'lifestyle', 'health', 'history']) with ordinality as t(k, n)
  where k = 'profile' or k = any (p_categories);
  if p_categories is null or not p_categories <@ array['profile', 'reports', 'photos', 'lifestyle', 'health', 'history'] then
    raise exception 'Choose what to share' using errcode = 'P0001';
  end if;
  if 'photos' = any (v_categories) and not 'reports' = any (v_categories) then
    raise exception 'Original photos are shared together with results' using errcode = 'P0001';
  end if;
  if v_before.clinic_id = v_clinic.id and v_before.shared_categories = v_categories and public.has_consent(v_uid, 'clinic_sharing') then
    return v_clinic.name;
  end if;
  update public.customers set clinic_id = v_clinic.id, shared_categories = v_categories,
    clinic_linked_at = case when clinic_id is distinct from v_clinic.id or not public.has_consent(v_uid, 'clinic_sharing') then now() else clinic_linked_at end
    where id = v_uid;
  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by, clinic_name, shared_categories)
  values (v_uid, 'clinic_sharing', true, p_notice_version, v_uid, v_clinic.name, v_categories);
  return v_clinic.name;
end;
$$;
revoke execute on function public.link_clinic(text, text, text[]) from public, anon;
grant execute on function public.link_clinic(text, text, text[]) to authenticated;

create or replace function public.unlink_clinic(p_notice_version text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.customers where id = v_uid) then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  update public.customers set clinic_id = null, shared_categories = '{}', clinic_linked_at = null
    where id = v_uid and clinic_id is not null;
  if public.has_consent(v_uid, 'clinic_sharing') then
    insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by, outcome)
    values (v_uid, 'clinic_sharing', false, p_notice_version, v_uid, 'The clinic''s access has ended');
  end if;
end;
$$;

-- 7. Analyses that aren't saved: open for 24 hours, then deleted by the daily job.
create function public.tg_assessment_expiry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_consent(new.customer_id, 'report_storage') then
    new.expires_at := now() + interval '24 hours';
  end if;
  return new;
end;
$$;
create trigger skin_assessments_expiry before insert on public.skin_assessments
  for each row execute function public.tg_assessment_expiry();

-- A clinic's before and after photos are records that stay, so they need the consent to save photos.
create function public.tg_treatment_photo_storage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_consent(new.customer_id, 'report_storage') then
    raise exception 'The client has not given consent to save photos' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger treatment_photos_storage before insert on public.treatment_photos
  for each row execute function public.tg_treatment_photo_storage();

create or replace function public.tg_assessment_guard_update()
returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Expiry and removal of what is no longer saved. The report's identity never changes.
  if coalesce(current_setting('aevoro.deletion_process', true), '') = 'on'
     and to_jsonb(new) - array['expires_at', 'content_removed_at', 'overall_score', 'provider_result', 'capture_quality']
       = to_jsonb(old) - array['expires_at', 'content_removed_at', 'overall_score', 'provider_result', 'capture_quality'] then
    return new;
  end if;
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
     or new.expires_at is distinct from old.expires_at
     or new.content_removed_at is distinct from old.content_removed_at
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

create function public.expired_assessments()
returns table (id uuid, photos text[], reports text[])
language sql stable security definer set search_path = '' as $$
  select a.id,
    coalesce((select array_agg(i.storage_path) from public.assessment_images i where i.assessment_id = a.id), '{}'),
    coalesce((select array_agg(r.storage_path) from public.report_documents r where r.assessment_id = a.id), '{}')
  from public.skin_assessments a
  where a.expires_at <= now() and a.content_removed_at is null and not public.on_legal_hold(a.customer_id)
  order by a.expires_at
$$;

-- Removes the records after the files. If a professional wrote notes or a plan on it, those stay and only
-- the photo, results and report go.
create function public.remove_expired_assessment(p_assessment uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.skin_assessments;
  v_kept boolean;
begin
  select * into a from public.skin_assessments where id = p_assessment for update;
  if a.id is null or a.expires_at is null or a.expires_at > now() or public.on_legal_hold(a.customer_id) then
    raise exception 'This analysis can''t be removed' using errcode = 'P0001';
  end if;
  v_kept := exists (select 1 from public.consultation_notes n where n.assessment_id = a.id and n.author_id <> a.customer_id)
    or exists (select 1 from public.action_plans p where p.assessment_id = a.id and p.edited_by <> a.customer_id)
    or exists (select 1 from public.quotations q where q.assessment_id = a.id);
  perform set_config('aevoro.deletion_process', 'on', true);
  if v_kept then
    delete from public.report_documents where assessment_id = a.id;
    delete from public.assessment_images where assessment_id = a.id;
    delete from public.skin_metrics where assessment_id = a.id;
    delete from public.facial_analysis_regions where assessment_id = a.id;
    delete from public.face_areas where assessment_id = a.id;
    delete from public.area_findings where assessment_id = a.id;
    delete from public.referral_flags where assessment_id = a.id;
    delete from public.treatment_recommendations where assessment_id = a.id;
    delete from public.consultation_answers where consultation_id in (select c.id from public.consultations c where c.assessment_id = a.id);
    update public.skin_assessments set content_removed_at = now(), overall_score = null, provider_result = '{}', capture_quality = '{}' where id = a.id;
  else
    delete from public.skin_assessments where id = a.id;
  end if;
  perform set_config('aevoro.deletion_process', 'off', true);
  insert into public.audit_logs (actor_kind, action, target_table, target_id, customer_code, detail)
  values ('system', 'unsaved_analysis_deleted', 'skin_assessments', a.id,
    (select c.customer_code from public.customers c where c.id = a.customer_id), jsonb_build_object('clinic_entries_kept', v_kept));
end;
$$;
revoke execute on function public.expired_assessments(), public.remove_expired_assessment(uuid),
  public.tg_consent_wording(), public.tg_lifestyle_answer_consent(), public.tg_assessment_expiry(), public.tg_treatment_photo_storage()
  from public, anon, authenticated;
grant execute on function public.expired_assessments(), public.remove_expired_assessment(uuid) to service_role;

-- 8. The proof of consent kept after a deletion also names the wording and the notices read.
create or replace function public.tg_customer_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.on_legal_hold(old.id) then
    raise exception 'This account is on legal hold and can''t be deleted' using errcode = 'P0001';
  end if;
  insert into public.consent_evidence (customer_code, email_fingerprint, consents, keep_until)
  select old.customer_code,
    (select encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex') from auth.users u where u.id = old.id),
    coalesce((select jsonb_agg(jsonb_build_object('type', c.consent_type, 'granted', c.granted,
      'version', c.notice_version, 'wording', c.wording_version, 'at', c.created_at) order by c.seq)
      from public.customer_consents c where c.customer_id = old.id), '[]')
    || coalesce((select jsonb_agg(jsonb_build_object('type', 'notice_read', 'granted', true,
      'version', n.notice_version, 'at', n.created_at) order by n.created_at)
      from public.notice_acknowledgements n where n.customer_id = old.id), '[]'),
    now() + make_interval(months => public.retention_value('consent_evidence_months', 72));
  delete from public.legal_holds where customer_id = old.id;
  return old;
end;
$$;

-- 9. A clinic sees only the consents it needs before taking a photo, not the client's other choices or other clinics.
alter policy consents_read on public.customer_consents using (
  customer_id = (select auth.uid()) or public.is_super_admin()
  or (consent_type in ('image_processing', 'report_storage', 'overseas_transfer') and public.can_view_customer(customer_id))
);

-- 10. A clinic's code isn't readable from the table, so looking one up and showing one's own clinic go through functions.
create function public.find_clinic(p_code text) returns table (name text, code text)
language sql stable security definer set search_path = '' as $$
  select k.name, k.code from public.clinics k
  where k.code = upper(btrim(p_code)) and k.active
    and exists (select 1 from public.customers c where c.id = (select auth.uid()) and c.status = 'active')
$$;
create function public.my_clinic() returns table (name text, code text, shared text[])
language sql stable security definer set search_path = '' as $$
  select k.name, k.code, c.shared_categories from public.customers c join public.clinics k on k.id = c.clinic_id
  where c.id = (select auth.uid()) and public.has_consent(c.id, 'clinic_sharing')
$$;
revoke execute on function public.find_clinic(text), public.my_clinic() from public, anon;
grant execute on function public.find_clinic(text), public.my_clinic() to authenticated;
