import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { configSchema, loadConfig } from "../../bff/src/platform/config.ts";
import { parseEnv } from "node:util";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
test("nginx rendering preserves server defaults and accepts loopback overrides", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-nginx-"));
  try {
    const env = { ...process.env };
    for (const key of [
      "NGINX_API_ACCESS_LOG",
      "NGINX_RELEASE_ROOT",
      "NGINX_ADMIN_RELEASE_ROOT",
      "NGINX_SALES_RELEASE_ROOT",
      "NGINX_INCLUDE_DIR",
      "NGINX_HTTP_LISTEN",
      "NGINX_HTTPS_LISTEN",
      "NGINX_HTTPS_PUBLIC_PORT",
      "DASHBOARD_DOMAIN",
      "CREDIT_DOMAIN",
      "RECHARGE_DOMAIN",
      "BBPS_DOMAIN",
      "DMT_DOMAIN",
      "AEPS_DOMAIN",
      "SETTLEMENT_DOMAIN",
      "UPI_DOMAIN",
      "PG_DOMAIN",
      "INSURANCE_DOMAIN",
      "CMS_DOMAIN",
      "NETWORK_DOMAIN",
      "DEVICES_DOMAIN",
      "REGISTRATION_DOMAIN",
      "BROTLI",
      "METRICS_LISTEN",
      "METRICS_ALLOW",
    ])
      delete env[key];
    const defaults = resolve(work, "defaults");
    execFileSync("bash", ["deploy/scripts/render-nginx.sh", "deploy/nginx/domains.env", defaults], {
      env,
    });
    assert.equal(readdirSync(defaults).includes("dashboard.conf"), true);
    assert.equal(readdirSync(defaults).includes("credit.conf"), true);
    assert.equal(readdirSync(defaults).includes("recharge.conf"), true);
    assert.equal(readdirSync(defaults).includes("bbps.conf"), true);
    assert.equal(readdirSync(defaults).includes("dmt.conf"), true);
    assert.equal(readdirSync(defaults).includes("aeps.conf"), true);
    assert.equal(readdirSync(defaults).includes("settlement.conf"), true);
    assert.equal(readdirSync(defaults).includes("upi.conf"), true);
    assert.equal(readdirSync(defaults).includes("pg.conf"), true);
    assert.equal(readdirSync(defaults).includes("insurance.conf"), true);
    assert.equal(readdirSync(defaults).includes("cms.conf"), true);
    assert.equal(readdirSync(defaults).includes("network.conf"), true);
    assert.equal(readdirSync(defaults).includes("devices.conf"), true);
    assert.equal(readdirSync(defaults).includes("registration.conf"), true);
    assert.equal(readdirSync(defaults).includes("metrics.conf"), false);
    const domains = parseEnv(read("../nginx/domains.env"));
    for (const directory of ["", "snippets"]) {
      for (const name of readdirSync(resolve("deploy/nginx", directory)).filter(
        (n) => n.endsWith(".conf") && n !== "metrics.conf",
      )) {
        let expected = readFileSync(resolve("deploy/nginx", directory, name), "utf8");
        for (const [key, value] of Object.entries(domains))
          expected = expected.replaceAll(`\${${key}}`, value);
        if (name === "api.conf")
          expected = expected.replaceAll("${API_ACCESS_LOG}", "/var/log/nginx/access.log");
        if (name === "portal-headers.conf")
          expected = expected
            .replace(
              "script-src 'self';",
              `script-src 'self' https://${domains.DASHBOARD_DOMAIN} https://${domains.CREDIT_DOMAIN} https://${domains.RECHARGE_DOMAIN} https://${domains.BBPS_DOMAIN} https://${domains.DMT_DOMAIN} https://${domains.AEPS_DOMAIN} https://${domains.SETTLEMENT_DOMAIN} https://${domains.UPI_DOMAIN} https://${domains.PG_DOMAIN} https://${domains.INSURANCE_DOMAIN} https://${domains.CMS_DOMAIN} https://${domains.NETWORK_DOMAIN} https://${domains.DEVICES_DOMAIN} https://${domains.REGISTRATION_DOMAIN};`,
            )
            .replace(
              "connect-src 'self' ",
              `connect-src 'self' https://${domains.DASHBOARD_DOMAIN} https://${domains.CREDIT_DOMAIN} https://${domains.RECHARGE_DOMAIN} https://${domains.BBPS_DOMAIN} https://${domains.DMT_DOMAIN} https://${domains.AEPS_DOMAIN} https://${domains.SETTLEMENT_DOMAIN} https://${domains.UPI_DOMAIN} https://${domains.PG_DOMAIN} https://${domains.INSURANCE_DOMAIN} https://${domains.CMS_DOMAIN} https://${domains.NETWORK_DOMAIN} https://${domains.DEVICES_DOMAIN} https://${domains.REGISTRATION_DOMAIN} `,
            );
        assert.equal(readFileSync(resolve(defaults, directory, name), "utf8"), expected);
      }
    }
    const local = resolve(work, "local");
    execFileSync("bash", ["deploy/scripts/render-nginx.sh", "deploy/nginx/domains.env", local], {
      env: {
        ...env,
        NGINX_API_ACCESS_LOG: "/tmp/local/nginx/logs/access.log",
        NGINX_RELEASE_ROOT: "/tmp/local/portal",
        NGINX_ADMIN_RELEASE_ROOT: "/tmp/local/admin/web",
        NGINX_SALES_RELEASE_ROOT: "/srv/local/sales/web",
        NGINX_INCLUDE_DIR: "/tmp/local/nginx",
        NGINX_HTTP_LISTEN: "127.0.0.1:8080",
        NGINX_HTTPS_LISTEN: "127.0.0.1:8443",
        NGINX_HTTPS_PUBLIC_PORT: "8443",
      },
    });
    const portal = readFileSync(resolve(local, "portal.conf"), "utf8");
    assert.match(portal, /listen 127\.0\.0\.1:8443 ssl;/);
    assert.match(portal, /https:\/\/portal\.example\.test:8443\$request_uri/);
    assert.match(portal, /root \/tmp\/local\/portal\/shell\/current;/);
    assert.match(portal, /include \/tmp\/local\/nginx\/snippets\/tls.conf;/);
    assert.doesNotMatch(portal, /\/remotes\//);
    assert.match(portal, /location ~ \^\/releases\/shell\//);
    assert.match(
      readFileSync(resolve(local, "snippets/portal-headers.conf"), "utf8"),
      /https:\/\/api\.example\.test:8443 /,
    );
    const sales = readFileSync(resolve(local, "sales.conf"), "utf8");
    assert.ok(sales.includes("root /srv/local/sales/web/current;"));
    assert.ok(sales.includes("https://sales.example.test:8443$request_uri"));
    assert.ok(sales.includes("server_name sales.example.test;"));
    assert.match(sales, /; img-src 'self' data: blob:;/); // lead photos are object URLs
    const admin = readFileSync(resolve(local, "admin.conf"), "utf8");
    assert.match(admin, /root \/tmp\/local\/admin\/web\/current;/);
    assert.match(admin, /connect-src 'self' https:\/\/admin-api\.example\.test:8443;/);
    assert.match(admin, /; img-src 'self' data: blob:;/);
    assert.match(admin, /; frame-src 'self' blob:;/);
    assert.match(admin, /; object-src 'none';/);
    assert.match(admin, /listen 127\.0\.0\.1:8443 ssl;/);
    assert.match(admin, /https:\/\/admin\.example\.test:8443\$request_uri/);
    const bff = readFileSync(resolve(local, "api.conf"), "utf8");
    const adminApi = readFileSync(resolve(local, "admin-api.conf"), "utf8");
    assert.equal(
      (bff.match(/access_log \/tmp\/local\/nginx\/logs\/access\.log portal_api;/g) ?? []).length,
      2,
    );
    assert.equal(
      (adminApi.match(/include \/tmp\/local\/nginx\/snippets\/api\.conf;/g) ?? []).length,
      2,
    );
    assert.match(
      readFileSync(resolve(local, "snippets/api.conf"), "utf8"),
      /access_log \/tmp\/local\/nginx\/logs\/access\.log admin_api;/,
    );
    const localTemplate = read("../local/nginx.conf.tmpl");
    assert.match(localTemplate, /access_log @NGINX_DIR@\/logs\/access\.log local_path;/);
    for (const config of [bff, adminApi, localTemplate]) {
      const format = /^\s*log_format [\s\S]+?;/m.exec(config)?.[0] ?? "";
      assert.match(format, /\$request_method \$uri \$server_protocol/);
      assert.doesNotMatch(format, /\$request\b|\$request_uri\b|\$args\b/);
    }
    for (const remote of [
      "dashboard",
      "credit",
      "recharge",
      "bbps",
      "dmt",
      "aeps",
      "settlement",
      "upi",
      "pg",
      "insurance",
      "cms",
      "network",
      "devices",
      "registration",
    ]) {
      const config = readFileSync(resolve(local, `${remote}.conf`), "utf8");
      assert.ok(config.includes(`server_name ${remote}.example.test;`));
      assert.ok(config.includes(`root /tmp/local/portal/${remote}/current;`));
      const releaseLocation = config
        .split("\n")
        .findIndex((line) => line.includes(`location ~ ^/releases/${remote}/`));
      assert.ok(releaseLocation >= 0, `Expected a ${remote} release asset location`);
      const releases = config
        .split("\n")
        .slice(releaseLocation + 1, releaseLocation + 5)
        .join("\n");
      assert.ok(releases.includes(`alias /tmp/local/portal/${remote}/$release/$asset;`));
      assert.match(
        releases,
        /Access-Control-Allow-Origin "https:\/\/portal\.example\.test:8443" always;/,
      );
      assert.match(releases, /add_header Cache-Control \$portal_cache;/);
      assert.match(releases, /include .*\/portal-headers\.conf;/);
      assert.match(config, /location = \/ \{ rewrite \^ \/index\.html last; \}/);
      const directPage = /location = \/index\.html \{([^}]+)\}/.exec(config)?.[1];
      assert.ok(directPage, `Expected a ${remote} direct-visit location`);
      assert.match(directPage, /add_header Cache-Control no-cache always;/);
      assert.match(
        directPage,
        /Content-Security-Policy "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" always;/,
      );
      assert.match(directPage, /try_files \$uri =404;/);
      assert.match(config, /location \/ \{\s*error_page 404 \/index\.html;\s*return 404;\s*\}/);
      assert.doesNotMatch(config, /\$\{/);
    }
    const csp = readFileSync(resolve(local, "snippets/portal-headers.conf"), "utf8");
    const origins =
      "https://dashboard.example.test:8443 https://credit.example.test:8443 https://recharge.example.test:8443 https://bbps.example.test:8443 https://dmt.example.test:8443 https://aeps.example.test:8443 https://settlement.example.test:8443 https://upi.example.test:8443 https://pg.example.test:8443 https://insurance.example.test:8443 https://cms.example.test:8443 https://network.example.test:8443 https://devices.example.test:8443 https://registration.example.test:8443";
    assert.ok(csp.includes(`script-src 'self' ${origins};`));
    assert.ok(csp.includes(`connect-src 'self' ${origins} `));
    assert.match(csp, /; img-src 'self' data: blob:;/);
    assert.match(csp, /; frame-src 'self' blob:;/);
    assert.match(csp, /; object-src 'none';/);
    const customDomains = resolve(work, "domains.env");
    for (const key of [
      "DASHBOARD_DOMAIN",
      "CREDIT_DOMAIN",
      "RECHARGE_DOMAIN",
      "BBPS_DOMAIN",
      "DMT_DOMAIN",
      "AEPS_DOMAIN",
      "SETTLEMENT_DOMAIN",
      "UPI_DOMAIN",
      "PG_DOMAIN",
      "INSURANCE_DOMAIN",
      "CMS_DOMAIN",
      "NETWORK_DOMAIN",
    ]) {
      const withoutRemote = read("../nginx/domains.env").replace(
        new RegExp(`^${key}=.*$`, "m"),
        "",
      );
      for (const [domain, error] of [
        ["", new RegExp(`${key} is required`)],
        ["bad domain;", new RegExp(`Invalid ${key}`)],
        ["portal.example.test", new RegExp(`${key} must differ from PORTAL_DOMAIN`)],
      ]) {
        writeFileSync(
          customDomains,
          domain ? `${withoutRemote}\n${key}='${domain}'\n` : withoutRemote,
        );
        assert.throws(
          () =>
            execFileSync("bash", ["deploy/scripts/render-nginx.sh", customDomains, local], {
              env,
              stdio: "pipe",
            }),
          error,
        );
      }
    }
    assert.throws(() =>
      execFileSync("bash", ["deploy/scripts/render-nginx.sh", "deploy/nginx/domains.env", local], {
        env: { ...env, NGINX_HTTP_LISTEN: "0.0.0.0:8080" },
        stdio: "pipe",
      }),
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
test("private metrics rendering restricts clients and routes each BFF instance", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-metrics-"));
  const envFile = resolve(work, "domains.env");
  const output = resolve(work, "rendered");
  const defaults = read("../nginx/domains.env");
  const render = (listen, allow) => {
    writeFileSync(envFile, `${defaults}\nMETRICS_LISTEN='${listen}'\nMETRICS_ALLOW='${allow}'\n`);
    execFileSync("bash", ["deploy/scripts/render-nginx.sh", envFile, output], {
      env: process.env,
      stdio: "pipe",
    });
  };
  try {
    render("10.0.0.5:9180", "10.1.0.5, 192.168.1.0/24,2001:db8::1");
    const metrics = readFileSync(resolve(output, "metrics.conf"), "utf8");
    assert.match(metrics, /listen 10\.0\.0\.5:9180;/);
    for (const address of ["10.1.0.5", "192.168.1.0/24", "2001:db8::1"])
      assert.ok(metrics.includes(`allow ${address};`));
    assert.match(metrics, /deny all;/);
    assert.match(metrics, /access_log off;/);
    for (const port of [3001, 3002])
      assert.ok(
        metrics.includes(
          `location = /bff/${port}/metrics { proxy_pass http://127.0.0.1:${port}/metrics; }`,
        ),
      );
    assert.equal((metrics.match(/proxy_pass/g) || []).length, 2);
    assert.match(metrics, /location \/ \{ return 404; \}/);
    assert.match(
      readFileSync(resolve(output, "api.conf"), "utf8"),
      /location = \/metrics \{ deny all; \}/,
    );
    render("[fd00::5]:9180", "2001:db8::/32");
    assert.match(readFileSync(resolve(output, "metrics.conf"), "utf8"), /listen \[fd00::5\]:9180;/);
    for (const listen of ["0.0.0.0:9180", "[::]:9180", "*:9180", "9180", "8.8.8.8:9180"])
      assert.throws(() => render(listen, "10.0.0.1"));
    for (const allow of ["", "10.0.0.1,", "0.0.0.0/0", "10.0.0.1; deny all", "10.0.0.0/33"])
      assert.throws(() => render("10.0.0.5:9180", allow));
    render("", "");
    assert.equal(readdirSync(output).includes("metrics.conf"), false);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
test("rotation inventory accepts both versions and rejects missing current keys", () => {
  const example = parseEnv(read("../../bff/.env.example"));
  const rotated = {
    ...example,
    SESSION_PEPPER_V2: "fictional-rotation-pepper-at-least-32-characters",
    DATA_KEY_V2: "11".repeat(32),
    SESSION_PEPPER_CURRENT_VERSION: "2",
    DATA_KEY_CURRENT_VERSION: "2",
  };
  assert.equal(loadConfig(rotated).DATA_KEY_CURRENT_VERSION, "2");
  assert.equal(
    loadConfig({ ...rotated, SESSION_PEPPER: "", DATA_KEY_V1: "" }).SESSION_PEPPER_CURRENT_VERSION,
    "2",
  );
  assert.throws(() => loadConfig({ ...rotated, SESSION_PEPPER_V2: "" }), /SESSION_PEPPER_V2/);
  assert.throws(() => loadConfig({ ...rotated, DATA_KEY_V2: "" }), /DATA_KEY_V2/);
});
test("example and schema match, and the inventory covers keys set by deployment secrets", () => {
  const example = [...read("../../bff/.env.example").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)]
    .map((m) => m[1])
    .sort();
  const documented = [...read("../secrets/README.md").matchAll(/^\| `([A-Z][A-Z0-9_]*)` +\|/gm)]
    .map((m) => m[1])
    .sort();
  const opsDefaults = ["OTEL_EXPORTER_OTLP_ENDPOINT", "WORKER_METRICS_PORT"];
  assert.deepEqual(
    documented,
    example.filter((key) => !opsDefaults.includes(key)),
  );
  // Log file keys come from the systemd/launchd unit, not the env file.
  const unitSet = ["LOG_FILE", "LOG_FILE_KEEP", "LOG_FILE_MAX_BYTES"];
  assert.deepEqual(
    Object.keys(configSchema.shape)
      .filter((key) => !unitSet.includes(key))
      .sort(),
    example,
  );
});
test("production HTML and remote manifests pin assets to a retained release", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-frontend-"));
  try {
    writeFileSync(
      resolve(work, "index.html"),
      '<script defer src="main.js"></script><link href="style.css" rel="stylesheet">',
    );
    const config = {
      apiUrl: "https://api.example.test",
      remotes: {
        dashboard: "https://dashboard.example.test/mf-manifest.json",
        credit: "https://credit.example.test/mf-manifest.json",
        recharge: "https://recharge.example.test/mf-manifest.json",
        bbps: "https://bbps.example.test/mf-manifest.json",
        dmt: "https://dmt.example.test/mf-manifest.json",
        aeps: "https://aeps.example.test/mf-manifest.json",
        settlement: "https://settlement.example.test/mf-manifest.json",
        upi: "https://upi.example.test/mf-manifest.json",
        pg: "https://pg.example.test/mf-manifest.json",
        insurance: "https://insurance.example.test/mf-manifest.json",
        cms: "https://cms.example.test/mf-manifest.json",
        network: "https://network.example.test/mf-manifest.json",
        devices: "https://devices.example.test/mf-manifest.json",
        registration: "https://registration.example.test/mf-manifest.json",
      },
      flags: { mockApi: false },
    };
    writeFileSync(resolve(work, "public.json"), JSON.stringify(config));
    execFileSync(process.execPath, [
      "deploy/scripts/prepare-frontend.mjs",
      work,
      "shell",
      "r1",
      resolve(work, "public.json"),
    ]);
    assert.match(
      readFileSync(resolve(work, "index.html"), "utf8"),
      /src="\/releases\/shell\/r1\/main.js"/,
    );
    assert.match(
      readFileSync(resolve(work, "index.html"), "utf8"),
      /href="\/releases\/shell\/r1\/style.css"/,
    );
    assert.equal(JSON.parse(readFileSync(resolve(work, "config.json"))).releaseId, "r1");
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.dashboard,
      "https://dashboard.example.test/releases/dashboard/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.credit,
      "https://credit.example.test/releases/credit/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.recharge,
      "https://recharge.example.test/releases/recharge/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.bbps,
      "https://bbps.example.test/releases/bbps/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.dmt,
      "https://dmt.example.test/releases/dmt/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.aeps,
      "https://aeps.example.test/releases/aeps/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.settlement,
      "https://settlement.example.test/releases/settlement/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.upi,
      "https://upi.example.test/releases/upi/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.pg,
      "https://pg.example.test/releases/pg/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.insurance,
      "https://insurance.example.test/releases/insurance/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.cms,
      "https://cms.example.test/releases/cms/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.network,
      "https://network.example.test/releases/network/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.devices,
      "https://devices.example.test/releases/devices/r1/mf-manifest.json",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(work, "config.json"))).remotes.registration,
      "https://registration.example.test/releases/registration/r1/mf-manifest.json",
    );
    config.flags.mockApi = true;
    writeFileSync(resolve(work, "public.json"), JSON.stringify(config));
    assert.throws(() =>
      execFileSync(
        process.execPath,
        ["deploy/scripts/prepare-frontend.mjs", work, "shell", "r2", resolve(work, "public.json")],
        { stdio: "pipe" },
      ),
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("remote HTML stays script-free and links to the validated portal origin", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-remote-page-"));
  const html = resolve(work, "index.html");
  const publicConfig = resolve(work, "public.json");
  const portal = "https://portal.v2.localhost:8443";
  const prepare = (portalOrigin) => {
    const env = { ...process.env };
    if (portalOrigin === undefined) delete env.PORTAL_ORIGIN;
    else env.PORTAL_ORIGIN = portalOrigin;
    execFileSync(
      process.execPath,
      ["deploy/scripts/prepare-frontend.mjs", work, "dashboard", "r1", publicConfig],
      { env, stdio: "pipe" },
    );
  };
  try {
    const template = read("../../packages/config/remote-direct.html");
    writeFileSync(html, template);
    const config = {
      apiUrl: "https://api.v2.localhost:8443",
      remotes: { dashboard: "https://dashboard.v2.localhost:8443/mf-manifest.json" },
    };
    writeFileSync(publicConfig, JSON.stringify(config));
    for (const invalid of [
      undefined,
      "not a URL",
      "http://portal.example.test",
      "https://portal.example.test/login",
      "https://user@portal.example.test",
    ])
      assert.throws(() => prepare(invalid), /PORTAL_ORIGIN must be an HTTPS origin/);

    writeFileSync(
      publicConfig,
      JSON.stringify({ ...config, remotes: { dashboard: `${portal}/mf-manifest.json` } }),
    );
    assert.throws(() => prepare(portal), /Remotes must use their own origins/);
    assert.equal(readFileSync(html, "utf8"), template);

    writeFileSync(publicConfig, JSON.stringify(config));
    prepare(portal);
    const page = readFileSync(html, "utf8");
    assert.doesNotMatch(page, /<script\b|__PORTAL_ORIGIN__/i);
    assert.ok(page.includes(`href="${portal}">Go to the agent portal</a>`));
    assert.match(page, /href="\/releases\/dashboard\/r1\/remote-direct\.css"/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
test("dry runs require no SSH connection, build or secrets decryption", () => {
  for (const script of ["deploy-frontend.sh", "deploy-bff.sh"]) {
    const output = execFileSync("bash", [`deploy/scripts/${script}`, "--dry-run"], {
      env: {
        ...process.env,
        DEPLOY_HOST: "deploy@example.test",
        RELEASE: "r1",
        FRONTEND_CONFIG: "/nonexistent/public.json",
        PORTAL_ORIGIN: "https://portal.example.test",
        BFF_SECRETS: "/nonexistent/bff.env.enc",
        MIGRATOR_SECRETS: "/nonexistent/migrator.env.enc",
        DEPLOY_ENV: "test",
        SIM_SECRETS: "/nonexistent/simulator.env.enc",
        SIM_MIGRATOR_SECRETS: "/nonexistent/sim-migrator.env.enc",
      },
      encoding: "utf8",
    });
    assert.match(output, /DRY RUN/);
    assert.match(output, /rsync/);
  }
});

test("BFF production package loads outside the workspace with only internal relative links", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-bff-"));
  try {
    execFileSync(process.execPath, ["deploy/scripts/package-bff.mjs", work], { stdio: "pipe" });
    for (const artifact of [
      "dist/simulator.js",
      "drizzle-sim/meta/_journal.json",
      ".env.simulator.example",
    ]) {
      assert.ok(readFileSync(resolve(work, artifact)).length > 0, artifact);
    }
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import { createRequire } from 'node:module';
      import { readFileSync, readdirSync, lstatSync, realpathSync, readlinkSync } from 'node:fs';
      import { resolve, isAbsolute } from 'node:path';
      const root = process.cwd();
      const require = createRequire(root + '/package.json');
      for (const name of Object.keys(JSON.parse(readFileSync('package.json')).dependencies)) {
        require.resolve(name === '@rd/server-kit' ? '@rd/server-kit/password' : name);
      }
      await import(root + '/dist/app.js');
      function walk(dir) {
        for (const name of readdirSync(dir)) {
          const path = resolve(dir, name);
          const stat = lstatSync(path);
          if (stat.isSymbolicLink()) {
            if (isAbsolute(readlinkSync(path)) || !realpathSync(path).startsWith(root + '/')) throw new Error('External package link');
          } else if (stat.isDirectory()) walk(path);
        }
      }
      walk(root);
    `,
      ],
      { cwd: work, stdio: "pipe" },
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("simulator service and reviewed database grants are isolated", () => {
  const unit = readFileSync("deploy/systemd/core-sim.service", "utf8");
  for (const setting of [
    "User=core-sim",
    "Group=core-sim",
    "EnvironmentFile=/etc/rudra-bff/core-sim.env",
    "SIM_HOST=127.0.0.1",
    "SIM_PORT=3201",
    "NoNewPrivileges=true",
    "ProtectSystem=strict",
    "ProtectHome=true",
    "dist/simulator.js",
  ])
    assert.ok(unit.includes(setting), setting);
  const grants = readFileSync("deploy/sql/sim-grants.sql", "utf8");
  assert.match(grants, /GRANT SELECT, INSERT, UPDATE, DELETE/);
  assert.match(grants, /GRANT USAGE ON SEQUENCE/);
  assert.doesNotMatch(grants, /GRANT (?:ALL|TRUNCATE|CREATE)/);
});

test("server deployment dry run gates simulator on deployment environment", () => {
  const env = {
    ...process.env,
    DEPLOY_HOST: "deploy@example.test",
    RELEASE: "r1",
    BFF_SECRETS: "bff.enc",
    MIGRATOR_SECRETS: "migrator.enc",
    SIM_SECRETS: "sim.enc",
    SIM_MIGRATOR_SECRETS: "sim-migrator.enc",
  };
  const run = (target) =>
    execFileSync("bash", ["deploy/scripts/deploy-bff.sh", "--dry-run"], {
      env: { ...env, DEPLOY_ENV: target },
      encoding: "utf8",
    });
  assert.match(run("test"), /restart core-sim before BFF/);
  assert.doesNotMatch(
    run("production"),
    /simulator\.env\.enc|sim-migrator\.env\.enc|restart core-sim/,
  );
});

test("back-office grants isolate staff credentials and preserve append-only audit", () => {
  const portal = readFileSync("deploy/sql/runtime-grants.sql", "utf8");
  const admin = readFileSync("deploy/sql/admin-runtime-grants.sql", "utf8");
  assert.match(portal, /GRANT USAGE ON SCHEMA admin TO app;/);
  assert.deepEqual(portal.match(/^GRANT .*admin\..* TO app;$/gm), [
    "GRANT SELECT ON admin.banners, admin.notices TO app;",
    "GRANT SELECT ON admin.downloads TO app;",
    // Sales sign-in reads a role's permissions; staff accounts stay out of reach.
    "GRANT SELECT ON admin.backoffice_roles, admin.backoffice_role_responsibilities, admin.backoffice_responsibilities, admin.backoffice_responsibility_permissions TO app;",
  ]);
  assert.doesNotMatch(portal, /admin\.backoffice_users/);
  assert.match(admin, /GRANT USAGE ON SCHEMA admin TO admin_app;/);
  assert.match(
    admin,
    /GRANT SELECT, INSERT, UPDATE ON admin\.backoffice_users, admin\.banners, admin\.notices TO admin_app;/,
  );
  assert.match(
    admin,
    /REVOKE DELETE ON admin\.backoffice_users, admin\.banners, admin\.notices, admin\.downloads, public\.service_incidents FROM admin_app;/,
  );
  assert.match(admin, /GRANT SELECT, INSERT ON public\.audit_log TO admin_app;/);
  assert.match(admin, /GRANT SELECT, INSERT, UPDATE ON public\.agents TO admin_app;/);
  assert.doesNotMatch(admin, /\b(?:ALL|TRUNCATE|CREATE)\b/i);
  assert.doesNotMatch(admin, /test_agents/);
  for (const file of [
    "deploy/local/fixtures.sh",
    "deploy/local/activate.sh",
    "deploy/RUNBOOK.md",
  ]) {
    assert.match(readFileSync(file, "utf8"), /admin-runtime-grants\.sql/);
  }
});

test("the BFF heap cap stays above the heap limit of its load guard", () => {
  const limit = Number(
    readFileSync("bff/src/platform/config.ts", "utf8")
      .match(/MAX_HEAP_USED_BYTES: positiveInt\(([\d_]+)\)/)[1]
      .replaceAll("_", ""),
  );
  for (const file of ["deploy/systemd/bff@.service", "deploy/local/launchd/run.sh"]) {
    const cap = readFileSync(file, "utf8").match(/--max-old-space-size=(\d+) .*dist\/server\.js/);
    assert.ok(Number(cap?.[1]) * 1024 * 1024 > limit, file);
  }
});

test("credit runtime grants keep account management and decision processing separate", () => {
  const creditGrants = (file) => readFileSync(file, "utf8").match(/^GRANT .*public\.credit_.*;$/gm);
  assert.deepEqual(creditGrants("deploy/sql/runtime-grants.sql"), [
    "GRANT SELECT ON public.credit_accounts TO app;",
    "GRANT SELECT, INSERT, UPDATE ON public.credit_requests, public.credit_decisions TO app;",
    "GRANT SELECT, INSERT ON public.credit_slips TO app;",
    "GRANT SELECT, INSERT ON public.settlement_slips, public.credit_edits TO app;",
    "GRANT UPDATE (status, error_code, processed_at) ON public.credit_edits TO app;",
    "GRANT UPDATE (expired_at) ON public.credit_slips TO app;",
  ]);
  assert.deepEqual(creditGrants("deploy/sql/admin-runtime-grants.sql"), [
    "GRANT SELECT, INSERT, UPDATE ON public.credit_accounts TO admin_app;",
    "GRANT SELECT ON public.credit_requests, public.credit_slips TO admin_app;",
    "GRANT SELECT, INSERT ON public.credit_decisions TO admin_app;",
  ]);
});

test("onboarding request context grants allow retention updates without DELETE", () => {
  const portal = readFileSync("deploy/sql/runtime-grants.sql", "utf8");
  assert.deepEqual(portal.match(/^GRANT .*\bpublic\.onboarding_request_context\b.* TO app;$/gm), [
    "GRANT SELECT, INSERT ON public.onboarding_request_context TO app;",
    "GRANT UPDATE (status, status_changed_at) ON public.onboarding_request_context TO app;",
  ]);
});

test("admin sites are isolated from portal assets and expose only the loopback API", () => {
  const web = read("../nginx/admin.conf");
  assert.match(web, /default-src 'self'; connect-src 'self' https:\/\/\$\{ADMIN_API_DOMAIN\}/);
  assert.match(web, /frame-ancestors 'none'/);
  assert.match(web, /include .*\/hsts\.conf;/);
  assert.match(web, /X-Content-Type-Options nosniff always;/);
  assert.match(web, /default no-store;/);
  assert.match(web, /max-age=31536000, immutable/);
  assert.match(web, /try_files \$uri \/index\.html;/);
  assert.doesNotMatch(web, /\/remotes\/|mf-manifest|remoteEntry|\/portal\/shell|\balias\b/);
  const api = read("../nginx/admin-api.conf");
  const proxy = read("../nginx/snippets/admin-api-proxy.conf");
  assert.match(proxy, /proxy_pass http:\/\/127\.0\.0\.1:3301;/);
  assert.match(api, /location = \/kyc\/cases\/v1\/profile \{\s+client_max_body_size 14m;/);
  assert.match(api, /location = \/metrics \{ deny all; \}/);
  assert.match(api, /client_max_body_size 1m;/);
  const launchd = read("../local/launchd/admin-api.plist.tmpl");
  const unit = read("../systemd/admin-api.service");
  assert.match(launchd, /<string>@WRAPPER@<\/string><string>admin-api<\/string>/);
  assert.match(unit, /EnvironmentFile=\/etc\/rudra-admin\/admin-api\.env/);
  assert.match(unit, /ProtectSystem=strict/);
  for (const template of [web, api, launchd, unit])
    assert.doesNotMatch(
      template,
      /(?:DATABASE_URL|REDIS_URL|IDENTITY_PEPPER_V[12]|ADMIN_(?:FIXTURE_PASSWORD|SESSION_PEPPER))\s*=/,
    );
});

test("admin API packaging includes the compiled fixture tool and production dependencies", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-admin-"));
  try {
    execFileSync(process.execPath, ["deploy/scripts/package-bff.mjs", work, "admin/api"], {
      stdio: "pipe",
    });
    assert.ok(readFileSync(resolve(work, "dist/tools/fixtures.js")).length > 0);
    assert.equal(
      readdirSync(work).some((name) => /^(migrate\.mjs|drizzle|\.env)/.test(name)),
      false,
    );
    execFileSync(process.execPath, ["--input-type=module", "-e", "await import('./dist/app.js')"], {
      cwd: work,
      stdio: "pipe",
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("tables created by migrations have a runtime grant or a documented exemption", () => {
  const identifier = '(?:"[^"]+"|[a-z_][a-z_0-9]*)';
  const table = `${identifier}(?:\\s*\\.\\s*${identifier})?`;
  const create = new RegExp(
    `\\bCREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(${table})\\s*(?=\\(|PARTITION\\s+OF)`,
    "gi",
  );
  const normalize = (name) => {
    const qualified = name.replaceAll('"', "").replace(/\s/g, "").toLowerCase();
    return qualified.includes(".") ? qualified : `public.${qualified}`;
  };
  const uncomment = (sql) => sql.replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g, "");
  assert.match(
    read("../sql/runtime-grants.sql"),
    /REVOKE DELETE ON public\.credit_slips, public\.dmt_beneficiary_accounts, public\.onboarding_documents FROM app;/,
    "Replaced records are marked removed, never deleted",
  );
  const exemptions = new Map([
    ["public.agent_2fa", "Historical table dropped in 0008"],
    ["public.audit_log_default", "Runtime inserts through the partitioned audit_log parent"],
    ["public.test_agents", "Test deployments apply their own fixture-registry grant"],
  ]);
  // The audit partition routines build names dynamically and grant access through audit_log.
  for (const [directory, grantFiles] of [
    ["drizzle-sim", ["sim-grants.sql"]],
    ["drizzle", ["runtime-grants.sql", "admin-runtime-grants.sql"]],
  ]) {
    const granted = new Set(
      grantFiles.flatMap((file) =>
        [
          ...uncomment(read(`../sql/${file}`)).matchAll(
            /\bGRANT\b[^;]*?\bON\s+(?:TABLE\s+)?([^;]*?)\s+TO\b/gi,
          ),
        ].flatMap(([, names]) =>
          names
            .split(",")
            .map((name) => name.trim())
            .filter((name) => new RegExp(`^${table}$`, "i").test(name))
            .map(normalize),
        ),
      ),
    );
    const migrations = new URL(`../../bff/${directory}/`, import.meta.url);
    const missing = readdirSync(migrations)
      .filter((file) => file.endsWith(".sql"))
      .flatMap((file) =>
        [...uncomment(readFileSync(new URL(file, migrations), "utf8")).matchAll(create)]
          .map(([, name]) => normalize(name))
          .filter(
            (name) => !granted.has(name) && !(directory === "drizzle" && exemptions.has(name)),
          )
          .map((name) => `${file} creates ${name}`),
      );
    assert.deepEqual(missing, [], `Missing runtime table grants in ${grantFiles.join(", ")}`);
  }
});

test("frontend releases fail on secret-looking content without printing it", () => {
  const work = mkdtempSync(resolve(tmpdir(), "deploy-secret-scan-"));
  const scan = () =>
    execFileSync(process.execPath, ["deploy/scripts/scan-frontend-secrets.mjs", work], {
      stdio: "pipe",
    });
  try {
    writeFileSync(resolve(work, "main.js"), 'console.log("clean bundle")');
    scan();
    const fakeKey = ["-----BEGIN", "PRIVATE KEY-----"].join(" ") + "\nnot-a-real-key";
    for (const leak of [
      fakeKey,
      "const k='AIza" + "x".repeat(35) + "'",
      "process.env.DATA_KEY_V1",
    ]) {
      writeFileSync(resolve(work, "leak.js"), leak);
      assert.throws(scan, (error) => {
        const output = String(error.stderr);
        assert.match(output, /possible secrets: .* in leak\.js/);
        assert.doesNotMatch(output, /not-a-real-key|x{35}/);
        return true;
      });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("nginx API path literals match real operations in committed OpenAPI contracts", () => {
  const bffPaths = Object.keys(JSON.parse(read("../../contracts/bff-api/openapi.json")).paths);
  const adminPaths = Object.keys(JSON.parse(read("../../contracts/admin-api/openapi.json")).paths);
  const bffPathSet = new Set(bffPaths);
  const adminPathSet = new Set(adminPaths);
  const ignored = new Set(["/", "/metrics"]);

  const checkLocations = (text, pathSet, allPaths, label) => {
    for (const [, op, path] of text.matchAll(/location\s+(=|\^~)\s+(\S+)\s*\{/g)) {
      if (ignored.has(path) || path.startsWith("/.well-known/")) continue;
      if (op === "=") {
        assert.ok(
          pathSet.has(path),
          `${label}: exact nginx location ${path} is not a real OpenAPI operation`,
        );
      } else {
        assert.ok(
          allPaths.some((p) => p === path || p.startsWith(path.endsWith("/") ? path : path + "/")),
          `${label}: prefix nginx location ${path} matches no OpenAPI operation`,
        );
      }
    }
  };

  checkLocations(read("../nginx/sales.conf"), bffPathSet, bffPaths, "deploy/nginx/sales.conf");
  checkLocations(read("../nginx/api.conf"), bffPathSet, bffPaths, "deploy/nginx/api.conf");
  checkLocations(
    read("../nginx/admin-api.conf"),
    adminPathSet,
    adminPaths,
    "deploy/nginx/admin-api.conf",
  );
  const sandbox = read("../sandbox/web-entrypoint.sh");
  const apiBlock = /listen \$\{API_PORT\};([\s\S]*?)^\}/m.exec(sandbox)?.[1] ?? "";
  const adminApiBlock = /listen \$\{ADMIN_API_PORT\};([\s\S]*?)^\}/m.exec(sandbox)?.[1] ?? "";
  const salesBlock = /listen \$\{SALES_PORT\};([\s\S]*?)^\}/m.exec(sandbox)?.[1] ?? "";
  checkLocations(salesBlock, bffPathSet, bffPaths, "deploy/sandbox/web-entrypoint.sh (Sales)");
  checkLocations(apiBlock, bffPathSet, bffPaths, "deploy/sandbox/web-entrypoint.sh (API)");
  checkLocations(
    adminApiBlock,
    adminPathSet,
    adminPaths,
    "deploy/sandbox/web-entrypoint.sh (ADMIN_API)",
  );
});
