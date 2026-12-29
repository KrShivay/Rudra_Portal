import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

const read = (name) => readFileSync(new URL(name, new URL("../dist/", import.meta.url)));
const initial = [
  ...read("index.html")
    .toString()
    .matchAll(/<script\b[^>]*\bsrc="\/([^"]+\.js)"/g),
].map((match) => match[1]);
if (!initial.length) throw new Error("KYC build is missing entry scripts.");

const asyncChunks = readdirSync(new URL("../dist/", import.meta.url)).filter(
  (file) => file.endsWith(".js") && !initial.includes(file),
);
for (const [group, chunks, limit] of [
  ["initial", initial, 8000],
  // 29 Dec 2026 (TEST-M): measured 222,655 B plus 10%.
  ["async", asyncChunks, 245000],
]) {
  const bytes = chunks.reduce((sum, name) => sum + gzipSync(read(name)).length, 0);
  console.log(`kyc-web ${group} ${bytes} / ${limit} gzip bytes`);
  if (!bytes || bytes > limit) throw new Error(`KYC ${group} bundle budget failed.`);
}
