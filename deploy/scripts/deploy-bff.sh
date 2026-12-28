#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/scripts/common.sh
source "$(dirname "$0")/common.sh"
DEPLOY_ROOT=${DEPLOY_ROOT:-/srv/rudra/bff}
RELEASE=${RELEASE:-$(date -u +%Y%m%dT%H%M%SZ)}
KEEP_RELEASES=${KEEP_RELEASES:-5}
validate_target
: "${BFF_SECRETS:?Set BFF_SECRETS to deploy/secrets/<env>.env.enc}"
: "${MIGRATOR_SECRETS:?Set MIGRATOR_SECRETS to a separate migrator .env.enc file}"
DEPLOY_ENV=${DEPLOY_ENV:?Set DEPLOY_ENV to test or production}
[[ $DEPLOY_ENV == test || $DEPLOY_ENV == production ]] || { echo 'Invalid DEPLOY_ENV' >&2; exit 2; }
if [[ $DEPLOY_ENV != production ]]; then
    : "${SIM_SECRETS:?Set SIM_SECRETS to the encrypted simulator runtime env}"
    : "${SIM_MIGRATOR_SECRETS:?Set SIM_MIGRATOR_SECRETS to the encrypted simulator migrator env}"
fi
BFF_PORTS=${BFF_PORTS:-3001 3002}
[[ $BFF_PORTS =~ ^[0-9]+[[:space:]][0-9]+$ ]] || { echo 'Specify exactly two ports' >&2; exit 2; }
for port in $BFF_PORTS; do (( port > 1024 && port < 65536 )) || exit 2; done
cd "$ROOT"
run pnpm sbom:release
run pnpm --filter @rd/bff build
if $DRY_RUN; then
    echo "DRY RUN: package installed production dependencies, dist, drizzle, drizzle-sim, simulator env example and migrate.mjs into a temporary release"
else
    stage=$(mktemp -d)
    trap 'rm -rf -- "$stage"' EXIT
    node deploy/scripts/package-bff.mjs "$stage/package"
    cp release/sbom/bff.cdx.json "$stage/package/"
fi
run ssh "$DEPLOY_HOST" "test ! -e '$DEPLOY_ROOT/$RELEASE' && mkdir -p '$DEPLOY_ROOT/$RELEASE'"
run rsync -a --include='.env.simulator.example' --exclude='.env*' --exclude='*.env' --exclude='*.env.*' --chmod=D755,F644 "${stage:-bff}/package/" "$DEPLOY_HOST:$DEPLOY_ROOT/$RELEASE/"
run rsync -a "$BFF_SECRETS" "$DEPLOY_HOST:$DEPLOY_ROOT/$RELEASE/bff.env.enc"
run rsync -a "$MIGRATOR_SECRETS" "$DEPLOY_HOST:$DEPLOY_ROOT/$RELEASE/migrator.env.enc"
if [[ $DEPLOY_ENV != production ]]; then
    run rsync -a "$SIM_SECRETS" "$DEPLOY_HOST:$DEPLOY_ROOT/$RELEASE/simulator.env.enc"
    run rsync -a "$SIM_MIGRATOR_SECRETS" "$DEPLOY_HOST:$DEPLOY_ROOT/$RELEASE/sim-migrator.env.enc"
    run rsync -a deploy/sql/sim-grants.sql "$DEPLOY_HOST:$DEPLOY_ROOT/$RELEASE/sim-grants.sql"
    if $DRY_RUN; then echo 'DRY RUN: migrate coresim, apply grants and restart core-sim before BFF readiness'; fi
fi
if $DRY_RUN; then
    echo "DRY RUN: remote sudo activation: sops decrypt to root:root 600; validate production config; migrate with separate role; switch current; restart/readiness-gate ports $BFF_PORTS one at a time; restart worker; rollback code/env on failure (SQL remains forward-only)"
fi
run ssh "$DEPLOY_HOST" "sudo bash -s -- '$DEPLOY_ROOT' '$RELEASE' '$BFF_PORTS' '$DEPLOY_ENV'" < deploy/scripts/activate-bff.sh
