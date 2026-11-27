-- First bootstrap step 3: roles and database; passwords arrive on stdin.
SELECT format('CREATE ROLE app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'app_password') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='app') \gexec
SELECT format('CREATE ROLE admin_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'admin_app_password') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='admin_app') \gexec
SELECT format('CREATE ROLE migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'migrator_password') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='migrator') \gexec
SELECT 'CREATE DATABASE bff OWNER migrator' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='bff') \gexec
REVOKE ALL ON DATABASE bff FROM PUBLIC;
GRANT CONNECT ON DATABASE bff TO app, admin_app, migrator;
\connect bff
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO migrator;
GRANT USAGE ON SCHEMA public TO app, admin_app;

SELECT format('CREATE ROLE coresim_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'sim_app_password') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='coresim_app') \gexec
SELECT format('CREATE ROLE coresim_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'sim_migrator_password') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='coresim_migrator') \gexec
SELECT 'CREATE DATABASE coresim OWNER coresim_migrator' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='coresim') \gexec
REVOKE ALL ON DATABASE coresim FROM PUBLIC;
GRANT CONNECT ON DATABASE coresim TO coresim_app, coresim_migrator;
\connect coresim
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO coresim_migrator;
