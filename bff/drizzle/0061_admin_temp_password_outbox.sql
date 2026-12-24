DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.outbox TO admin_app;
    GRANT SELECT (email_enc) ON public.agent_profiles TO admin_app;
  END IF;
END $$;
