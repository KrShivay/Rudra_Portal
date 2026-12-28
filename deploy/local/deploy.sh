#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ ${DEPLOY_ENV:-test} != production ]] || { echo 'Local simulator forbidden in production' >&2; exit 2; }
PATH="$(dirname "$NODE_BIN"):$PATH"
export PATH
# RUNBOOK Deploy: build and stage unique releases, remote before shell.
RELEASE=${RELEASE:-$(date -u +%Y%m%dT%H%M%SZ)}
[[ $RELEASE =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && $RELEASE != current && $RELEASE != previous ]] || { echo 'Invalid RELEASE' >&2; exit 2; }
cd "$ROOT"
for path in "$SRV/bff/$RELEASE" "$SRV/portal/dashboard/$RELEASE" "$SRV/portal/credit/$RELEASE" "$SRV/portal/recharge/$RELEASE" "$SRV/portal/bbps/$RELEASE" "$SRV/portal/dmt/$RELEASE" "$SRV/portal/aeps/$RELEASE" "$SRV/portal/settlement/$RELEASE" "$SRV/portal/upi/$RELEASE" "$SRV/portal/pg/$RELEASE" "$SRV/portal/insurance/$RELEASE" "$SRV/portal/cms/$RELEASE" "$SRV/portal/network/$RELEASE" "$SRV/portal/devices/$RELEASE" "$SRV/portal/registration/$RELEASE" "$SRV/portal/shell/$RELEASE" "$SRV/admin-api/$RELEASE" "$SRV/admin/web/$RELEASE" "$SRV/kyc/web/$RELEASE" "$SRV/sales/web/$RELEASE"; do
    [[ ! -e $path && ! -L $path ]] || { echo "Release already exists: $path" >&2; exit 1; }
done
run pnpm sbom:release
run pnpm --filter @rd/bff build
run mkdir -p "$SRV/bff"
run mkdir "$SRV/bff/$RELEASE"
run "$NODE_BIN" deploy/scripts/package-bff.mjs "$SRV/bff/$RELEASE"
run cp release/sbom/bff.cdx.json "$SRV/bff/$RELEASE/"
run pnpm frontend:build
export PORTAL_ORIGIN
if $DRY_RUN; then
    echo 'DRY RUN: generate public config.json with API, dashboard, credit, recharge, BBPS and DMT origins'
    config=/tmp/rudra-public-config.json
else
    config=$(mktemp "${TMPDIR:-/tmp}/rudra-public.XXXXXX")
    trap 'rm -f -- "$config"' EXIT
    API_ORIGIN=$API_ORIGIN DASHBOARD_ORIGIN=$DASHBOARD_ORIGIN CREDIT_ORIGIN=$CREDIT_ORIGIN RECHARGE_ORIGIN=$RECHARGE_ORIGIN BBPS_ORIGIN=$BBPS_ORIGIN DMT_ORIGIN=$DMT_ORIGIN AEPS_ORIGIN=$AEPS_ORIGIN SETTLEMENT_ORIGIN=$SETTLEMENT_ORIGIN UPI_ORIGIN=$UPI_ORIGIN PG_ORIGIN=$PG_ORIGIN INSURANCE_ORIGIN=$INSURANCE_ORIGIN CMS_ORIGIN=$CMS_ORIGIN NETWORK_ORIGIN=$NETWORK_ORIGIN DEVICES_ORIGIN=$DEVICES_ORIGIN REGISTRATION_ORIGIN=$REGISTRATION_ORIGIN SENTRY_DSN=${SENTRY_DSN:-} SENTRY_ENVIRONMENT=${SENTRY_ENVIRONMENT:-} "$NODE_BIN" -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({apiUrl:process.env.API_ORIGIN,remotes:{dashboard:process.env.DASHBOARD_ORIGIN+"/mf-manifest.json",credit:process.env.CREDIT_ORIGIN+"/mf-manifest.json",recharge:process.env.RECHARGE_ORIGIN+"/mf-manifest.json",bbps:process.env.BBPS_ORIGIN+"/mf-manifest.json",dmt:process.env.DMT_ORIGIN+"/mf-manifest.json",aeps:process.env.AEPS_ORIGIN+"/mf-manifest.json",settlement:process.env.SETTLEMENT_ORIGIN+"/mf-manifest.json",upi:process.env.UPI_ORIGIN+"/mf-manifest.json",pg:process.env.PG_ORIGIN+"/mf-manifest.json",insurance:process.env.INSURANCE_ORIGIN+"/mf-manifest.json",cms:process.env.CMS_ORIGIN+"/mf-manifest.json",network:process.env.NETWORK_ORIGIN+"/mf-manifest.json",devices:process.env.DEVICES_ORIGIN+"/mf-manifest.json",registration:process.env.REGISTRATION_ORIGIN+"/mf-manifest.json"},flags:{},sentryDsn:process.env.SENTRY_DSN,sentryEnvironment:process.env.SENTRY_ENVIRONMENT}))' "$config"
fi
for app in dashboard credit recharge bbps dmt aeps settlement upi pg insurance cms network devices registration shell; do
    run mkdir -p "$SRV/portal/$app"
    run mkdir "$SRV/portal/$app/$RELEASE"
    run cp -R "apps/$app/dist/." "$SRV/portal/$app/$RELEASE/"
    run mkdir -p "$SRV/sbom/$app"
    run cp "release/sbom/$app.cdx.json" "$SRV/sbom/$app/$RELEASE.cdx.json"
    run "$NODE_BIN" deploy/scripts/prepare-frontend.mjs "$SRV/portal/$app/$RELEASE" "$app" "$RELEASE" "$config" 'shell dashboard credit recharge bbps dmt aeps settlement upi pg insurance cms network devices registration'
done
run pnpm --filter @rd/admin-api build
run pnpm --filter @rd/admin-web build
run pnpm --filter @rd/kyc-web build
run pnpm --filter @rd/sales-web build
run mkdir -p "$SRV/admin-api" "$SRV/admin/web" "$SRV/kyc/web" "$SRV/sales/web"
run mkdir "$SRV/admin-api/$RELEASE" "$SRV/admin/web/$RELEASE" "$SRV/kyc/web/$RELEASE" "$SRV/sales/web/$RELEASE"
run "$NODE_BIN" deploy/scripts/package-bff.mjs "$SRV/admin-api/$RELEASE" admin/api
run cp release/sbom/admin-api.cdx.json "$SRV/admin-api/$RELEASE/"
run cp -R admin/web/dist/. "$SRV/admin/web/$RELEASE/"
run mkdir -p "$SRV/sbom/admin-web"
run cp release/sbom/admin-web.cdx.json "$SRV/sbom/admin-web/$RELEASE.cdx.json"
run "$NODE_BIN" -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({adminApiUrl: process.argv[2]}) + "\n")' "$SRV/admin/web/$RELEASE/config.json" "$ADMIN_API_ORIGIN"
run cp -R kyc/web/dist/. "$SRV/kyc/web/$RELEASE/"
run cp -R sales/web/dist/. "$SRV/sales/web/$RELEASE/"
run mkdir -p "$SRV/sbom/kyc-web" "$SRV/sbom/sales-web"
run cp release/sbom/kyc-web.cdx.json "$SRV/sbom/kyc-web/$RELEASE.cdx.json"
run pnpm sbom --sbom-format cyclonedx --prod --lockfile-only --filter @rd/sales-web --out "$SRV/sbom/sales-web/$RELEASE.cdx.json"
run "$NODE_BIN" -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({adminApiUrl: process.argv[2]}) + "\n")' "$SRV/kyc/web/$RELEASE/config.json" "$ADMIN_API_ORIGIN"
run "$NODE_BIN" -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({apiUrl: process.argv[2]}) + "\n")' "$SRV/sales/web/$RELEASE/config.json" "$SALES_ORIGIN"
run "$NODE_BIN" deploy/scripts/scan-frontend-secrets.mjs "$SRV/admin/web/$RELEASE" "$SRV/kyc/web/$RELEASE" "$SRV/sales/web/$RELEASE"
if $DRY_RUN; then RELEASE=$RELEASE bash deploy/local/activate.sh --dry-run; else RELEASE=$RELEASE bash deploy/local/activate.sh; fi
# Refresh test fixtures without a reset (nobody is signed out) so fixture changes reach this release.
if $DRY_RUN; then bash deploy/local/fixtures.sh --dry-run; elif [[ -f $TEST_AUTH_HOST_MARKER ]]; then bash deploy/local/fixtures.sh; fi
