-- The app's daily job now runs in a Supabase Edge Function, started by the database's own clock.
-- Nothing is typed in for the key: the database makes one here, keeps it in its vault and checks it itself.
-- The job stays off until the project's address is stored once:
--   select vault.create_secret('https://<project>.supabase.co', 'project_url');

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'daily_job_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'daily_job_key');
  end if;
end;
$$;

-- Called by the function itself, to know that the call came from this database.
create function public.is_daily_job_key(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'daily_job_key' and decrypted_secret = p_key
  );
$$;
revoke all on function public.is_daily_job_key(text) from public, anon, authenticated;
grant execute on function public.is_daily_job_key(text) to service_role;

create function public.start_daily_job()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
begin
  if v_url is null then
    raise notice 'Daily job skipped: project_url is not in the vault yet';
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/daily',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-region', 'us-east-1',
      'x-job-key', (select decrypted_secret from vault.decrypted_secrets where name = 'daily_job_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.start_daily_job() from public, anon, authenticated, service_role;

-- 02:00 UTC is 10:00 in Malaysia.
select cron.schedule('aevoro-daily-job', '0 2 * * *', 'select public.start_daily_job()');
