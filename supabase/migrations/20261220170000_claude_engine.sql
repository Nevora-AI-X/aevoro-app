-- Claude (Anthropic) as AEVORA's skin analysis engine, with a monthly limit per client and a
-- monthly spending cap for the whole app.
--
-- * skin_assessments.provider may now be 'claude'. Its results are AI observations: a level
--   per sign (few, some or more visible signs) stored in skin_metrics.category. No scores.
-- * ai_usage records every paid call (tokens and cost) whatever its outcome, so the cap counts
--   what was really spent. Only the server can read or write it. When a customer is deleted,
--   their usage rows lose the link to them and keep only the cost.
-- * ai_allowance() says, before a paid call, whether it may go ahead.

alter table public.skin_assessments drop constraint skin_assessments_provider_check;
alter table public.skin_assessments add constraint skin_assessments_provider_check
  check (provider in ('demo', 'perfect_corp', 'haut_ai', 'claude'));

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete set null,
  assessment_id uuid references public.skin_assessments (id) on delete set null,
  -- 'self': the client's own scan, which counts towards their monthly limit. 'clinic': a clinic photo.
  source text not null check (source in ('self', 'clinic')),
  model text not null check (char_length(model) between 1 and 80),
  -- 'ok': observations returned. 'unusable': the AI found no single real face. 'refused': the model
  -- declined. 'failed': its answer couldn't be read.
  outcome text not null check (outcome in ('ok', 'unusable', 'refused', 'failed')),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  created_at timestamptz not null default now()
);

create index ai_usage_month on public.ai_usage (created_at);
create index ai_usage_customer on public.ai_usage (customer_id, created_at) where customer_id is not null;

alter table public.ai_usage enable row level security;
-- No policies: only the server, with the secret key, reads and writes usage.
revoke all on public.ai_usage from anon, authenticated;
grant all on public.ai_usage to service_role;

insert into public.retention_settings (key, value, description) values
  ('monthly_ai_scan_limit', 5, 'Most AI skin analyses a client can run for themselves in a calendar month (Malaysia time)'),
  ('monthly_ai_budget_cents', 500, 'Most the app may spend on AI skin analysis in a calendar month, in US cents. New analyses pause once it is reached')
on conflict (key) do nothing;

-- Null when a paid call may go ahead. Otherwise 'budget' (the app's monthly cap is reached) or
-- 'monthly_limit' (this client has used their analyses for the month). Clinic photos count
-- towards the cap only. A client's limit counts analyses that worked; attempts that failed on
-- the photo count too once they reach three times the limit, so retries can't run up costs.
create function public.ai_allowance(p_customer uuid, p_self boolean)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month_start timestamptz :=
    date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
  v_budget integer;
  v_limit integer;
  v_spent numeric;
  v_ok integer;
  v_all integer;
begin
  select coalesce((select r.value from public.retention_settings r where r.key = 'monthly_ai_budget_cents'), 500)
    into v_budget;
  select coalesce(sum(u.cost_usd), 0) into v_spent from public.ai_usage u where u.created_at >= v_month_start;
  if v_spent * 100 >= v_budget then
    return 'budget';
  end if;

  if p_self then
    select coalesce((select r.value from public.retention_settings r where r.key = 'monthly_ai_scan_limit'), 5)
      into v_limit;
    select count(*) filter (where u.outcome = 'ok'), count(*)
      into v_ok, v_all
      from public.ai_usage u
      where u.customer_id = p_customer and u.source = 'self' and u.created_at >= v_month_start;
    if v_ok >= v_limit or v_all >= v_limit * 3 then
      return 'monthly_limit';
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.ai_allowance(uuid, boolean) from public, anon, authenticated;
grant execute on function public.ai_allowance(uuid, boolean) to service_role;
