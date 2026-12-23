-- A new enum value can't be used in the transaction that adds it, so it has its own migration.
alter type public.consent_type add value if not exists 'lifestyle_questionnaire';
