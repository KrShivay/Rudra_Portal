DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    REVOKE SELECT, INSERT, UPDATE ON public.outbox FROM admin_app;
    REVOKE SELECT (email_enc) ON public.agent_profiles FROM admin_app;
  END IF;
END $$;
