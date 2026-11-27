import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inspectSlip } from "../src/modules/credit/slip-inspect.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwqToKAAJZAXQwi3E6AAAAAElFTkSuQmCC",
  "base64",
);
const jpeg = Buffer.from("ffd8ffe00002ffd9", "hex");
const pdf = (body = "") => Buffer.from("%PDF-1.7\n" + body + "\n%%EOF\n");
const pngAccepted = (data: Buffer) => inspectSlip("image/png", data);
const jpegAccepted = (data: Buffer) => inspectSlip("image/jpeg", data);
const pdfAccepted = (data: Buffer) => inspectSlip("application/pdf", data);

describe("credit slip inspection", () => {
  it("accepts PNG, JPEG and PDF with the expected structure for each type", () => {
    expect(pngAccepted(png)).toBe(true);
    expect(jpegAccepted(jpeg)).toBe(true);
    expect(pdfAccepted(pdf("<</Type/Catalog /JSExample 1>>"))).toBe(true);
    expect(pdfAccepted(png)).toBe(false);
    expect(jpegAccepted(pdf())).toBe(false);
    expect(pngAccepted(jpeg)).toBe(false);
  });

  it("rejects signature-only files, malformed headers and incomplete or trailing PNG data", () => {
    const invalidDimensions = Buffer.from(png);
    invalidDimensions.writeUInt32BE(0, 16);
    invalidDimensions.writeUInt32BE(crc32(invalidDimensions.subarray(12, 29)), 29);
    const badHeaderCrc = Buffer.from(png);
    badHeaderCrc[32] = badHeaderCrc[32]! ^ 1;
    const impossibleChunkLength = Buffer.from(png);
    impossibleChunkLength.writeUInt32BE(0xffff_ffff, 33);

    for (const bad of [
      png.subarray(0, 8),
      Buffer.concat([png.subarray(0, 8), png.subarray(33)]),
      invalidDimensions,
      badHeaderCrc,
      impossibleChunkLength,
      png.subarray(0, -1),
      Buffer.concat([png, Buffer.from("trailing data")]),
    ]) {
      expect(pngAccepted(bad)).toBe(false);
    }
    expect(jpegAccepted(Buffer.from("ffd8ff", "hex"))).toBe(false);
    expect(jpegAccepted(jpeg.subarray(0, -1))).toBe(false);
    expect(jpegAccepted(Buffer.concat([jpeg, Buffer.from([0])]))).toBe(false);
  });

  it("requires a PDF 1.x header and an EOF marker within the final 1024 bytes", () => {
    for (const bad of ["%PDF-1.7\n", " %PDF-1.7\n%%EOF", "%PDF-2.0\n%%EOF", "%PDF-1.x\n%%EOF"]) {
      expect(pdfAccepted(Buffer.from(bad))).toBe(false);
    }
    const withPadding = (length: number) =>
      Buffer.concat([Buffer.from("%PDF-1.7\n%%EOF"), Buffer.alloc(length, 0x20)]);
    expect(pdfAccepted(withPadding(1019))).toBe(true);
    expect(pdfAccepted(withPadding(1020))).toBe(false);
  });

  it.each([
    "JavaScript",
    "JS",
    "OpenAction",
    "AA",
    "Launch",
    "EmbeddedFile",
    "RichMedia",
    "XFA",
    "SubmitForm",
    "ImportData",
  ])("rejects the %s PDF name in plain and hex-escaped forms", (name) => {
    const escapedName = name[0] + "#" + name.charCodeAt(1).toString(16) + name.slice(2);
    expect(pdfAccepted(pdf("<</" + name + "/Other>>"))).toBe(false);
    expect(pdfAccepted(pdf("<</" + escapedName + "\0(placeholder)>>"))).toBe(false);
  });
});
