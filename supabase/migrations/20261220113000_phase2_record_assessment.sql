-- Phase 2: one scan becomes one complete assessment, or nothing is saved.

-- Result rows can only be added while their assessment is being recorded.
-- Once an assessment is completed or failed, nothing can be added to it.
create function public.tg_result_rows_while_pending()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select a.status from public.skin_assessments a where a.id = new.assessment_id) <> 'pending' then
    raise exception 'Results can only be added while an assessment is being recorded' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger assessment_images_while_pending before insert on public.assessment_images
  for each row execute function public.tg_result_rows_while_pending();
create trigger skin_metrics_while_pending before insert on public.skin_metrics
  for each row execute function public.tg_result_rows_while_pending();
create trigger facial_regions_while_pending before insert on public.facial_analysis_regions
  for each row execute function public.tg_result_rows_while_pending();

insert into public.retention_settings (key, value, description) values
  ('daily_scan_limit', 20, 'Most skin analyses one customer can start in 24 hours');

-- Records a finished scan in one transaction: the assessment (with the age and
-- name from the profile in force), the photo, every measurement and the facial
-- map, then marks it completed. Any error rolls the whole scan back.
-- Called only by the server, after it has checked the photo and run the engine.
create function public.record_assessment(
  p_customer uuid,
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
    coalesce(p_capture_quality, '{}'::jsonb), p_customer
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

revoke all on function public.record_assessment(uuid, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_assessment(uuid, text, text, jsonb, jsonb, jsonb, numeric, jsonb, jsonb)
  to service_role;
