-- The website's enquiry form emails AEVORO's mailbox, which also sends password resets and has an hourly limit.
-- This counts enquiries so they can use at most 10 emails an hour. It holds times only, never who wrote or what.
create table public.enquiry_sends (sent_at timestamptz not null default now());
alter table public.enquiry_sends enable row level security;
revoke all on public.enquiry_sends from public, anon, authenticated;

create function public.claim_enquiry_slot() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('enquiry_sends'));
  delete from public.enquiry_sends where sent_at < now() - interval '1 hour';
  if (select count(*) from public.enquiry_sends) >= 10 then
    return false;
  end if;
  insert into public.enquiry_sends default values;
  return true;
end;
$$;
revoke execute on function public.claim_enquiry_slot() from public, anon, authenticated;
grant execute on function public.claim_enquiry_slot() to service_role;
