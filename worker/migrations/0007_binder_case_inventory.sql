-- Private to the directory query. Only currently eligible card IDs are public.
ALTER TABLE binder_profiles ADD COLUMN case_holdings_json TEXT;
