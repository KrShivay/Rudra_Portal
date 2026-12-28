#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/scripts/common.sh
source "$(dirname "$0")/common.sh"
PUBLIC_ENV=${1:-$ROOT/deploy/nginx/domains.env}
OUTPUT=${2:?Usage: render-nginx.sh [--dry-run] domains.env output-directory}
if $DRY_RUN; then echo "DRY RUN: render nginx templates from $PUBLIC_ENV into $OUTPUT (BROTLI=${BROTLI:-0})"; exit; fi
# Trusted, public operator input only; never use a secrets file here.
set -a
# shellcheck disable=SC1090
source "$PUBLIC_ENV"
set +a
export NGINX_OUTPUT=$OUTPUT
cd "$ROOT"
node --input-type=module <<'JS'
import { readFileSync, mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { BlockList, isIP } from 'node:net';
import { resolve, dirname } from 'node:path';
const remotes = ['dashboard', 'credit', 'recharge', 'bbps', 'dmt', 'aeps', 'settlement', 'upi', 'pg', 'insurance', 'cms', 'network', 'devices', 'registration'].map(name => {
  const key = name.toUpperCase() + '_DOMAIN';
  const domain = process.env[key];
  if (!domain) throw new Error(`${key} is required to render the ${name} origin`);
  if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(domain)) throw new Error(`Invalid ${key}`);
  if (domain.toLowerCase() === process.env.PORTAL_DOMAIN?.toLowerCase())
    throw new Error(`${key} must differ from PORTAL_DOMAIN`);
  return { name, domain };
});
if (new Set(remotes.map(({ domain }) => domain.toLowerCase())).size !== remotes.length)
  throw new Error('Remote domains must differ from each other');
const keys = ['PORTAL_DOMAIN', 'API_DOMAIN', 'ADMIN_DOMAIN', 'ADMIN_API_DOMAIN', 'TLS_CERTIFICATE', 'TLS_CERTIFICATE_KEY'];
for (const key of ['ADMIN_DOMAIN', 'ADMIN_API_DOMAIN']) {
  if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(process.env[key] ?? '')) throw new Error(`Invalid ${key}`);
}
for (const key of keys) {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(process.env[key] ?? '')) throw new Error(`Invalid ${key}`);
}
const kycDomain = process.env.KYC_DOMAIN;
if (kycDomain && (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(kycDomain) ||
    [...keys.filter(key => key.endsWith('_DOMAIN')).map(key => process.env[key]), ...remotes.map(({ domain }) => domain)]
      .some(domain => domain.toLowerCase() === kycDomain.toLowerCase())))
  throw new Error('Invalid or duplicate KYC_DOMAIN');
if (kycDomain) keys.push('KYC_DOMAIN');
const salesDomain = process.env.SALES_DOMAIN;
if (salesDomain) {
  if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(salesDomain) ||
      [...keys.filter(key => key.endsWith('_DOMAIN')).map(key => process.env[key]), ...remotes.map(({ domain }) => domain)]
        .some(domain => domain.toLowerCase() === salesDomain.toLowerCase()))
    throw new Error('Invalid or duplicate SALES_DOMAIN');
  keys.push('SALES_DOMAIN');
}
const paths = {
  '/srv/rudra/sales/web': process.env.NGINX_SALES_RELEASE_ROOT || '/srv/rudra/sales/web',
  '/srv/rudra/kyc/web': process.env.NGINX_KYC_RELEASE_ROOT || '/srv/rudra/kyc/web',
  '/srv/rudra/admin/web': process.env.NGINX_ADMIN_RELEASE_ROOT || '/srv/rudra/admin/web',
  '/srv/rudra/portal': process.env.NGINX_RELEASE_ROOT || '/srv/rudra/portal',
  '/etc/nginx/portal': process.env.NGINX_INCLUDE_DIR || '/etc/nginx/portal',
};
for (const value of Object.values(paths)) {
  if (!/^\/[a-zA-Z0-9/_.-]+$/.test(value) || value.split('/').includes('..'))
    throw new Error('Invalid nginx path override');
}
const apiAccessLog = process.env.NGINX_API_ACCESS_LOG || '/var/log/nginx/access.log';
if (!/^\/[a-zA-Z0-9/_.-]+$/.test(apiAccessLog) || apiAccessLog.split('/').includes('..'))
  throw new Error('Invalid nginx access log path');
const httpListen = process.env.NGINX_HTTP_LISTEN || '80';
const httpsListen = process.env.NGINX_HTTPS_LISTEN || '443';
for (const value of [httpListen, httpsListen]) {
  if (!/^(?:127\.0\.0\.1:)?[0-9]{1,5}$/.test(value) ||
      Number(value.split(':').pop()) < 1 || Number(value.split(':').pop()) > 65535)
    throw new Error('Invalid nginx listen override');
}
const httpsPort = process.env.NGINX_HTTPS_PUBLIC_PORT || '';
if (httpsPort && (!/^[0-9]{1,5}$/.test(httpsPort) || Number(httpsPort) < 1 || Number(httpsPort) > 65535))
  throw new Error('Invalid nginx public HTTPS port');
const port = httpsPort ? `:${httpsPort}` : '';
const remoteOrigins = remotes.map(({ domain }) => `https://${domain}${port}`).join(' ');
const metricsListen = process.env.METRICS_LISTEN || '';
let metricsBody;
if (metricsListen) {
  const match = /^(?:\[([^\]]+)\]|([^:]+)):([0-9]{1,5})$/.exec(metricsListen);
  const address = match?.[1] || match?.[2] || '';
  const family = isIP(address);
  const privateAddresses = new BlockList();
  for (const [network, prefix] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['169.254.0.0', 16]])
    privateAddresses.addSubnet(network, prefix, 'ipv4');
  for (const [network, prefix] of [['fc00::', 7], ['fe80::', 10], ['::1', 128]])
    privateAddresses.addSubnet(network, prefix, 'ipv6');
  if (!match || !family || (family === 6) !== Boolean(match[1]) ||
      !privateAddresses.check(address, family === 4 ? 'ipv4' : 'ipv6') ||
      Number(match[3]) < 1 || Number(match[3]) > 65535)
    throw new Error('Invalid METRICS_LISTEN: use a private IP address and port');
  const allow = (process.env.METRICS_ALLOW || '').split(',').map(value => value.trim());
  if (allow.some(value => {
    const parts = value.split('/');
    const version = isIP(parts[0]);
    return !version || parts.length > 2 || (parts.length === 2 &&
      (!/^[0-9]+$/.test(parts[1]) || Number(parts[1]) < 1 || Number(parts[1]) > (version === 4 ? 32 : 128)));
  })) throw new Error('Invalid METRICS_ALLOW: supply IP addresses or CIDRs');
  const api = readFileSync(resolve('deploy/nginx/api.conf'), 'utf8');
  const upstream = /upstream bff\s*\{([^}]*)\}/.exec(api)?.[1] || '';
  const servers = [...upstream.matchAll(/^\s*server\s+127\.0\.0\.1:([0-9]+)\b/gm)].map(match => match[1]);
  if (!servers.length || servers.some(value => Number(value) < 1 || Number(value) > 65535) || new Set(servers).size !== servers.length)
    throw new Error('Invalid BFF upstream for metrics');
  metricsBody = readFileSync(resolve('deploy/nginx/metrics.conf'), 'utf8')
    .replace('${METRICS_LISTEN}', metricsListen)
    .replace('${METRICS_ALLOW}', allow.map(value => `    allow ${value};`).join('\n'))
    .replace('${METRICS_LOCATIONS}', servers.map(value =>
      `    location = /bff/${value}/metrics { proxy_pass http://127.0.0.1:${value}/metrics; }`).join('\n'));
}
for (const directory of ['', 'snippets']) {
  const files = readdirSync(resolve('deploy/nginx', directory))
    .filter(name => name.endsWith('.conf') && name !== 'metrics.conf')
    .map(name => ({ name, template: name }));
  if (!directory) files.push(...remotes.map(remote => ({
    name: remote.name + '.conf', template: 'remote.conf.template', remote,
  })));
  for (const { name, template, remote } of files) {
    if ((name === 'kyc.conf' && !kycDomain) || (name === 'sales.conf' && !salesDomain)) {
      rmSync(resolve(process.env.NGINX_OUTPUT, name), { force: true });
      continue;
    }
    let body = readFileSync(resolve('deploy/nginx', directory, template), 'utf8');
    for (const key of keys) body = body.replaceAll('${' + key + '}', process.env[key]);
    if (name === 'api.conf') body = body.replaceAll('${API_ACCESS_LOG}', apiAccessLog);
    if (remote)
      body = body.replaceAll('${REMOTE_NAME}', remote.name)
        .replaceAll('${REMOTE_DOMAIN}', remote.domain)
        .replaceAll('${PORTAL_ORIGIN}', `https://${process.env.PORTAL_DOMAIN}${port}`);
    for (const [original, value] of Object.entries(paths)) body = body.replaceAll(original, value);
    body = body.replaceAll('listen 80;', `listen ${httpListen};`)
      .replaceAll('listen 443 ssl;', `listen ${httpsListen} ssl;`);
    if (httpsPort) body = body.replaceAll('$request_uri;', `:${httpsPort}$request_uri;`);
    if (httpsPort && name === 'portal-headers.conf')
      body = body.replaceAll(`https://${process.env.API_DOMAIN} `, `https://${process.env.API_DOMAIN}:${httpsPort} `);
    if (httpsPort && (name === 'admin.conf' || name === 'kyc.conf'))
      body = body.replace(`https://${process.env.ADMIN_API_DOMAIN};`, `https://${process.env.ADMIN_API_DOMAIN}${port};`);
    if (name === 'portal-headers.conf')
      body = body.replace("script-src 'self';", `script-src 'self' ${remoteOrigins};`)
        .replace("connect-src 'self' ", `connect-src 'self' ${remoteOrigins} `);
    if (name === 'compression.conf' && process.env.BROTLI === '1') {
      body += '\nbrotli on;\nbrotli_types application/javascript application/json text/css image/svg+xml;\n';
    }
    const target = resolve(process.env.NGINX_OUTPUT, directory, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
  }
}
const metricsTarget = resolve(process.env.NGINX_OUTPUT, 'metrics.conf');
if (metricsBody) writeFileSync(metricsTarget, metricsBody);
else rmSync(metricsTarget, { force: true });
JS
