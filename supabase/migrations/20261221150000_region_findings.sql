-- DERM IQ phase 2: region findings are saved with each new assessment.
--
-- * area_findings gains spread (how far a sign reaches in the region) and visibility (how much of
--   the region the AI could see). Confidence is worked out by the app from visibility and the
--   photo's conditions, never taken from the model.
-- * Findings come from provider_result -> 'region_findings', copied by a trigger when the
--   assessment is completed (the one moment its engine result is written), in the same
--   transaction, so record_assessment needs no change and a scan is saved with all its findings
--   or not at all. Rows that don't fit the rules are skipped, never stored half-right.
-- * referral_flags: "have this checked by a doctor" notes from the AI. They name a region and a
--   reason from a fixed list, never a condition. Like findings, they can't be changed or removed.

alter table public.area_findings
  add column spread text not null default 'none' check (spread in ('none', 'single', 'scattered', 'widespread')),
  add column visibility text not null default 'full' check (visibility in ('full', 'partial', 'hidden')),
  add constraint area_findings_spread_matches_grade check (coalesce(grade, 0) > 0 or spread = 'none');

create table public.referral_flags (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  area text not null check (area in (
    'forehead', 'glabella', 'right_temple', 'left_temple', 'right_under_eye', 'left_under_eye',
    'nose', 'right_cheek', 'left_cheek', 'perioral', 'chin', 'jawline'
  )),
  reason text not null check (reason in (
    'mark_unlike_others', 'irregular_or_multicoloured_mark', 'bleeding_or_crusted',
    'open_or_sore_skin', 'severe_redness_or_swelling'
  )),
  is_demo boolean not null,
  created_at timestamptz not null default now(),
  unique (assessment_id, area, reason)
);
create index referral_flags_customer on public.referral_flags (customer_id);

create trigger referral_flags_no_update before update on public.referral_flags
  for each row execute function public.tg_forbid_update();
create trigger referral_flags_no_delete before delete on public.referral_flags
  for each row execute function public.tg_forbid_delete();

create function public.tg_assessment_region_findings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_areas constant text[] := array[
    'forehead', 'glabella', 'right_temple', 'left_temple', 'right_under_eye', 'left_under_eye',
    'nose', 'right_cheek', 'left_cheek', 'perioral', 'chin', 'jawline'];
begin
  if jsonb_typeof(new.provider_result -> 'region_findings') = 'array' then
    insert into public.area_findings (
      assessment_id, customer_id, area, concern, grade, spread, visibility, features, confidence,
      is_demo, engine, engine_version)
    select new.id, new.customer_id, f.area, f.concern, f.grade, f.spread, f.visibility,
      f.features, f.confidence, new.is_demo, new.provider, new.provider_model_version
    from (
      select
        e ->> 'area' as area,
        e ->> 'concern' as concern,
        case when jsonb_typeof(e -> 'grade') = 'number' then (e ->> 'grade')::numeric end as grade_raw,
        (case when jsonb_typeof(e -> 'grade') = 'number' then (e ->> 'grade')::numeric end)::smallint as grade,
        coalesce(e ->> 'spread', 'none') as spread,
        coalesce(e ->> 'visibility', 'full') as visibility,
        coalesce(e ->> 'confidence', 'low') as confidence,
        case when jsonb_typeof(e -> 'features') = 'array'
          then array(select jsonb_array_elements_text(e -> 'features') limit 12)
          else '{}'::text[] end as features
      from jsonb_array_elements(new.provider_result -> 'region_findings') e
      where jsonb_typeof(e) = 'object'
    ) f
    where f.area = any (v_areas)
      and f.concern ~ '^[a-z][a-z_]{2,40}$'
      and (f.grade_raw is null or (f.grade_raw = trunc(f.grade_raw) and f.grade_raw between 0 and 4))
      and f.spread in ('none', 'single', 'scattered', 'widespread')
      and (coalesce(f.grade, 0) > 0 or f.spread = 'none')
      and f.visibility in ('full', 'partial', 'hidden')
      and f.confidence in ('low', 'medium', 'high')
      and (f.grade is not null or f.confidence = 'low')
    on conflict (assessment_id, area, concern) do nothing;
  end if;

  if jsonb_typeof(new.provider_result -> 'referrals') = 'array' then
    insert into public.referral_flags (assessment_id, customer_id, area, reason, is_demo)
    select new.id, new.customer_id, e ->> 'area', e ->> 'reason', new.is_demo
    from jsonb_array_elements(new.provider_result -> 'referrals') e
    where jsonb_typeof(e) = 'object'
      and e ->> 'area' = any (v_areas)
      and e ->> 'reason' in ('mark_unlike_others', 'irregular_or_multicoloured_mark', 'bleeding_or_crusted',
        'open_or_sore_skin', 'severe_redness_or_swelling')
    on conflict (assessment_id, area, reason) do nothing;
  end if;
  return null;
end;
$$;

create trigger assessment_region_findings after update of status on public.skin_assessments
  for each row when (old.status = 'pending' and new.status = 'completed')
  execute function public.tg_assessment_region_findings();

revoke all on function public.tg_assessment_region_findings() from public, anon, authenticated;

alter table public.referral_flags enable row level security;
create policy referral_flags_read on public.referral_flags for select to authenticated
  using (public.can_view_customer(customer_id));
grant select on public.referral_flags to authenticated;
grant all on public.referral_flags to service_role;
