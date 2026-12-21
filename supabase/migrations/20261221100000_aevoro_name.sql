-- The company name is AEVORO (2026-12-21: the earlier AEVORA spelling was a mix-up).
-- New Customer IDs and report numbers use AEVORO. IDs and report numbers already issued keep
-- their prefix: records are never rewritten, and every issued PDF report is sealed with a
-- SHA-256 fingerprint of its exact contents. Search finds both spellings.

alter table public.customers
  alter column customer_code set default ('AEVORO-' || lpad(nextval('public.customer_code_seq')::text, 6, '0'));

-- Same as before, with the AEVORO report number prefix.
create or replace function public.tg_assessment_before_insert()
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

update public.treatment_types
set name = 'VYRA', description = 'A treatment with AEVORO''s VYRA device.'
where name = 'VYRA';

update public.clinics
set name = 'AEVORO Demo Clinic'
where code = 'DEMO01' and name = 'AEVORA Demo Clinic';
