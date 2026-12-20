-- Local development seed: one demo clinic. No customer data is seeded.
insert into public.clinics (id, name, country)
values ('00000000-0000-4000-8000-000000000001', 'AEVORO Demo Clinic', 'MY')
on conflict (id) do nothing;
