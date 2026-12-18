import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import {
  agentKycRecordSchema,
  kycDocumentFileSchema,
  type AgentKycRecord,
  type KycDocument,
  type KycDocumentFile,
  type KycReviewDocument,
} from "../contract/kyc.js";

import { verifiedKycDocumentBytes } from "../kyc-document.js";

type Sql = postgres.Sql;

// Fictional, deterministic KYC record per subject id (agent or managed partner). Files are
// generated in code (a tiny PDF and PNGs), so no binary fixtures live in git.
const firstNames = ["Asha", "Bharat", "Chitra", "Dev", "Esha", "Farid", "Gita", "Hari"];
const lastNames = ["Fictional", "Sample", "Demo", "Testwala", "Example"];
const cities = ["Pune", "Jaipur", "Indore", "Kochi", "Lucknow"];

const seedOf = (subjectId: string) => createHash("sha256").update(`kyc:${subjectId}`).digest();
const documentIdOf = (subjectId: string, type: string) =>
  `d${createHash("sha256").update(`kyc-doc:${subjectId}:${type}`).digest("hex").slice(0, 24)}`;

function pngChunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
// 96x64 RGB image: a base colour with a darker lower band.
export function samplePng(color: [number, number, number], dark = false): Buffer {
  const width = 96;
  const height = 64;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    const shade = dark ? 0.35 : y > 44 ? 0.7 : 1;
    for (let x = 0; x < width; x += 1)
      for (let c = 0; c < 3; c += 1) raw[row + 1 + x * 3 + c] = Math.floor(color[c]! * shade);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
export function samplePdf(title: string): Buffer {
  const text = title.replace(/[^A-Za-z0-9 ()-]/g, "");
  const stream = `BT /F1 18 Tf 40 140 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

interface Spec {
  type: string;
  label: string;
  contentType: KycDocument["contentType"];
  status: KycDocument["status"];
  reason: string | null;
  filename: string;
  bytes: (seed: Buffer) => Buffer;
}
const color = (seed: Buffer, offset: number): [number, number, number] => [
  80 + (seed[offset]! % 140),
  80 + (seed[offset + 1]! % 140),
  80 + (seed[offset + 2]! % 140),
];
const documentSpecs: Spec[] = [
  {
    type: "aadhaar_front",
    label: "Aadhaar card (front)",
    contentType: "image/png",
    status: "accepted",
    reason: null,
    filename: "aadhaar-front.png",
    bytes: (seed) => samplePng(color(seed, 0)),
  },
  {
    type: "pan_card",
    label: "PAN card",
    contentType: "application/pdf",
    status: "accepted",
    reason: null,
    filename: "pan-card.pdf",
    bytes: () => samplePdf("Fictional PAN card"),
  },
  {
    type: "bank_proof",
    label: "Cancelled cheque",
    contentType: "application/pdf",
    status: "rejected",
    reason: "The account number is not readable",
    filename: "cancelled-cheque.pdf",
    bytes: () => samplePdf("Fictional cancelled cheque"),
  },
  {
    type: "shop_photo",
    label: "Shop photo",
    contentType: "image/png",
    status: "accepted",
    reason: null,
    filename: "shop-photo.png",
    bytes: (seed) => samplePng(color(seed, 3)),
  },
  // A type the UI has never seen: proves labels and types come from Core.
  {
    type: "shop_photo_night",
    label: "Shop photo (night)",
    contentType: "image/png",
    status: "pending",
    reason: null,
    filename: "shop-photo-night.png",
    bytes: (seed) => samplePng(color(seed, 6), true),
  },
];

const bankNames = ["Fictional Bank", "Sample Bank of Demo", "Example Co-operative Bank"];
async function subjectName(sql: Sql, subjectId: string, seed: Buffer) {
  const [partner] = await sql`select name from partner_kyc_items where id=${subjectId}`;
  return (
    (partner?.name as string | undefined) ??
    `${firstNames[seed[0]! % firstNames.length]} ${lastNames[seed[1]! % lastNames.length]}`
  );
}
const digits = (seed: Buffer, offset: number, count: number) =>
  Array.from({ length: count }, (_, i) => seed[offset + i]! % 10).join("");

async function buildRecord(sql: Sql, subjectId: string): Promise<AgentKycRecord> {
  const seed = seedOf(subjectId);
  const name = await subjectName(sql, subjectId, seed);
  const city = cities[seed[2]! % cities.length]!;
  const uploadedAt = new Date(Date.UTC(2026, 0, 5 + (seed[3]! % 20), 9, 30)).toISOString();
  const [kyc] = await sql`select status,verified_at from agent_kyc where agent_id=${subjectId}`;
  const field = (key: string, label: string, value: string, masked = false) => ({
    key,
    label,
    value,
    masked,
  });
  const captured = [
    {
      key: "personal",
      title: "Personal details",
      fields: [
        field("name", "Full name", name),
        field(
          "dob",
          "Date of birth",
          `19${80 + (seed[4]! % 20)}-0${1 + (seed[5]! % 9)}-1${seed[6]! % 9}`,
        ),
        field("gender", "Gender", seed[7]! % 2 ? "Female" : "Male"),
        field("mobile", "Mobile", `XXXXXX${digits(seed, 8, 4)}`, true),
      ],
    },
    {
      key: "address",
      title: "Address",
      fields: [
        field("line1", "Address line", `${10 + (seed[9]! % 80)}, Fictional Road`),
        field("city", "City", city),
        field("pincode", "PIN code", `4${digits(seed, 10, 5)}`),
      ],
    },
    {
      key: "aadhaar",
      title: "Aadhaar",
      fields: [
        field("number", "Aadhaar number", `XXXXXXXX${digits(seed, 15, 4)}`, true),
        field("name_on_card", "Name on Aadhaar", name),
      ],
    },
    {
      key: "bank",
      title: "Bank account",
      fields: [
        field("bank_name", "Bank", bankNames[seed[16]! % bankNames.length]!),
        field("account", "Account number", `XXXXXX${digits(seed, 17, 4)}`, true),
        field("ifsc", "IFSC", "FICT0000001"),
      ],
    },
    {
      key: "shop",
      title: "Shop details",
      fields: [
        field("shop_name", "Shop name", `${name.split(" ")[0]} Telecom`),
        field("shop_city", "Shop city", city),
      ],
    },
    ...(kyc
      ? [
          {
            key: "ekyc",
            title: "eKYC capture",
            fields: [
              field("status", "Outcome", String(kyc.status)),
              field(
                "captured_at",
                "Captured at",
                (kyc.verified_at as Date | null)?.toISOString() ?? "Not completed",
              ),
              field("method", "Method", "Aadhaar OTP and fingerprint"),
              field("device", "Device", "Registered fingerprint scanner"),
            ],
          },
        ]
      : []),
  ];
  const documents = documentSpecs.map((spec) => ({
    documentId: documentIdOf(subjectId, spec.type),
    type: spec.type,
    label: spec.label,
    contentType: spec.contentType,
    sizeBytes: spec.bytes(seed).length,
    uploadedAt,
    status: spec.status,
    reason: spec.reason,
  }));
  return agentKycRecordSchema.parse({ captured, documents });
}

async function managedSubject(sql: Sql, agentId: string, partnerAgentId: string) {
  const [row] = await sql`select 1 from partner_kyc_items where id=${partnerAgentId}
    and agent_id=${agentId}`;
  if (!row)
    throw new ApplicationError(403, "KYC_PARTNER_NOT_ALLOWED", "This agent is not managed by you", {
      reason: "SIM_KYC_PARTNER_AGENT_NOT_MANAGED",
    });
}

async function approvedCorrection(sql: Sql, agentId: string) {
  const [row] = await sql<{ review_id: string; correction: unknown }[]>`
    select review_id, correction from kyc_reviews where agent_id=${agentId} and status='approved'
    order by submitted_at desc, review_id desc limit 1`;
  return row?.correction ? row.review_id : undefined;
}

export async function getAgentKycRecord(sql: Sql, agentId: string): Promise<AgentKycRecord> {
  const reviewId = await approvedCorrection(sql, agentId);
  if (!reviewId) return buildRecord(sql, agentId);
  const [row] = await sql<
    { captured: AgentKycRecord["captured"]; documents: KycReviewDocument[] }[]
  >`
    select captured, documents from kyc_reviews where review_id=${reviewId}`;
  if (!row)
    throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "KYC record is unavailable", {
      reason: "SIM_KYC_RECORD_INSERT_FAILED",
    });
  return agentKycRecordSchema.parse({
    captured: row.captured,
    documents: row.documents.map((doc) => ({ ...doc, status: "accepted", reason: null })),
  });
}
export async function getPartnerKycRecord(sql: Sql, agentId: string, partnerAgentId: string) {
  await managedSubject(sql, agentId, partnerAgentId);
  return buildRecord(sql, partnerAgentId);
}

function documentFile(subjectId: string, documentId: string): KycDocumentFile {
  const seed = seedOf(subjectId);
  const spec = documentSpecs.find((item) => documentIdOf(subjectId, item.type) === documentId);
  if (!spec)
    throw new ApplicationError(404, "KYC_DOCUMENT_NOT_FOUND", "Document not found", {
      reason: "SIM_KYC_RECORD_DOCUMENT_SPEC_UNKNOWN",
    });
  const bytes = spec.bytes(seed);
  return kycDocumentFileSchema.parse({
    documentId,
    contentType: spec.contentType,
    filename: spec.filename,
    sizeBytes: bytes.length,
    contentBase64: bytes.toString("base64"),
  });
}
export async function getAgentKycDocument(sql: Sql, agentId: string, documentId: string) {
  const reviewId = await approvedCorrection(sql, agentId);
  if (!reviewId) return documentFile(agentId, documentId);
  const [row] =
    await sql`select files -> ${documentId}::text as file from kyc_reviews where review_id=${reviewId}`;
  if (!row?.file)
    throw new ApplicationError(404, "KYC_DOCUMENT_NOT_FOUND", "Document not found", {
      reason: "SIM_KYC_RECORD_CORRECTION_FILE_MISSING",
    });
  const file = kycDocumentFileSchema.safeParse(row.file);
  if (!file.success || file.data.documentId !== documentId || !verifiedKycDocumentBytes(file.data))
    throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "KYC document is unavailable", {
      reason: "SIM_KYC_DOCUMENT_CONTENT_INVALID",
    });
  return file.data;
}
export async function getPartnerKycDocument(
  sql: Sql,
  agentId: string,
  partnerAgentId: string,
  documentId: string,
) {
  await managedSubject(sql, agentId, partnerAgentId);
  return documentFile(partnerAgentId, documentId);
}
