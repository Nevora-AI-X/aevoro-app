-- Personal data is stored and processed in the United States, so sending it there is its own
-- consent. The new value is added on its own: it can't be used in the transaction that adds it.
alter type public.consent_type add value if not exists 'overseas_transfer';
