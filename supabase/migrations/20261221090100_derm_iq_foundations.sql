-- DERM IQ phase 1: foundations.
--
-- New records only. Existing assessments, metrics, regions, recommendations and sealed
-- reports are not changed by this migration.
--
--   face_areas            the twelve DERM IQ face regions of each new assessment (geometry only)
--   area_findings         what the AI saw in each area (phase 2 writes these)
--   consultations,
--   consultation_answers  the client's consultation answers; health answers need their own consent
--   knowledge_*           versioned, approved, referenced statements (no free AI text)
--   ingredients, ingredient_functions, products, product_ingredients
--   treatment_protocols   approved, versioned protocols
--   price_items           the clinic's price list
--   quotations,
--   quotation_items       therapist quotations, frozen once issued
--
-- Every customer table cascades from customers, so the existing deletion process removes it.

-- ---------------------------------------------------------------------------
-- Shared guards
-- ---------------------------------------------------------------------------

-- Approved content never changes: only its status may move on (approved -> retired).
-- Drafts may be edited freely until they are approved.
create function public.tg_approved_content_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'draft' then
    return new;
  end if;
  if (to_jsonb(new) - 'status') <> (to_jsonb(old) - 'status') then
    raise exception 'Approved records in % cannot be edited; add a new version instead', tg_table_name
      using errcode = 'P0001';
  end if;
  if not (old.status = 'approved' and new.status = 'retired') then
    raise exception 'Records in % can only move from approved to retired', tg_table_name
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Rows where only the active switch may change (and, for prices, the end date).
create function public.tg_only_active_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'active' - 'valid_to') <> (to_jsonb(old) - 'active' - 'valid_to') then
    raise exception 'Records in % cannot be edited; add a new one instead', tg_table_name
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Face areas (geometry only: where each area is in the photo, nothing about the skin)
-- ---------------------------------------------------------------------------

create table public.face_areas (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  area text not null check (area in (
    'forehead', 'glabella', 'right_temple', 'left_temple', 'right_under_eye', 'left_under_eye',
    'nose', 'right_cheek', 'left_cheek', 'perioral', 'chin', 'jawline'
  )),
  geometry text not null check (geometry ~ '^landmarks-v[0-9]+$'),
  outline jsonb not null check (jsonb_typeof(outline) = 'array' and jsonb_array_length(outline) between 1 and 2),
  created_at timestamptz not null default now(),
  unique (assessment_id, area)
);
create index face_areas_customer on public.face_areas (customer_id);

create trigger face_areas_no_update before update on public.face_areas
  for each row execute function public.tg_forbid_update();
create trigger face_areas_no_delete before delete on public.face_areas
  for each row execute function public.tg_forbid_delete();

-- Each new assessment's areas come from the photo checks stored with it, so the
-- existing record_assessment function needs no change. Older assessments have none.
create function public.tg_assessment_face_areas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_areas jsonb := new.capture_quality -> 'areas';
begin
  if v_areas is null or jsonb_typeof(v_areas -> 'shapes') <> 'object' then
    return null;
  end if;
  insert into public.face_areas (assessment_id, customer_id, area, geometry, outline)
  select new.id, new.customer_id, s.key, v_areas ->> 'geometry', s.value
  from jsonb_each(v_areas -> 'shapes') s
  where s.key in ('forehead', 'glabella', 'right_temple', 'left_temple', 'right_under_eye', 'left_under_eye',
    'nose', 'right_cheek', 'left_cheek', 'perioral', 'chin', 'jawline');
  return null;
end;
$$;

create trigger assessment_face_areas after insert on public.skin_assessments
  for each row execute function public.tg_assessment_face_areas();

-- ---------------------------------------------------------------------------
-- Area findings: what the AI saw, per area, on a fixed scale. Never free text.
-- ---------------------------------------------------------------------------

create table public.area_findings (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.skin_assessments (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  area text not null check (area in (
    'forehead', 'glabella', 'right_temple', 'left_temple', 'right_under_eye', 'left_under_eye',
    'nose', 'right_cheek', 'left_cheek', 'perioral', 'chin', 'jawline'
  )),
  concern text not null check (concern ~ '^[a-z][a-z_]{2,40}$'),
  -- 0 = not seen, 4 = most visible. Null when the photo could not show it.
  grade smallint check (grade between 0 and 4),
  features text[] not null default '{}' check (cardinality(features) <= 12),
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  is_demo boolean not null,
  engine text not null check (char_length(engine) between 2 and 60),
  engine_version text not null check (char_length(engine_version) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (assessment_id, area, concern),
  check (grade is not null or confidence = 'low')
);
create index area_findings_customer on public.area_findings (customer_id);

create trigger area_findings_no_update before update on public.area_findings
  for each row execute function public.tg_forbid_update();
create trigger area_findings_no_delete before delete on public.area_findings
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Consultations
-- ---------------------------------------------------------------------------

create table public.consultations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  assessment_id uuid references public.skin_assessments (id) on delete cascade,
  form_version text not null check (form_version ~ '^[a-z0-9._-]{2,40}$'),
  started_by uuid not null,
  created_at timestamptz not null default now()
);
create index consultations_customer on public.consultations (customer_id);

create trigger consultations_no_update before update on public.consultations
  for each row execute function public.tg_forbid_update();
create trigger consultations_no_delete before delete on public.consultations
  for each row execute function public.tg_forbid_delete();

create table public.consultation_answers (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references public.consultations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  question_key text not null check (question_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  answer jsonb not null check (octet_length(answer::text) <= 4000),
  is_health boolean not null,
  answered_by uuid not null,
  created_at timestamptz not null default now(),
  -- A changed answer is a new row; the latest one counts.
  seq bigint generated always as identity
);
create index consultation_answers_consultation on public.consultation_answers (consultation_id, question_key, seq);

-- Health answers are sensitive data: refused unless the customer has given health consent.
create function public.tg_consultation_answer_check()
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
  if new.is_health and not public.has_consent(new.customer_id, 'health_information') then
    raise exception 'Health answers need the customer''s consent to health information' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger consultation_answers_check before insert on public.consultation_answers
  for each row execute function public.tg_consultation_answer_check();
create trigger consultation_answers_no_update before update on public.consultation_answers
  for each row execute function public.tg_forbid_update();
create trigger consultation_answers_no_delete before delete on public.consultation_answers
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Knowledge: references, versioned modules, approved statements
-- ---------------------------------------------------------------------------

create table public.knowledge_references (
  id uuid primary key default gen_random_uuid(),
  ref_key text not null unique check (ref_key ~ '^[a-z0-9_-]{3,60}$'),
  source text not null check (source in ('dermnet', 'aad', 'pubmed', 'ncbi', 'guideline', 'textbook', 'other')),
  title text not null check (char_length(title) between 3 and 400),
  citation text not null check (char_length(citation) between 3 and 1000),
  url text check (url ~ '^https://'),
  evidence_level text not null check (evidence_level in (
    'guideline', 'systematic_review', 'rct', 'cohort', 'case_series', 'expert_opinion', 'reference_text'
  )),
  accessed_on date not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
create trigger knowledge_references_no_update before update on public.knowledge_references
  for each row execute function public.tg_forbid_update();
create trigger knowledge_references_no_delete before delete on public.knowledge_references
  for each row execute function public.tg_forbid_delete();

create table public.knowledge_modules (
  id uuid primary key default gen_random_uuid(),
  module_key text not null check (module_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  version integer not null check (version >= 1),
  title text not null check (char_length(title) between 3 and 200),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  approved_by text check (char_length(approved_by) between 3 and 120),
  approved_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (module_key, version),
  check (status = 'draft' or (approved_by is not null and approved_at is not null))
);
create trigger knowledge_modules_guard before update on public.knowledge_modules
  for each row execute function public.tg_approved_content_guard();
create trigger knowledge_modules_no_delete before delete on public.knowledge_modules
  for each row execute function public.tg_forbid_delete();

create table public.knowledge_statements (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.knowledge_modules (id),
  statement_key text not null check (statement_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  audience text not null check (audience in ('client', 'staff')),
  kind text not null check (kind in (
    'definition', 'mechanism', 'visible_features', 'factors', 'differentials', 'questions',
    'treatment_considerations', 'safety', 'referral', 'over_time', 'home_care',
    'daily_impact', 'routine_step', 'lifestyle', 'coach_answer', 'progress'
  )),
  body text not null check (char_length(body) between 10 and 2000),
  evidence_level text not null check (evidence_level in (
    'guideline', 'systematic_review', 'rct', 'cohort', 'case_series', 'expert_opinion', 'reference_text'
  )),
  created_at timestamptz not null default now(),
  unique (module_id, statement_key),
  -- Client wording never names a condition; condition names are for staff only.
  check (audience = 'staff' or body !~* '(melasma|rosacea|eczema|dermatitis|psoriasis|melanoma|carcinoma|cancer|lupus|acne vulgaris)'),
  -- Differentials and referral prompts are staff-only.
  check (audience = 'staff' or kind not in ('differentials', 'referral'))
);

create table public.knowledge_statement_references (
  statement_id uuid not null references public.knowledge_statements (id) on delete cascade,
  reference_id uuid not null references public.knowledge_references (id),
  primary key (statement_id, reference_id)
);

-- Statements and their references can change only while their module is a draft.
create function public.tg_statement_module_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_module uuid;
begin
  if tg_table_name = 'knowledge_statements' then
    v_module := case when tg_op = 'DELETE' then old.module_id else new.module_id end;
    if tg_op = 'UPDATE' and old.module_id <> new.module_id then
      raise exception 'A statement cannot move to another module' using errcode = 'P0001';
    end if;
  else
    select s.module_id into v_module from public.knowledge_statements s
    where s.id = case when tg_op = 'DELETE' then old.statement_id else new.statement_id end;
  end if;
  if exists (select 1 from public.knowledge_modules m where m.id = v_module and m.status <> 'draft') then
    raise exception 'This module is approved; add a new version to change it' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger knowledge_statements_draft before insert or update or delete on public.knowledge_statements
  for each row execute function public.tg_statement_module_draft();
create trigger knowledge_statement_references_draft before insert or update or delete on public.knowledge_statement_references
  for each row execute function public.tg_statement_module_draft();

-- A module can be approved only when it has statements and every statement has a reference.
create function public.tg_module_approval_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'approved' and old.status = 'draft' then
    if not exists (select 1 from public.knowledge_statements s where s.module_id = new.id) then
      raise exception 'A module needs at least one statement before it is approved' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.knowledge_statements s
      where s.module_id = new.id
        and not exists (select 1 from public.knowledge_statement_references r where r.statement_id = s.id)
    ) then
      raise exception 'Every statement needs a reference before the module is approved' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger knowledge_modules_approval before update on public.knowledge_modules
  for each row execute function public.tg_module_approval_check();

-- ---------------------------------------------------------------------------
-- Ingredients and products. Product claims come only from referenced ingredient functions.
-- ---------------------------------------------------------------------------

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  inci_name text not null unique check (char_length(inci_name) between 2 and 200),
  common_name text check (char_length(common_name) <= 200),
  created_by uuid,
  created_at timestamptz not null default now()
);
create trigger ingredients_no_update before update on public.ingredients
  for each row execute function public.tg_forbid_update();
create trigger ingredients_no_delete before delete on public.ingredients
  for each row execute function public.tg_forbid_delete();

create table public.ingredient_functions (
  id uuid primary key default gen_random_uuid(),
  ingredient_id uuid not null references public.ingredients (id),
  function_key text not null check (function_key ~ '^[a-z][a-z_]{2,40}$'),
  evidence_level text not null check (evidence_level in (
    'guideline', 'systematic_review', 'rct', 'cohort', 'case_series', 'expert_opinion', 'reference_text'
  )),
  reference_id uuid not null references public.knowledge_references (id),
  approved_by text not null check (char_length(approved_by) between 3 and 120),
  approved_at timestamptz not null,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (ingredient_id, function_key, reference_id)
);
create trigger ingredient_functions_guard before update on public.ingredient_functions
  for each row execute function public.tg_only_active_changes();
create trigger ingredient_functions_no_delete before delete on public.ingredient_functions
  for each row execute function public.tg_forbid_delete();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 200),
  brand text check (char_length(brand) <= 120),
  category text not null check (category in ('cleanser', 'toner', 'serum', 'moisturiser', 'sunscreen', 'mask', 'exfoliant', 'eye_care', 'other')),
  size_label text check (char_length(size_label) <= 40),
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger products_no_delete before delete on public.products
  for each row execute function public.tg_forbid_delete();

create table public.product_ingredients (
  product_id uuid not null references public.products (id),
  ingredient_id uuid not null references public.ingredients (id),
  position smallint not null check (position between 1 and 200),
  concentration_pct numeric(6, 3) check (concentration_pct > 0 and concentration_pct <= 100),
  primary key (product_id, ingredient_id),
  unique (product_id, position)
);

-- Ingredient lists can change only while the product is a draft.
create function public.tg_product_ingredients_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.products p
    where p.id = case when tg_op = 'DELETE' then old.product_id else new.product_id end
      and p.status <> 'draft'
  ) then
    raise exception 'The product is live; its ingredient list cannot change' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger product_ingredients_draft before insert or update or delete on public.product_ingredients
  for each row execute function public.tg_product_ingredients_draft();

-- ---------------------------------------------------------------------------
-- Treatment protocols (approved and versioned; a selfie never selects one)
-- ---------------------------------------------------------------------------

create table public.treatment_protocols (
  id uuid primary key default gen_random_uuid(),
  protocol_key text not null check (protocol_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  version integer not null check (version >= 1),
  title text not null check (char_length(title) between 3 and 200),
  objectives text[] not null default '{}',
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),
  contraindications text check (char_length(contraindications) <= 3000),
  needs_consultation boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  approved_by text check (char_length(approved_by) between 3 and 120),
  approved_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (protocol_key, version),
  check (status = 'draft' or (approved_by is not null and approved_at is not null))
);
create trigger treatment_protocols_guard before update on public.treatment_protocols
  for each row execute function public.tg_approved_content_guard();
create trigger treatment_protocols_no_delete before delete on public.treatment_protocols
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Price list. A price never changes: end the old one and add a new one.
-- ---------------------------------------------------------------------------

create table public.price_items (
  id uuid primary key default gen_random_uuid(),
  item_key text not null check (item_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  kind text not null check (kind in ('treatment', 'product', 'consultation', 'package')),
  product_id uuid references public.products (id),
  protocol_id uuid references public.treatment_protocols (id),
  name text not null check (char_length(name) between 2 and 200),
  currency char(3) not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  valid_from date not null default current_date,
  valid_to date,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from),
  check (kind <> 'product' or product_id is not null),
  check (kind <> 'treatment' or protocol_id is not null)
);
create trigger price_items_guard before update on public.price_items
  for each row execute function public.tg_only_active_changes();
create trigger price_items_no_delete before delete on public.price_items
  for each row execute function public.tg_forbid_delete();

-- ---------------------------------------------------------------------------
-- Quotations. A therapist prepares one; it is frozen once issued.
-- ---------------------------------------------------------------------------

create sequence public.quote_number_seq;

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null,
  version integer not null default 1 check (version >= 1),
  supersedes uuid references public.quotations (id),
  customer_id uuid not null references public.customers (id) on delete cascade,
  assessment_id uuid references public.skin_assessments (id) on delete cascade,
  consultation_id uuid references public.consultations (id) on delete cascade,
  prepared_by uuid not null references public.clinic_users (id),
  status text not null default 'draft' check (status in ('draft', 'issued', 'accepted', 'declined', 'expired', 'withdrawn')),
  currency char(3) not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  discount numeric(10, 2) not null default 0 check (discount >= 0),
  subtotal numeric(10, 2),
  total numeric(10, 2),
  valid_until date,
  notes text check (char_length(notes) <= 2000),
  issued_at timestamptz,
  created_at timestamptz not null default now(),
  unique (quote_number, version)
);
create index quotations_customer on public.quotations (customer_id);

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  line_no smallint not null check (line_no between 1 and 100),
  price_item_id uuid references public.price_items (id),
  description text not null check (char_length(description) between 2 and 300),
  quantity numeric(8, 2) not null check (quantity > 0),
  unit_price numeric(10, 2),
  -- The therapist confirms this item suits this client, after the consultation.
  suitability_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (quotation_id, line_no)
);

-- New quotations get a number; a new version keeps its quotation's number.
create function public.tg_quotation_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev public.quotations;
begin
  if new.supersedes is not null then
    select * into prev from public.quotations where id = new.supersedes;
    if prev.id is null or prev.customer_id <> new.customer_id then
      raise exception 'A new version must replace a quotation of the same customer' using errcode = 'P0001';
    end if;
    new.quote_number := prev.quote_number;
    new.version := (select max(q.version) + 1 from public.quotations q where q.quote_number = prev.quote_number);
  else
    new.quote_number := 'AEVORO-Q-' || lpad(nextval('public.quote_number_seq')::text, 6, '0');
    new.version := 1;
  end if;
  new.status := 'draft';
  new.subtotal := null;
  new.total := null;
  new.issued_at := null;
  return new;
end;
$$;
create trigger quotations_number before insert on public.quotations
  for each row execute function public.tg_quotation_number();

-- A draft may be edited. Issuing checks every line has a current price and confirmed
-- suitability, and works out the totals. After that only the status may move on.
create function public.tg_quotation_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subtotal numeric(10, 2);
begin
  if old.status = 'draft' and new.status = 'draft' then
    if new.quote_number <> old.quote_number or new.version <> old.version
       or new.customer_id <> old.customer_id or new.prepared_by <> old.prepared_by
       or new.supersedes is distinct from old.supersedes then
      raise exception 'A quotation''s number, customer and author cannot change' using errcode = 'P0001';
    end if;
    new.subtotal := null;
    new.total := null;
    return new;
  end if;

  if old.status = 'draft' and new.status = 'issued' then
    if not exists (select 1 from public.quotation_items i where i.quotation_id = new.id) then
      raise exception 'A quotation needs at least one item before it is issued' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.quotation_items i
      left join public.price_items p on p.id = i.price_item_id
      where i.quotation_id = new.id
        and (p.id is null or not p.active or p.currency <> new.currency
             or p.valid_from > current_date or (p.valid_to is not null and p.valid_to < current_date)
             or i.unit_price is distinct from p.unit_price)
    ) then
      raise exception 'Every item needs a current price from the price list before the quotation is issued'
        using errcode = 'P0001';
    end if;
    if exists (select 1 from public.quotation_items i where i.quotation_id = new.id and not i.suitability_confirmed) then
      raise exception 'The therapist must confirm every item suits this client before the quotation is issued'
        using errcode = 'P0001';
    end if;
    select sum(round(i.quantity * i.unit_price, 2)) into v_subtotal
    from public.quotation_items i where i.quotation_id = new.id;
    if new.discount > v_subtotal then
      raise exception 'The discount is larger than the quotation' using errcode = 'P0001';
    end if;
    if new.valid_until is null or new.valid_until < current_date then
      raise exception 'Set the date the quotation is valid until' using errcode = 'P0001';
    end if;
    new.subtotal := v_subtotal;
    new.total := v_subtotal - new.discount;
    new.issued_at := now();
    -- An issued new version replaces the one before it.
    if new.supersedes is not null then
      update public.quotations set status = 'withdrawn'
      where id = new.supersedes and status in ('draft', 'issued');
    end if;
    return new;
  end if;

  if old.status = 'draft' and new.status = 'withdrawn' then
    return new;
  end if;

  if (to_jsonb(new) - 'status') <> (to_jsonb(old) - 'status') then
    raise exception 'An issued quotation cannot be edited; make a new version instead' using errcode = 'P0001';
  end if;
  if not (old.status = 'issued' and new.status in ('accepted', 'declined', 'expired', 'withdrawn')) then
    raise exception 'A % quotation cannot become %', old.status, new.status using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger quotations_guard before update on public.quotations
  for each row execute function public.tg_quotation_guard();
create trigger quotations_no_delete before delete on public.quotations
  for each row execute function public.tg_forbid_delete();

-- Lines can change only while their quotation is a draft.
create function public.tg_quotation_items_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('aevoro.deletion_process', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and new.quotation_id <> old.quotation_id then
    raise exception 'An item cannot move to another quotation' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.quotations q
    where q.id = case when tg_op = 'DELETE' then old.quotation_id else new.quotation_id end
      and q.status <> 'draft'
  ) then
    raise exception 'This quotation has been issued; its items cannot change' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger quotation_items_draft before insert or update or delete on public.quotation_items
  for each row execute function public.tg_quotation_items_draft();

-- ---------------------------------------------------------------------------
-- Customers can give and withdraw consent to health information themselves.
-- (Same as before, with 'health_information' added to the list.)
-- ---------------------------------------------------------------------------

create or replace function public.set_consent(p_type public.consent_type, p_granted boolean, p_notice_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.customers where id = v_uid) then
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
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------

create trigger audit_consultations after insert on public.consultations
  for each row execute function public.tg_audit();
create trigger audit_consultation_answers after insert on public.consultation_answers
  for each row execute function public.tg_audit();
create trigger audit_knowledge_modules after insert or update on public.knowledge_modules
  for each row execute function public.tg_audit();
create trigger audit_knowledge_references after insert on public.knowledge_references
  for each row execute function public.tg_audit();
create trigger audit_ingredient_functions after insert or update on public.ingredient_functions
  for each row execute function public.tg_audit();
create trigger audit_products after insert or update on public.products
  for each row execute function public.tg_audit();
create trigger audit_treatment_protocols after insert or update on public.treatment_protocols
  for each row execute function public.tg_audit();
create trigger audit_price_items after insert or update on public.price_items
  for each row execute function public.tg_audit();
create trigger audit_quotations after insert or update on public.quotations
  for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.face_areas enable row level security;
alter table public.area_findings enable row level security;
alter table public.consultations enable row level security;
alter table public.consultation_answers enable row level security;
alter table public.knowledge_references enable row level security;
alter table public.knowledge_modules enable row level security;
alter table public.knowledge_statements enable row level security;
alter table public.knowledge_statement_references enable row level security;
alter table public.ingredients enable row level security;
alter table public.ingredient_functions enable row level security;
alter table public.products enable row level security;
alter table public.product_ingredients enable row level security;
alter table public.treatment_protocols enable row level security;
alter table public.price_items enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;

-- Customer records: the customer, a super admin, or a linked clinic professional.
create policy face_areas_read on public.face_areas for select to authenticated
  using (public.can_view_customer(customer_id));
create policy area_findings_read on public.area_findings for select to authenticated
  using (public.can_view_customer(customer_id));

create policy consultations_read on public.consultations for select to authenticated
  using (public.can_view_customer(customer_id));
create policy consultations_write on public.consultations for insert to authenticated
  with check (
    started_by = (select auth.uid())
    and ((select auth.uid()) = customer_id
         or (public.current_staff_role() is not null and public.can_view_customer(customer_id)))
  );
create policy consultation_answers_read on public.consultation_answers for select to authenticated
  using (public.can_view_customer(customer_id));
create policy consultation_answers_write on public.consultation_answers for insert to authenticated
  with check (
    answered_by = (select auth.uid())
    and ((select auth.uid()) = customer_id
         or (public.current_staff_role() is not null and public.can_view_customer(customer_id)))
  );

-- Knowledge: staff see everything; customers see only approved client wording.
create policy knowledge_references_read on public.knowledge_references for select to authenticated using (true);
create policy knowledge_modules_read on public.knowledge_modules for select to authenticated
  using (status = 'approved' or public.current_staff_role() is not null);
create policy knowledge_statements_read on public.knowledge_statements for select to authenticated
  using (
    public.current_staff_role() is not null
    or (audience = 'client' and exists (
      select 1 from public.knowledge_modules m where m.id = module_id and m.status = 'approved'))
  );
create policy knowledge_statement_references_read on public.knowledge_statement_references for select to authenticated
  using (exists (select 1 from public.knowledge_statements s where s.id = statement_id));

-- Catalogue: everyone signed in sees live items; staff see drafts too.
create policy ingredients_read on public.ingredients for select to authenticated using (true);
create policy ingredient_functions_read on public.ingredient_functions for select to authenticated
  using (active or public.current_staff_role() is not null);
create policy products_read on public.products for select to authenticated
  using (status = 'active' or public.current_staff_role() is not null);
create policy product_ingredients_read on public.product_ingredients for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy treatment_protocols_read on public.treatment_protocols for select to authenticated
  using (public.current_staff_role() is not null);
create policy price_items_read on public.price_items for select to authenticated
  using (public.current_staff_role() is not null);

-- Only a super admin maintains knowledge, the catalogue, protocols and prices.
create policy knowledge_references_admin on public.knowledge_references for insert to authenticated
  with check (public.is_super_admin());
create policy knowledge_modules_admin_insert on public.knowledge_modules for insert to authenticated
  with check (public.is_super_admin());
create policy knowledge_modules_admin_update on public.knowledge_modules for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy knowledge_statements_admin on public.knowledge_statements for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy knowledge_statement_references_admin on public.knowledge_statement_references for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy ingredients_admin on public.ingredients for insert to authenticated
  with check (public.is_super_admin());
create policy ingredient_functions_admin_insert on public.ingredient_functions for insert to authenticated
  with check (public.is_super_admin());
create policy ingredient_functions_admin_update on public.ingredient_functions for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy products_admin_insert on public.products for insert to authenticated
  with check (public.is_super_admin());
create policy products_admin_update on public.products for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy product_ingredients_admin on public.product_ingredients for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy treatment_protocols_admin_insert on public.treatment_protocols for insert to authenticated
  with check (public.is_super_admin());
create policy treatment_protocols_admin_update on public.treatment_protocols for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy price_items_admin_insert on public.price_items for insert to authenticated
  with check (public.is_super_admin());
create policy price_items_admin_update on public.price_items for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Quotations: staff who can see the customer prepare them; the customer sees issued ones.
create policy quotations_read on public.quotations for select to authenticated
  using (
    (public.current_staff_role() is not null and public.can_view_customer(customer_id))
    or (customer_id = (select auth.uid()) and status <> 'draft')
  );
create policy quotations_insert on public.quotations for insert to authenticated
  with check (
    prepared_by = (select auth.uid())
    and public.current_staff_role() is not null
    and public.can_view_customer(customer_id)
  );
create policy quotations_update on public.quotations for update to authenticated
  using (public.current_staff_role() is not null and public.can_view_customer(customer_id))
  with check (public.current_staff_role() is not null and public.can_view_customer(customer_id));
create policy quotation_items_read on public.quotation_items for select to authenticated
  using (exists (select 1 from public.quotations q where q.id = quotation_id));
create policy quotation_items_write on public.quotation_items for all to authenticated
  using (exists (
    select 1 from public.quotations q where q.id = quotation_id
      and public.current_staff_role() is not null and public.can_view_customer(q.customer_id)))
  with check (exists (
    select 1 from public.quotations q where q.id = quotation_id
      and public.current_staff_role() is not null and public.can_view_customer(q.customer_id)));

-- ---------------------------------------------------------------------------
-- Grants (new objects start closed)
-- ---------------------------------------------------------------------------

grant select on
  public.face_areas, public.area_findings, public.consultations, public.consultation_answers,
  public.knowledge_references, public.knowledge_modules, public.knowledge_statements,
  public.knowledge_statement_references, public.ingredients, public.ingredient_functions,
  public.products, public.product_ingredients, public.treatment_protocols, public.price_items,
  public.quotations, public.quotation_items
to authenticated;
grant insert on public.consultations, public.consultation_answers, public.knowledge_references,
  public.ingredients, public.quotations to authenticated;
grant insert, update on public.knowledge_modules, public.ingredient_functions, public.products,
  public.treatment_protocols, public.price_items to authenticated;
grant update (status, discount, valid_until, notes, currency, assessment_id, consultation_id)
  on public.quotations to authenticated;
grant insert, update, delete on public.knowledge_statements, public.knowledge_statement_references,
  public.product_ingredients, public.quotation_items to authenticated;

grant all on
  public.face_areas, public.area_findings, public.consultations, public.consultation_answers,
  public.knowledge_references, public.knowledge_modules, public.knowledge_statements,
  public.knowledge_statement_references, public.ingredients, public.ingredient_functions,
  public.products, public.product_ingredients, public.treatment_protocols, public.price_items,
  public.quotations, public.quotation_items
to service_role;
grant usage, select on sequence public.quote_number_seq to service_role;
grant usage on sequence public.quote_number_seq to authenticated;
grant usage, select on sequence public.consultation_answers_seq_seq to service_role;
