-- Orders paid online on aevoroscience.com. Only the "checkout" Edge Function reads or writes this, with the service role.
-- Names, addresses and card details are never kept here: they stay in Stripe. Amounts are in sen.
create table public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'closed')),
  items jsonb not null,                             -- [{"id": "v1", "name": "VYRA", "quantity": 1, "unit": 198000}]
  goods integer not null check (goods > 0),
  shipping integer not null check (shipping >= 0),
  code text,                                        -- the newsletter code used, if any
  stripe_session text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  notified_at timestamptz                           -- AEVORO's mailbox was told
);
-- One newsletter code can be in one open or paid order only.
create unique index shop_orders_code on public.shop_orders (code) where status in ('pending', 'paid');
create index shop_orders_created on public.shop_orders (created_at);
alter table public.shop_orders enable row level security;
revoke all on public.shop_orders from public, anon, authenticated;

-- Opens an order before the customer goes to Stripe. "problem" is busy, code_unknown, code_expired, code_used or code_open;
-- code_open comes with the earlier unpaid order that holds the code, so that it can be closed first.
create function public.shop_order_start(p_items jsonb, p_goods integer, p_shipping integer, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := nullif(upper(trim(p_code)), '');
  v_until timestamptz;
  v_open public.shop_orders;
  v_new public.shop_orders;
begin
  perform pg_advisory_xact_lock(hashtext('shop_order_start'));
  if (select count(*) from public.shop_orders where created_at > now() - interval '1 hour' and status <> 'paid') >= 100 then
    return jsonb_build_object('problem', 'busy');
  end if;
  if v_code is not null then
    select expires_at into v_until from public.newsletter_subscribers where code = v_code;
    if not found then return jsonb_build_object('problem', 'code_unknown'); end if;
    if v_until is null or v_until <= now() then return jsonb_build_object('problem', 'code_expired'); end if;
    -- An order that never reached Stripe can't be paid, so it doesn't hold the code.
    update public.shop_orders set status = 'closed'
      where code = v_code and status = 'pending' and stripe_session is null and created_at < now() - interval '2 minutes';
    select * into v_open from public.shop_orders where code = v_code and status in ('pending', 'paid');
    if v_open.status = 'paid' then return jsonb_build_object('problem', 'code_used'); end if;
    if v_open.status = 'pending' then
      return jsonb_build_object('problem', 'code_open', 'id', v_open.id, 'session', v_open.stripe_session);
    end if;
  end if;
  insert into public.shop_orders (items, goods, shipping, code) values (p_items, p_goods, p_shipping, v_code) returning * into v_new;
  return jsonb_build_object('id', v_new.id, 'number', v_new.number);
end;
$$;

create function public.shop_order_session(p_id uuid, p_session text) returns void
language sql security definer set search_path = '' as $$
  update public.shop_orders set stripe_session = p_session where id = p_id;
$$;

-- The payment page ended without a payment. A paid order never changes back.
create function public.shop_order_close(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.shop_orders set status = 'closed' where id = p_id and status = 'pending';
$$;

-- Stripe says this order is paid. Safe to call again: "notify" stays true until the mailbox has been told. Null: not our order.
create function public.shop_order_paid(p_id uuid, p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.shop_orders;
  v_earlier timestamptz;
begin
  -- Stripe's message can come before the payment page's id is saved: then it is saved here.
  update public.shop_orders set status = 'paid', paid_at = coalesce(paid_at, now()), stripe_session = p_session
    where id = p_id and coalesce(stripe_session, p_session) = p_session returning * into v;
  if not found then return null; end if;
  if v.code is not null and v.notified_at is null then
    select first_order_at into v_earlier from public.newsletter_subscribers where code = v.code;
    update public.newsletter_subscribers set first_order_at = coalesce(first_order_at, now()) where code = v.code;
  end if;
  return jsonb_build_object('number', v.number, 'items', v.items, 'goods', v.goods, 'shipping', v.shipping, 'code', v.code,
    'earlier', case when v_earlier < v.created_at then v_earlier end, 'notify', v.notified_at is null);
end;
$$;

create function public.shop_order_notified(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.shop_orders set notified_at = coalesce(notified_at, now()) where id = p_id;
$$;

revoke execute on function public.shop_order_start(jsonb, integer, integer, text), public.shop_order_session(uuid, text),
  public.shop_order_close(uuid), public.shop_order_paid(uuid, text), public.shop_order_notified(uuid) from public, anon, authenticated;
grant execute on function public.shop_order_start(jsonb, integer, integer, text), public.shop_order_session(uuid, text),
  public.shop_order_close(uuid), public.shop_order_paid(uuid, text), public.shop_order_notified(uuid) to service_role;
