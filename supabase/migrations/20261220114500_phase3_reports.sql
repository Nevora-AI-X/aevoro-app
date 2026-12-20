-- Phase 3: one PDF report per assessment.

-- A report can only be issued for a completed assessment.
create function public.tg_report_needs_completed_assessment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select a.status from public.skin_assessments a where a.id = new.assessment_id) <> 'completed' then
    raise exception 'Reports are only issued for completed assessments' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger report_documents_completed_only before insert on public.report_documents
  for each row execute function public.tg_report_needs_completed_assessment();

-- Remember which assessment a photo or report deletion belongs to, so a deleted
-- report is never quietly issued again.
alter table public.deletion_requests add column assessment_id uuid;

create function public.tg_deletion_request_assessment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.scope = 'report' then
    select r.assessment_id into new.assessment_id from public.report_documents r where r.id = new.target_id;
  elsif new.scope = 'image' then
    select i.assessment_id into new.assessment_id from public.assessment_images i where i.id = new.target_id;
  else
    new.assessment_id := null;
  end if;
  return new;
end;
$$;

create trigger deletion_requests_assessment before insert on public.deletion_requests
  for each row execute function public.tg_deletion_request_assessment();
