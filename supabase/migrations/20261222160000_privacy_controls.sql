-- Privacy controls found missing in the December 2026 PDPA audit:
--   1. A clinic loses access as soon as a customer asks for their account to be deleted.
--   2. A clinic sees only its own treatment notes, plans and quotations, not another clinic's.
--   3. Withdrawing health consent deletes the stored health answers at once.
--   4. The database, not the caller, decides which questions are health questions.
--   5. An administrator can see deletion requests and finish them (files and sign-in included).
--   6. Internal trigger functions can't be called from outside.

-- 1. Clinic access needs an active customer. Customers and super admins are unchanged.
create or replace function public.can_view_customer(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) = target
    or public.is_super_admin()
    or (
      public.current_staff_role() = 'clinic_professional'
      and exists (
        select 1
        from public.clinic_users s
        join public.customers c on c.clinic_id = s.clinic_id
        where s.id = (select auth.uid())
          and c.id = target
          and c.status = 'active'
      )
      and public.has_consent(target, 'clinic_sharing')
    )
$$;

-- 2. What a clinic wrote stays with that clinic. The customer and a super admin see everything.
create function public.can_view_clinic_record(p_customer uuid, p_clinic uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_view_customer(p_customer)
    and (
      (select auth.uid()) = p_customer
      or public.is_super_admin()
      or p_clinic = (select s.clinic_id from public.clinic_users s where s.id = (select auth.uid()))
    )
$$;

-- The same for records that name their author instead of a clinic. AEVORO's own notes stay visible.
create function public.can_view_staff_record(p_customer uuid, p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_view_customer(p_customer)
    and (
      (select auth.uid()) = p_customer
      or public.is_super_admin()
      or exists (
        select 1
        from public.clinic_users author, public.clinic_users me
        where author.id = p_author
          and me.id = (select auth.uid())
          and (author.role = 'super_admin' or author.clinic_id = me.clinic_id)
      )
    )
$$;

alter policy treatment_sessions_read on public.treatment_sessions
  using (public.can_view_clinic_record(customer_id, clinic_id));
alter policy treatment_photos_read on public.treatment_photos
  using (public.can_view_staff_record(customer_id, taken_by));
alter policy notes_read on public.consultation_notes
  using (public.can_view_staff_record(customer_id, author_id));
alter policy action_plans_read on public.action_plans
  using (public.can_view_staff_record(customer_id, edited_by));
alter policy quotations_read on public.quotations
  using (
    (public.current_staff_role() is not null and public.can_view_staff_record(customer_id, prepared_by))
    or (customer_id = (select auth.uid()) and status <> 'draft')
  );
alter policy quotations_update on public.quotations
  using (public.current_staff_role() is not null and public.can_view_staff_record(customer_id, prepared_by))
  with check (public.current_staff_role() is not null and public.can_view_staff_record(customer_id, prepared_by));

-- 3. Withdrawing health consent deletes the health answers. Other answers stay.
create or replace function public.set_consent(p_type public.consent_type, p_granted boolean, p_notice_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer;
begin
  -- The lock stops an answer being saved while its consent is being withdrawn.
  perform 1 from public.customers where id = v_uid for update;
  if v_uid is null or not found then
    raise exception 'Please sign in to a registered account' using errcode = '42501';
  end if;
  if p_type::text not in ('image_processing', 'clinic_sharing', 'marketing', 'health_information') then
    raise exception 'This consent cannot be changed here' using errcode = 'P0001';
  end if;
  if public.has_consent(v_uid, p_type) = p_granted then
    return;
  end if;
  insert into public.customer_consents (customer_id, consent_type, granted, notice_version, created_by)
  values (v_uid, p_type, p_granted, p_notice_version, v_uid);

  if p_type::text = 'health_information' and not p_granted then
    perform set_config('aevoro.deletion_process', 'on', true);
    delete from public.consultation_answers where customer_id = v_uid and is_health;
    get diagnostics v_deleted = row_count;
    perform set_config('aevoro.deletion_process', 'off', true);
    insert into public.audit_logs (actor_id, actor_kind, action, target_table, target_id, customer_code, detail)
    values (v_uid, 'customer', 'health_answers_deleted', 'consultation_answers', v_uid,
            (select c.customer_code from public.customers c where c.id = v_uid),
            jsonb_build_object('answers', v_deleted));
  end if;
end;
$$;

-- Anything left from before is hidden from clinics while consent is off.
alter policy consultation_answers_read on public.consultation_answers
  using (
    public.can_view_customer(customer_id)
    and (not is_health or customer_id = (select auth.uid()) or public.has_consent(customer_id, 'health_information'))
  );

-- 4. Every health question's key starts with "health_" (a unit test keeps the question bank to that).
create or replace function public.tg_consultation_answer_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.consultations c where c.id = new.consultation_id and c.customer_id = new.customer_id
  ) then
    raise exception 'The answer must belong to the same customer as its consultation' using errcode = 'P0001';
  end if;
  new.is_health := new.is_health or new.question_key like 'health\_%';
  if new.is_health then
    perform 1 from public.customers where id = new.customer_id for share;
    if not public.has_consent(new.customer_id, 'health_information') then
      raise exception 'Health answers need the customer''s consent to health information' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- 5. Requests to carry out, oldest first. An account whose records are gone but whose sign-in
-- remains is still listed, so a deletion that stopped half-way is never forgotten.
create function public.admin_deletion_requests()
returns table (
  id uuid, scope public.deletion_scope, customer_code text, full_name text, email text,
  reason text, requested_at timestamptz, due_at timestamptz, sign_in_left boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select r.id, r.scope, r.customer_code, p.full_name, u.email::text, r.reason, r.requested_at,
    r.requested_at + make_interval(days => coalesce(
      (select s.value from public.retention_settings s where s.key = 'deletion_completion_days'), 21)),
    r.status = 'executed'
  from public.deletion_requests r
  left join auth.users u on u.id = r.requested_by
  left join public.current_profiles p on p.customer_id = r.customer_id
  where r.status in ('requested', 'verified')
     or (r.status = 'executed' and r.scope = 'account' and u.id is not null
         and not exists (select 1 from public.customers c where c.id = u.id)
         and not exists (select 1 from public.clinic_users s where s.id = u.id))
  order by r.requested_at;
end;
$$;

-- 6. Privileges. Triggers run without the caller needing any right to the function.
revoke all on function
  public.can_view_clinic_record(uuid, uuid),
  public.can_view_staff_record(uuid, uuid),
  public.admin_deletion_requests(),
  public.tg_action_plan_check(),
  public.tg_assessment_face_areas(),
  public.tg_consultation_answer_check(),
  public.tg_quotation_guard(),
  public.tg_quotation_number()
from public, anon, authenticated;
grant execute on function
  public.can_view_clinic_record(uuid, uuid),
  public.can_view_staff_record(uuid, uuid),
  public.admin_deletion_requests()
to authenticated;
