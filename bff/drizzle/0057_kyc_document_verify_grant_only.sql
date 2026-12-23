-- kyc.documents.verify comes only from the kyc_document_verification grant on KYC roles
-- (former requireGrant guard), not from the KYC system roles themselves.
DELETE FROM "admin"."backoffice_responsibility_permissions" rp
USING "admin"."backoffice_responsibilities" r
WHERE rp."responsibility_id" = r."id"
  AND r."name" IN ('system:kyc_officer', 'system:kyc_manager')
  AND rp."permission" = 'kyc.documents.verify';
