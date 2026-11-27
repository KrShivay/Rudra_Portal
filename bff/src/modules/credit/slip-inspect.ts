import { crc32 } from "node:zlib";
import { slipSignatures } from "./types.js";

const pngBitDepths = new Map([
  [0, [1, 2, 4, 8, 16]],
  [2, [8, 16]],
  [3, [1, 2, 4, 8]],
  [4, [8, 16]],
  [6, [8, 16]],
]);
const jpegEnd = Buffer.from([0xff, 0xd9]);
const activePdfNames = new Set([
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
]);

function validPngHeader(header: Buffer) {
  const width = header.readInt32BE(0);
  const height = header.readInt32BE(4);
  const [depth, color, compression, filter, interlace] = header.subarray(8);
  return (
    width > 0 &&
    height > 0 &&
    pngBitDepths.get(color!)?.includes(depth!) &&
    compression === 0 &&
    filter === 0 &&
    (interlace === 0 || interlace === 1)
  );
}

function inspectPng(data: Buffer) {
  const first = slipSignatures["image/png"].length;
  let hasImageData = false;
  for (let offset = first; offset + 12 <= data.length;) {
    const length = data.readUInt32BE(offset);
    const payloadStart = offset + 8;
    const crcOffset = payloadStart + length;
    const next = crcOffset + 4;
    if (next > data.length) return false;

    const kind = data.toString("latin1", offset + 4, payloadStart);
    if (crc32(data.subarray(offset + 4, crcOffset)) !== data.readUInt32BE(crcOffset)) return false;

    if (offset === first) {
      if (
        kind !== "IHDR" ||
        length !== 13 ||
        !validPngHeader(data.subarray(payloadStart, crcOffset))
      )
        return false;
    } else if (kind === "IHDR") {
      return false;
    }

    if (kind === "IDAT" && length > 0) hasImageData = true;
    if (kind === "IEND") return hasImageData && length === 0 && next === data.length;
    offset = next;
  }
  return false;
}

function inspectPdf(data: Buffer) {
  if (!/^%PDF-1\.[0-9][\r\n]/.test(data.toString("latin1", 0, 9))) return false;
  if (!data.subarray(-1024).includes("%%EOF")) return false;

  // PDF permits hex escapes within names and treats NUL as whitespace.
  const text = data.toString("latin1").replaceAll("\0", " ");
  for (const [, name] of text.matchAll(/\/([^ \t\n\f\r()[\]{}<>/%]+)/g)) {
    const decoded = name!.replace(/#([0-9a-f]{2})/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
    if (activePdfNames.has(decoded)) return false;
  }
  return true;
}

export function inspectSlip(type: keyof typeof slipSignatures, data: Buffer): boolean {
  const signature = slipSignatures[type];
  if (!data.subarray(0, signature.length).equals(signature)) return false;

  switch (type) {
    case "image/png":
      return inspectPng(data);
    case "image/jpeg":
      return data.length >= 5 && data.subarray(-2).equals(jpegEnd);
    case "application/pdf":
      return inspectPdf(data);
  }
}
