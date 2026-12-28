#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/scripts/common.sh
source "$(dirname "$0")/common.sh"
DEPLOY_ROOT=${DEPLOY_ROOT:-/srv/rudra/portal}
RELEASE=${RELEASE:-$(date -u +%Y%m%dT%H%M%SZ)}
KEEP_RELEASES=${KEEP_RELEASES:-5}
validate_target
: "${FRONTEND_CONFIG:?Set FRONTEND_CONFIG to an environment-specific public JSON file}"
: "${PORTAL_ORIGIN:?Set PORTAL_ORIGIN to the public HTTPS portal origin}"
export PORTAL_ORIGIN
# Current apps only; add newly implemented remotes explicitly.
APPS=${APPS:-dashboard credit recharge bbps dmt aeps settlement upi pg insurance cms network devices registration shell}
for app in $APPS; do
    [[ $app =~ ^[a-z][a-z0-9_]*$ && -f $ROOT/apps/$app/package.json ]] || { echo 'Invalid app' >&2; exit 2; }
done
# Activate remotes before the shell publishes URLs referring to their releases.
app_order=()
has_shell=false
for app in $APPS; do
    if [[ $app == shell ]]; then has_shell=true; else app_order+=("$app"); fi
done
if $has_shell; then app_order+=(shell); fi
cd "$ROOT"
run pnpm sbom:release
run pnpm frontend:build
for app in "${app_order[@]}"; do
    if $DRY_RUN; then
        echo "DRY RUN: stage $app, pin HTML assets to /releases/$app/$RELEASE/ and write config.json from $FRONTEND_CONFIG"
    else
        stage=$(mktemp -d)
        trap 'rm -rf -- "$stage"' EXIT
        cp -R "apps/$app/dist/." "$stage/"
        node deploy/scripts/prepare-frontend.mjs "$stage" "$app" "$RELEASE" "$FRONTEND_CONFIG" "$APPS"
    fi
    run ssh "$DEPLOY_HOST" "test ! -e '$DEPLOY_ROOT/$app/$RELEASE' && mkdir -p '$DEPLOY_ROOT/$app/$RELEASE'"
    run rsync -a --chmod=D755,F644 "${stage:-apps/$app/dist}/" "$DEPLOY_HOST:$DEPLOY_ROOT/$app/$RELEASE/"
    # Switch only after the entire release has arrived. Never overwrite releases.
    run ssh "$DEPLOY_HOST" bash -s -- "$DEPLOY_ROOT/$app" "$RELEASE" "$KEEP_RELEASES" < deploy/scripts/activate-frontend.sh
    if ! $DRY_RUN; then rm -rf -- "$stage"; trap - EXIT; fi
done
