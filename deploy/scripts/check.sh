#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
pnpm --filter @rd/bff build
pnpm --filter @rd/admin-api build
node --experimental-strip-types --test deploy/tests/*.test.mjs
missing() {
    if [[ ${CI:-} == true ]]; then echo "FAIL: $1 required in CI" >&2; exit 1; fi
    echo "SKIP: $1"
}
if command -v shellcheck >/dev/null; then
    shellcheck -x deploy/scripts/*.sh
    echo 'PASS: shellcheck'
else
    missing 'shellcheck is unavailable'
fi
if command -v systemd-analyze >/dev/null; then
    # Exec paths must exist: CI links /usr/bin/node to the setup-node binary.
    systemd-analyze verify deploy/systemd/*.service deploy/systemd/*.timer
    echo 'PASS: systemd-analyze verify'
else
    missing 'systemd-analyze is unavailable (requires Linux/systemd)'
fi
if ! command -v docker >/dev/null; then missing 'Docker is unavailable'; exit; fi
if ! docker info >/dev/null 2>&1; then missing 'Docker daemon is unavailable'; exit; fi
if [[ ${CI:-} == true ]]; then
    work=$(mktemp -d)
else
    # Colima shares the checkout, but not macOS /var/folders temporary paths.
    mkdir -p "$PWD/deploy/.tmp"
    work=$(mktemp -d "$PWD/deploy/.tmp/check.XXXXXX")
fi
trap 'rm -rf -- "$work"' EXIT
bash deploy/scripts/render-nginx.sh deploy/nginx/domains.env "$work/portal"
mkdir -p "$work/certs"
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=portal.example.test \
    -keyout "$work/certs/privkey.pem" -out "$work/certs/fullchain.pem" >/dev/null 2>&1
# Stub certs exist only in this temporary directory; no real keys are used.
docker run --rm \
    -v "$work/portal:/etc/nginx/portal:ro" \
    -v "$work/portal/portal.conf:/etc/nginx/conf.d/portal.conf:ro" \
    -v "$work/portal/dashboard.conf:/etc/nginx/conf.d/dashboard.conf:ro" \
    -v "$work/portal/recharge.conf:/etc/nginx/conf.d/recharge.conf:ro" \
    -v "$work/portal/bbps.conf:/etc/nginx/conf.d/bbps.conf:ro" \
    -v "$work/portal/dmt.conf:/etc/nginx/conf.d/dmt.conf:ro" \
    -v "$work/portal/aeps.conf:/etc/nginx/conf.d/aeps.conf:ro" \
    -v "$work/portal/settlement.conf:/etc/nginx/conf.d/settlement.conf:ro" \
    -v "$work/portal/upi.conf:/etc/nginx/conf.d/upi.conf:ro" \
    -v "$work/portal/pg.conf:/etc/nginx/conf.d/pg.conf:ro" \
    -v "$work/portal/insurance.conf:/etc/nginx/conf.d/insurance.conf:ro" \
    -v "$work/portal/cms.conf:/etc/nginx/conf.d/cms.conf:ro" \
    -v "$work/portal/network.conf:/etc/nginx/conf.d/network.conf:ro" \
    -v "$work/portal/devices.conf:/etc/nginx/conf.d/devices.conf:ro" \
    -v "$work/portal/registration.conf:/etc/nginx/conf.d/registration.conf:ro" \
    -v "$work/portal/credit.conf:/etc/nginx/conf.d/credit.conf:ro" \
    -v "$work/portal/api.conf:/etc/nginx/conf.d/api.conf:ro" \
    -v "$work/portal/admin.conf:/etc/nginx/conf.d/admin.conf:ro" \
    -v "$work/portal/admin-api.conf:/etc/nginx/conf.d/admin-api.conf:ro" \
    -v "$work/portal/kyc.conf:/etc/nginx/conf.d/kyc.conf:ro" \
    -v "$work/portal/sales.conf:/etc/nginx/conf.d/sales.conf:ro" \
    -v "$work/certs:/etc/letsencrypt/live/portal.example.test:ro" \
    nginx:stable nginx -t
echo 'PASS: nginx -t (nginx:stable, stub certificates)'
