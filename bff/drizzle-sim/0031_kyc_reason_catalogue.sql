CREATE TABLE "kyc_review_reasons" (
  "code" text PRIMARY KEY NOT NULL,
  "label_en" text NOT NULL,
  "label_hi" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'retired')),
  "scope" text NOT NULL DEFAULT 'both' CHECK ("scope" IN ('document', 'case', 'both')),
  "version" integer NOT NULL DEFAULT 1,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_review_reason_writes" (
  "code" text NOT NULL,
  "client_ref" uuid NOT NULL,
  "actor_ref" text NOT NULL,
  "action" text NOT NULL,
  "request_hash" text NOT NULL,
  "response" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("code", "client_ref")
);
--> statement-breakpoint
INSERT INTO "kyc_review_reasons" ("code", "label_en", "label_hi", "status", "scope", "version")
VALUES
  ('DOCUMENT_UNREADABLE', 'Document is unreadable', 'दस्तावेज़ पढ़ा नहीं जा सकता', 'active', 'both', 1),
  ('KYC_DOCUMENT_MISMATCH', 'Document details do not match the agent record', 'दस्तावेज़ का विवरण एजेंट रिकॉर्ड से मेल नहीं खाता', 'active', 'both', 1),
  ('DOCUMENT_EXPIRED', 'Document has expired', 'दस्तावेज़ की अवधि समाप्त हो गई है', 'active', 'both', 1),
  ('INFORMATION_MISMATCH', 'Submitted information does not match', 'दिया गया विवरण मेल नहीं खाता', 'active', 'both', 1),
  ('OTHER', 'Other (see remark)', 'अन्य (टिप्पणी देखें)', 'active', 'both', 1)
ON CONFLICT ("code") DO NOTHING;
