DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    REVOKE SELECT, INSERT, UPDATE ON public.i18n_locales, public.i18n_packs FROM admin_app;
  END IF;
END $$;
