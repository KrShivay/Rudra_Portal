INSERT INTO "admin"."backoffice_responsibility_permissions" ("responsibility_id", "permission")
SELECT r."id", 'kyc.documents.verify' FROM "admin"."backoffice_responsibilities" r
WHERE r."name" IN ('system:kyc_officer', 'system:kyc_manager')
ON CONFLICT DO NOTHING;
