-- Supabase can keep a sign-in log in the database (auth.audit_log_entries). It holds the email address, and
-- deleting the sign-in account doesn't clear it, so the last step of a deletion does.
create function public.remove_sign_in_log(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users where id = p_customer) then
    raise exception 'This sign-in account still exists' using errcode = 'P0001';
  end if;
  delete from auth.audit_log_entries
  where payload ->> 'actor_id' = p_customer::text or payload -> 'traits' ->> 'user_id' = p_customer::text;
end;
$$;
revoke execute on function public.remove_sign_in_log(uuid) from public, anon, authenticated;
grant execute on function public.remove_sign_in_log(uuid) to service_role;
