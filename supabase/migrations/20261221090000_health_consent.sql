-- DERM IQ: health answers in a consultation are sensitive data and need their own consent.
-- Kept in its own migration because a new enum value can't be used in the transaction that adds it.
alter type public.consent_type add value if not exists 'health_information';
