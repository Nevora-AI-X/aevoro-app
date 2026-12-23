-- The website newsletter. Each email address gets one personal code: 6% off VYRA (never cartridges) on a first order,
-- within 12 hours of the email.
-- Only the "enquiry" Edge Function reads or writes this, with the service role.
create table public.newsletter_subscribers (
  email text primary key check (email = lower(email)),
  code text not null unique,
  expires_at timestamptz,                         -- 12 hours after the code was emailed; an address never gets a second period
  stop_token uuid not null unique default gen_random_uuid(),
  notice_version text not null,                   -- the wording they agreed to
  agreed_at timestamptz not null default now(),
  confirmed_at timestamptz,                       -- they used the code from the email, so the address is theirs
  stopped_at timestamptz,                         -- they asked for no more newsletters
  last_sent_at timestamptz,
  first_order_at timestamptz                      -- the code first came with an order list
);
alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from public, anon, authenticated;

-- The addresses a newsletter may be sent to.
create view public.newsletter_recipients with (security_invoker = true) as
  select email, stop_token, confirmed_at from public.newsletter_subscribers
  where confirmed_at is not null and stopped_at is null;
revoke all on public.newsletter_recipients from public, anon, authenticated;

-- Joins, or finds the code this address already has. "send" is false when the address was emailed in the last day.
-- After a stop, the address has to be confirmed again, so nobody else can switch someone's newsletters back on.
-- At most 6 emails an hour: the mailbox also sends enquiries (10 an hour) and password resets, and allows 20.
create function public.newsletter_join(p_email text, p_notice_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no 0/O, 1/I/L
  v_bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  v_code text := 'VYRA-';
  v_i int;
  v_row public.newsletter_subscribers;
begin
  perform pg_advisory_xact_lock(hashtext('newsletter_join'));
  select * into v_row from public.newsletter_subscribers where email = v_email;
  if v_row.last_sent_at > now() - interval '1 day' then
    update public.newsletter_subscribers
      set stopped_at = null, confirmed_at = null, agreed_at = now(), notice_version = p_notice_version
      where email = v_email and stopped_at is not null;
    return jsonb_build_object('send', false);
  end if;
  if (select count(*) from public.newsletter_subscribers where last_sent_at > now() - interval '1 hour') >= 6 then
    return jsonb_build_object('busy', true);
  end if;
  -- bytes 0-5 and 9-15 of a random uuid are fully random; 6 and 8 hold its version
  foreach v_i in array array[0, 1, 2, 3, 4, 5, 16, 17] loop
    v_code := v_code || substr(v_letters, 1 + get_byte(v_bytes, v_i) % 31, 1);
  end loop;
  insert into public.newsletter_subscribers as s (email, code, notice_version, last_sent_at, expires_at)
    values (v_email, v_code, p_notice_version, now(), now() + interval '12 hours')
  on conflict (email) do update
    set last_sent_at = now(), stopped_at = null, agreed_at = now(), notice_version = excluded.notice_version,
        expires_at = coalesce(s.expires_at, excluded.expires_at),
        confirmed_at = case when s.stopped_at is null then s.confirmed_at end
  returning * into v_row;
  return jsonb_build_object('send', true, 'code', v_row.code, 'stop_token', v_row.stop_token,
    'expires_at', v_row.expires_at, 'valid', v_row.expires_at > now());
end;
$$;

-- The email did not leave, so the person may try again now, and a code they never received has not started.
create function public.newsletter_not_sent(p_email text) returns void
language sql security definer set search_path = '' as $$
  update public.newsletter_subscribers set last_sent_at = null,
    expires_at = case when expires_at < now() then expires_at end
  where email = lower(trim(p_email));
$$;

-- Is this a real code, and is it still in time? Null: no such code. Having it proves the address is theirs, because it is only ever sent by email.
create function public.newsletter_check(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_row public.newsletter_subscribers;
begin
  update public.newsletter_subscribers set confirmed_at = coalesce(confirmed_at, now()) where code = upper(trim(p_code))
    returning * into v_row;
  if not found then return null; end if;
  return jsonb_build_object('expires_at', v_row.expires_at, 'valid', coalesce(v_row.expires_at > now(), false));
end;
$$;

-- An order list came with this code. Says whose it is and when it first came with an earlier list. Null: no such code.
create function public.newsletter_order(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_row public.newsletter_subscribers;
begin
  select * into v_row from public.newsletter_subscribers where code = upper(trim(p_code)) for update;
  if not found then return null; end if;
  update public.newsletter_subscribers
    set first_order_at = coalesce(first_order_at, now()), confirmed_at = coalesce(confirmed_at, now())
    where email = v_row.email;
  return jsonb_build_object('email', v_row.email, 'earlier', v_row.first_order_at,
    'expires_at', v_row.expires_at, 'valid', coalesce(v_row.expires_at > now(), false));
end;
$$;

create function public.newsletter_stop(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.newsletter_subscribers set stopped_at = coalesce(stopped_at, now()) where stop_token = p_token;
  return found;
end;
$$;

revoke execute on function public.newsletter_join(text, text), public.newsletter_not_sent(text), public.newsletter_check(text),
  public.newsletter_order(text), public.newsletter_stop(uuid) from public, anon, authenticated;
grant execute on function public.newsletter_join(text, text), public.newsletter_not_sent(text), public.newsletter_check(text),
  public.newsletter_order(text), public.newsletter_stop(uuid) to service_role;
