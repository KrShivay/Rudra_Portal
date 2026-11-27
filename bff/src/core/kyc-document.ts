import {
  kycDocumentContentTypes,
  kycDocumentMaxBytes,
  type KycDocumentFile,
} from "./contract/kyc.js";

// An allowed media type must match the file signature and the decoded length.
const signatures: Record<KycDocumentFile["contentType"], (bytes: Buffer) => boolean> = {
  "application/pdf": (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  "image/png": (b) =>
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
  "image/webp": (b) =>
    b.subarray(0, 4).toString("latin1") === "RIFF" &&
    b.subarray(8, 12).toString("latin1") === "WEBP",
};

export function verifiedKycDocumentBytes(file: KycDocumentFile): Buffer | undefined {
  if (!kycDocumentContentTypes.includes(file.contentType)) return;
  const data = Buffer.from(file.contentBase64, "base64");
  if (
    data.length > 0 &&
    data.length <= kycDocumentMaxBytes &&
    data.length === file.sizeBytes &&
    signatures[file.contentType](data)
  )
    return data;
}
