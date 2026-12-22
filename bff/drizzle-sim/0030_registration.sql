CREATE TABLE registration_options (
  option text PRIMARY KEY,
  title_code text NOT NULL,
  title jsonb,
  flow text NOT NULL CHECK (flow IN ('bank', 'form')),
  fields jsonb NOT NULL,
  hi jsonb NOT NULL DEFAULT '{}',
  mandatory_agent_id uuid
);
--> statement-breakpoint
CREATE TABLE registration_state (
  agent_id uuid NOT NULL,
  option text NOT NULL REFERENCES registration_options(option),
  state jsonb NOT NULL,
  geo jsonb,
  PRIMARY KEY (agent_id, option)
);
--> statement-breakpoint
CREATE TABLE registration_writes (
  agent_id uuid NOT NULL,
  option text NOT NULL REFERENCES registration_options(option),
  step_id text NOT NULL,
  key uuid NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (agent_id, option, step_id, key)
);
--> statement-breakpoint
INSERT INTO registration_options (option, title_code, flow, fields, hi, mandatory_agent_id) VALUES
('example_bank', 'REGISTRATION_EXAMPLE_BANK', 'bank', '[
  {"key":"aadhaar","type":"aadhaar","label":{"key": "registration.aadhaar", "en": "Aadhaar number"},"sensitive":true,"required":true,"rules":[{"type":"aadhaar","message":{"key":"registration.field.aadhaar","en":"Enter a valid Aadhaar number."}}]}
 ]', '{"registration.aadhaar": "आधार नंबर", "registration.field.aadhaar": "सही आधार नंबर दर्ज करें।"}', '10000000-0000-4000-8000-000000000046'),
('business_details', 'REGISTRATION_BUSINESS_DETAILS', 'form', '[
  {"key":"businessName","type":"text","label":{"key": "registration.business_name", "en": "Business name"},"required":true,"rules":[{"type":"pattern","pattern":"^[A-Za-z][A-Za-z0-9 .&-]{1,79}$","message":{"key":"registration.field.business_name","en":"Enter a valid business name."}}]},
  {"key":"businessType","type":"select","label":{"key": "registration.business_type", "en": "Business type"},"required":true,"options":[{"value":"retail","label":{"key": "registration.retail", "en": "Retail"}},{"value":"services","label":{"key": "registration.services", "en": "Services"}}]},
  {"key":"homeBased","type":"toggle","label":{"key": "registration.home_based", "en": "Home-based business"}}
 ]', '{"registration.business_name": "व्यवसाय का नाम", "registration.business_type": "व्यवसाय का प्रकार", "registration.retail": "खुदरा", "registration.services": "सेवाएँ", "registration.home_based": "घर से संचालित व्यवसाय", "registration.field.business_name": "व्यवसाय का सही नाम दर्ज करें।"}', NULL);
