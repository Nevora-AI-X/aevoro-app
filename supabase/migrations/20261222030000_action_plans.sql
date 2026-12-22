-- DERM IQ phase 6: the therapist's Top 5 actions for one assessment.
--
-- The app suggests five actions from reviewed rules; a clinic professional can edit them and save.
-- Each save is a new, permanent version (the latest counts), so earlier versions stay on record.
-- Only staff who may see the customer can save; the customer can read their own.
-- Rows cascade from customers, so the existing deletion process removes them.

create table public.action_plans (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  version integer not null default 0,
  -- One to five plain-text actions, 5 to 200 characters each.
  items jsonb not null,
  -- The version of the reviewed rules the suggestion came from.
  suggested_from text not null check (suggested_from ~ '^[a-z0-9._-]{2,40}$'),
  edited_by uuid not null,
  created_at timestamptz not null default now(),
  unique (assessment_id, version)
);
create index action_plans_customer on public.action_plans (customer_id);

create function public.tg_action_plan_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.skin_assessments a
    where a.id = new.assessment_id and a.customer_id = new.customer_id and a.status = 'completed'
  ) then
    raise exception 'The plan must belong to a completed assessment of the same customer' using errcode = 'P0001';
  end if;
  if jsonb_typeof(new.items) <> 'array'
     or jsonb_array_length(new.items) not between 1 and 5
     or exists (
       select 1 from jsonb_array_elements(new.items) e
       where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') not between 5 and 200
     ) then
    raise exception 'A plan has 1 to 5 actions of 5 to 200 characters each' using errcode = 'P0001';
  end if;
  -- Serialise saves for one assessment, then number the version.
  perform pg_advisory_xact_lock(hashtext(new.assessment_id::text));
  select coalesce(max(p.version), 0) + 1 into new.version
  from public.action_plans p where p.assessment_id = new.assessment_id;
  return new;
end;
$$;

create trigger action_plans_check before insert on public.action_plans
  for each row execute function public.tg_action_plan_check();
create trigger action_plans_no_update before update on public.action_plans
  for each row execute function public.tg_forbid_update();
create trigger action_plans_no_delete before delete on public.action_plans
  for each row execute function public.tg_forbid_delete();
create trigger audit_action_plans after insert on public.action_plans
  for each row execute function public.tg_audit();

alter table public.action_plans enable row level security;

create policy action_plans_read on public.action_plans for select to authenticated
  using (public.can_view_customer(customer_id));
create policy action_plans_write on public.action_plans for insert to authenticated
  with check (
    edited_by = (select auth.uid())
    and public.current_staff_role() is not null
    and public.can_view_customer(customer_id)
  );

grant select, insert on public.action_plans to authenticated;
grant all on public.action_plans to service_role;
