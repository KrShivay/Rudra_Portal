import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL(`../nginx/${name}`, import.meta.url), "utf8");

test("staff web servers send no referrer and no location drops the header", () => {
  for (const name of ["admin.conf", "kyc.conf", "sales.conf"]) {
    const conf = read(name);
    assert.match(conf, /^ {4}add_header Referrer-Policy no-referrer always;$/m, name);
    // An add_header inside a location would discard every inherited server header.
    assert.doesNotMatch(conf, /location[^\n]*\{[^}]*add_header/, name);
  }
});

test("Sales keeps credentials and API requests on its own host", () => {
  const conf = read("sales.conf");
  assert.match(conf, /server_name \$\{SALES_DOMAIN\};/);
  assert.match(conf, /location \^~ \/sales\/ \{\s+include .*\/bff-proxy.conf;/);
  assert.doesNotMatch(conf, /proxy_cookie_domain|unsafe-eval/);
  // Headers the server block adds must not also come through from the BFF.
  for (const [, name] of conf.matchAll(/^ {4}add_header ([\w-]+) /gm))
    if (name !== "Permissions-Policy") assert.match(conf, new RegExp(`proxy_hide_header ${name};`));
  assert.match(conf, /proxy_hide_header Strict-Transport-Security;/);
  assert.match(read("api.conf"), /location \^~ \/sales\/ \{ return 404; \}/);
  const sandbox = read("../sandbox/web-entrypoint.sh")
    .split("server_name sales.localhost;")[1]
    .split("server {")[0];
  assert.match(sandbox, /host != sales\.localhost/);
  assert.match(sandbox, /proxy_pass http:\/\/127\.0\.0\.1:3001;/);
  for (const site of [conf, sandbox]) {
    assert.match(site, /default-src 'none'; script-src 'self';/);
    assert.match(site, /connect-src 'self';/);
    assert.match(site, /frame-ancestors 'none';/);
    assert.match(site, /geolocation=\(self\)/);
    assert.match(site, /Cache-Control no-store always;/);
  }
});
