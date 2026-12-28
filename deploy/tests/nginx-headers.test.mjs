import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL(`../nginx/${name}`, import.meta.url), "utf8");

test("staff web servers send no referrer and no location drops the header", () => {
  for (const name of ["admin.conf", "kyc.conf"]) {
    const conf = read(name);
    assert.match(conf, /^ {4}add_header Referrer-Policy no-referrer always;$/m, name);
    // An add_header inside a location would discard every inherited server header.
    assert.doesNotMatch(conf, /location[^\n]*\{[^}]*add_header/, name);
  }
});
