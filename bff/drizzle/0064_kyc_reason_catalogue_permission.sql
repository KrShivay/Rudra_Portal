INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", p."permission"
FROM "admin"."backoffice_responsibilities" r
JOIN (
  VALUES
    ('system:admin', 'kyc.reasons.manage')
) AS p("resp_name", "permission")
  ON r."name" = p."resp_name"
ON CONFLICT DO NOTHING;
