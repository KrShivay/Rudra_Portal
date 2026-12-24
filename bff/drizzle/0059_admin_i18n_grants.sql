DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'admin_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.i18n_locales, public.i18n_packs TO admin_app;
  END IF;
END $$;
