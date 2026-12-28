#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ ${DEPLOY_ENV:-test} != production ]] || { echo 'Local simulator forbidden in production' >&2; exit 2; }
PATH="$(dirname "$NODE_BIN"):$PATH"
export PATH
# RUNBOOK Deploy and Rollback: migrations are forward-only.
mode=${1:-deploy}
[[ $mode == deploy || $mode == --rollback ]] || { echo 'Usage: activate.sh [--dry-run] [--rollback]' >&2; exit 2; }
RELEASE=${RELEASE:-}
if [[ $mode == deploy ]]; then
    [[ $RELEASE =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && $RELEASE != current && $RELEASE != previous ]] || { echo 'Set a valid RELEASE' >&2; exit 2; }
fi
[[ $BFF_PORTS == '3001 3002' ]] || { echo 'nginx upstream currently requires BFF_PORTS="3001 3002"' >&2; exit 2; }
[[ $KEEP_RELEASES =~ ^[1-9][0-9]*$ ]] || { echo 'KEEP_RELEASES must be positive' >&2; exit 2; }
for value in "$PORTAL_DOMAIN" "$API_DOMAIN" "$DASHBOARD_DOMAIN" "$CREDIT_DOMAIN" "$RECHARGE_DOMAIN" "$BBPS_DOMAIN" "$DMT_DOMAIN" "$AEPS_DOMAIN" "$SETTLEMENT_DOMAIN" "$UPI_DOMAIN" "$PG_DOMAIN" "$INSURANCE_DOMAIN" "$CMS_DOMAIN" "$NETWORK_DOMAIN" "$DEVICES_DOMAIN" "$REGISTRATION_DOMAIN" "$ADMIN_DOMAIN" "$ADMIN_API_DOMAIN" "$KYC_DOMAIN" "$SALES_DOMAIN"; do
    [[ $value =~ ^[a-zA-Z0-9.-]+$ ]] || { echo 'Invalid domain' >&2; exit 2; }
done
for value in "$HTTP_PORT" "$HTTPS_PORT"; do
    if [[ ! $value =~ ^[0-9]{1,5}$ ]] || (( 10#$value < 1 || 10#$value > 65535 )); then echo 'Invalid nginx port' >&2; exit 2; fi
done
base=$SRV/bff
envdir=$ETC/rudra-bff
admin_api=$SRV/admin-api
admin_web=$SRV/admin/web
kyc_web=$SRV/kyc/web
sales_web=$SRV/sales/web
admin_envdir=$ETC/rudra-admin
lock=$LOCAL_ROOT/.release-lock
uid=$(id -u)
if $DRY_RUN; then
    run mkdir -p "$lock"
    echo "DRY RUN: $mode: decrypt and validate env, migrate bff and coresim, switch releases; bootstrap core-sim before bff, gate $BFF_PORTS and admin API $ADMIN_API_PORT, render and test nginx; restore previous state on failure"
    run "$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf -t
    exit 0
fi
umask 077
mkdir -p "$LOCAL_ROOT" "$base" "$envdir" "$admin_api" "$admin_web" "$kyc_web" "$sales_web" "$admin_envdir" "$LOG_DIR" "$LAUNCH_AGENTS" "$NGINX_DIR/logs" "$NGINX_DIR/tmp" "$SRV/portal/dashboard" "$SRV/portal/credit" "$SRV/portal/recharge" "$SRV/portal/bbps" "$SRV/portal/dmt" "$SRV/portal/aeps" "$SRV/portal/settlement" "$SRV/portal/upi" "$SRV/portal/pg" "$SRV/portal/insurance" "$SRV/portal/cms" "$SRV/portal/network" "$SRV/portal/devices" "$SRV/portal/registration" "$SRV/portal/shell"
chmod 700 "$envdir" "$admin_envdir"
mkdir "$lock" 2>/dev/null || { echo "Deployment locked: $lock" >&2; exit 1; }
work=$(mktemp -d "$LOCAL_ROOT/.activation.XXXXXX")
runtime=$LOCAL_ROOT/runtime
old_bff=$(readlink "$base/current" || true)
old_dashboard=$(readlink "$SRV/portal/dashboard/current" || true)
old_credit=$(readlink "$SRV/portal/credit/current" || true)
old_recharge=$(readlink "$SRV/portal/recharge/current" || true)
old_bbps=$(readlink "$SRV/portal/bbps/current" || true)
old_dmt=$(readlink "$SRV/portal/dmt/current" || true)
old_aeps=$(readlink "$SRV/portal/aeps/current" || true)
old_settlement=$(readlink "$SRV/portal/settlement/current" || true)
old_upi=$(readlink "$SRV/portal/upi/current" || true)
old_pg=$(readlink "$SRV/portal/pg/current" || true)
old_insurance=$(readlink "$SRV/portal/insurance/current" || true)
old_cms=$(readlink "$SRV/portal/cms/current" || true)
old_network=$(readlink "$SRV/portal/network/current" || true)
old_devices=$(readlink "$SRV/portal/devices/current" || true)
old_registration=$(readlink "$SRV/portal/registration/current" || true)
old_shell=$(readlink "$SRV/portal/shell/current" || true)
previous_bff=$(readlink "$base/previous" || true)
previous_dashboard=$(readlink "$SRV/portal/dashboard/previous" || true)
previous_credit=$(readlink "$SRV/portal/credit/previous" || true)
previous_recharge=$(readlink "$SRV/portal/recharge/previous" || true)
previous_bbps=$(readlink "$SRV/portal/bbps/previous" || true)
previous_dmt=$(readlink "$SRV/portal/dmt/previous" || true)
previous_aeps=$(readlink "$SRV/portal/aeps/previous" || true)
previous_settlement=$(readlink "$SRV/portal/settlement/previous" || true)
previous_upi=$(readlink "$SRV/portal/upi/previous" || true)
previous_pg=$(readlink "$SRV/portal/pg/previous" || true)
previous_insurance=$(readlink "$SRV/portal/insurance/previous" || true)
previous_cms=$(readlink "$SRV/portal/cms/previous" || true)
previous_network=$(readlink "$SRV/portal/network/previous" || true)
previous_devices=$(readlink "$SRV/portal/devices/previous" || true)
previous_registration=$(readlink "$SRV/portal/registration/previous" || true)
previous_shell=$(readlink "$SRV/portal/shell/previous" || true)
old_admin_api=$(readlink "$admin_api/current" || true)
old_admin_web=$(readlink "$admin_web/current" || true)
previous_admin_api=$(readlink "$admin_api/previous" || true)
previous_admin_web=$(readlink "$admin_web/previous" || true)
old_kyc_web=$(readlink "$kyc_web/current" || true)
old_sales_web=$(readlink "$sales_web/current" || true)
previous_kyc_web=$(readlink "$kyc_web/previous" || true)
previous_sales_web=$(readlink "$sales_web/previous" || true)
for name in bff migrator previous previous-migrator core-sim previous-core-sim; do
    if [[ -f $envdir/$name.env ]]; then cp -p "$envdir/$name.env" "$work/$name.env"; fi
done
for name in admin-api previous-admin-api; do
    if [[ -f $admin_envdir/$name.env ]]; then cp -p "$admin_envdir/$name.env" "$work/$name.env"; fi
done
if [[ -f $runtime/local/otel.env ]]; then cp -p "$runtime/local/otel.env" "$work/otel.env"; fi
if [[ -d $NGINX_DIR/portal ]]; then cp -R "$NGINX_DIR/portal" "$work/portal"; fi
if [[ -f $NGINX_DIR/nginx.conf ]]; then cp -p "$NGINX_DIR/nginx.conf" "$work/nginx.conf"; fi
changed=false
ready() {
    local port=$1 attempt
    for ((attempt=0; attempt<30; attempt++)); do
        if curl --fail --silent --max-time 2 "http://127.0.0.1:$port/readyz" >/dev/null; then return 0; fi
        sleep 1
    done
    echo "Service readiness failed on port $port" >&2; return 1
}
restart() {
    local label=$1
    if ! launchctl print "gui/$uid/$label" >/dev/null 2>&1; then
        launchctl bootstrap "gui/$uid" "$LAUNCH_AGENTS/$label.plist"
    fi
    launchctl kickstart -k "gui/$uid/$label"
}
roll_services() {
    local port attempt worker_label="$AGENT_PREFIX.worker"
    if [[ -f $envdir/core-sim.env && -f $base/current/dist/simulator.js ]]; then
        restart "$AGENT_PREFIX.core-sim" && ready 3201 || return 1
    else
        launchctl bootout "gui/$uid/$AGENT_PREFIX.core-sim" >/dev/null 2>&1 || true
    fi
    for port in $BFF_PORTS; do restart "$AGENT_PREFIX.bff.$port" && ready "$port" || return 1; done
    if [[ -f $admin_envdir/admin-api.env && -f $admin_api/current/dist/server.js ]]; then
        restart "$AGENT_PREFIX.admin-api" && ready "$ADMIN_API_PORT" || return 1
    else
        launchctl bootout "gui/$uid/$AGENT_PREFIX.admin-api" >/dev/null 2>&1 || true
    fi
    # Let launchd run the worker's SIGTERM drain before loading the next release.
    if launchctl print "gui/$uid/$worker_label" >/dev/null 2>&1; then
        launchctl bootout "gui/$uid/$worker_label" || return 1
        for ((attempt=0; attempt<30; attempt++)); do
            if ! launchctl print "gui/$uid/$worker_label" >/dev/null 2>&1; then break; fi
            sleep 1
        done
        if launchctl print "gui/$uid/$worker_label" >/dev/null 2>&1; then
            echo "Worker $worker_label did not stop within 30 seconds" >&2; return 1
        fi
    fi
    for ((attempt=1; attempt<=5; attempt++)); do
        if launchctl bootstrap "gui/$uid" "$LAUNCH_AGENTS/$worker_label.plist"; then break; fi
        if (( attempt == 5 )); then
            echo "Failed to bootstrap worker $worker_label after 5 attempts" >&2; return 1
        fi
        sleep 1
    done
    sleep 5
    launchctl print "gui/$uid/$worker_label" | grep -q 'state = running'
}
restore_link() {
    if [[ -n $1 ]]; then switch_link "$1" "$2"; else rm -f "$2"; fi
}
restore_env() {
    local name=$1 dir=${2:-$envdir}
    if [[ -f $work/$name.env ]]; then cp -p "$work/$name.env" "$dir/$name.env"; else rm -f "$dir/$name.env"; fi
}
cleanup() {
    local status=$?
    trap - EXIT
    if (( status != 0 )) && $changed; then
        echo 'Activation failed; restoring previous code, environments and frontend (SQL is forward-only)' >&2
        restore_link "$old_bff" "$base/current" || echo 'ROLLBACK FAILED: bff link' >&2
        restore_link "$old_dashboard" "$SRV/portal/dashboard/current" || echo 'ROLLBACK FAILED: dashboard link' >&2
        restore_link "$old_credit" "$SRV/portal/credit/current" || echo 'ROLLBACK FAILED: credit link' >&2
        restore_link "$old_recharge" "$SRV/portal/recharge/current" || echo 'ROLLBACK FAILED: recharge link' >&2
        restore_link "$old_bbps" "$SRV/portal/bbps/current" || echo 'ROLLBACK FAILED: bbps link' >&2
        restore_link "$old_dmt" "$SRV/portal/dmt/current" || echo 'ROLLBACK FAILED: dmt link' >&2
        restore_link "$old_aeps" "$SRV/portal/aeps/current" || echo 'ROLLBACK FAILED: aeps link' >&2
        restore_link "$old_settlement" "$SRV/portal/settlement/current" || echo 'ROLLBACK FAILED: settlement link' >&2
        restore_link "$old_upi" "$SRV/portal/upi/current" || echo 'ROLLBACK FAILED: upi link' >&2
        restore_link "$old_pg" "$SRV/portal/pg/current" || echo 'ROLLBACK FAILED: pg link' >&2
        restore_link "$old_insurance" "$SRV/portal/insurance/current" || echo 'ROLLBACK FAILED: insurance link' >&2
        restore_link "$old_cms" "$SRV/portal/cms/current" || echo 'ROLLBACK FAILED: cms link' >&2
        restore_link "$old_network" "$SRV/portal/network/current" || echo 'ROLLBACK FAILED: network link' >&2
        restore_link "$old_devices" "$SRV/portal/devices/current" || echo 'ROLLBACK FAILED: devices link' >&2
        restore_link "$old_registration" "$SRV/portal/registration/current" || echo 'ROLLBACK FAILED: registration link' >&2
        restore_link "$old_shell" "$SRV/portal/shell/current" || echo 'ROLLBACK FAILED: shell link' >&2
        restore_link "$previous_bff" "$base/previous" || echo 'ROLLBACK FAILED: previous bff link' >&2
        restore_link "$previous_dashboard" "$SRV/portal/dashboard/previous" || echo 'ROLLBACK FAILED: previous dashboard link' >&2
        restore_link "$previous_credit" "$SRV/portal/credit/previous" || echo 'ROLLBACK FAILED: previous credit link' >&2
        restore_link "$previous_recharge" "$SRV/portal/recharge/previous" || echo 'ROLLBACK FAILED: previous recharge link' >&2
        restore_link "$previous_bbps" "$SRV/portal/bbps/previous" || echo 'ROLLBACK FAILED: previous bbps link' >&2
        restore_link "$previous_dmt" "$SRV/portal/dmt/previous" || echo 'ROLLBACK FAILED: previous dmt link' >&2
        restore_link "$previous_aeps" "$SRV/portal/aeps/previous" || echo 'ROLLBACK FAILED: previous aeps link' >&2
        restore_link "$previous_settlement" "$SRV/portal/settlement/previous" || echo 'ROLLBACK FAILED: previous settlement link' >&2
        restore_link "$previous_upi" "$SRV/portal/upi/previous" || echo 'ROLLBACK FAILED: previous upi link' >&2
        restore_link "$previous_pg" "$SRV/portal/pg/previous" || echo 'ROLLBACK FAILED: previous pg link' >&2
        restore_link "$previous_insurance" "$SRV/portal/insurance/previous" || echo 'ROLLBACK FAILED: previous insurance link' >&2
        restore_link "$previous_cms" "$SRV/portal/cms/previous" || echo 'ROLLBACK FAILED: previous cms link' >&2
        restore_link "$previous_network" "$SRV/portal/network/previous" || echo 'ROLLBACK FAILED: previous network link' >&2
        restore_link "$previous_devices" "$SRV/portal/devices/previous" || echo 'ROLLBACK FAILED: previous devices link' >&2
        restore_link "$previous_registration" "$SRV/portal/registration/previous" || echo 'ROLLBACK FAILED: previous registration link' >&2
        restore_link "$previous_shell" "$SRV/portal/shell/previous" || echo 'ROLLBACK FAILED: previous shell link' >&2
        restore_link "$old_admin_api" "$admin_api/current" || echo 'ROLLBACK FAILED: admin API link' >&2
        restore_link "$old_admin_web" "$admin_web/current" || echo 'ROLLBACK FAILED: admin web link' >&2
        restore_link "$previous_admin_api" "$admin_api/previous" || echo 'ROLLBACK FAILED: previous admin API link' >&2
        restore_link "$previous_admin_web" "$admin_web/previous" || echo 'ROLLBACK FAILED: previous admin web link' >&2
        restore_link "$old_kyc_web" "$kyc_web/current" || echo 'ROLLBACK FAILED: KYC web link' >&2
        restore_link "$old_sales_web" "$sales_web/current" || echo 'ROLLBACK FAILED: SALES web link' >&2
        restore_link "$previous_kyc_web" "$kyc_web/previous" || echo 'ROLLBACK FAILED: previous KYC web link' >&2
        restore_link "$previous_sales_web" "$sales_web/previous" || echo 'ROLLBACK FAILED: previous SALES web link' >&2
        for name in admin-api previous-admin-api; do restore_env "$name" "$admin_envdir" || echo "ROLLBACK FAILED: $name environment" >&2; done
        for name in bff migrator previous previous-migrator core-sim previous-core-sim; do restore_env "$name" || echo "ROLLBACK FAILED: $name environment" >&2; done
        restore_env otel "$runtime/local" || echo 'ROLLBACK FAILED: tracing endpoint' >&2
        if [[ -n $old_bff ]]; then roll_services || echo 'ROLLBACK FAILED: services' >&2; else
            for port in $BFF_PORTS; do launchctl bootout "gui/$uid/$AGENT_PREFIX.bff.$port" >/dev/null 2>&1 || true; done
            launchctl bootout "gui/$uid/$AGENT_PREFIX.core-sim" >/dev/null 2>&1 || true
            launchctl bootout "gui/$uid/$AGENT_PREFIX.admin-api" >/dev/null 2>&1 || true
            launchctl bootout "gui/$uid/$AGENT_PREFIX.worker" >/dev/null 2>&1 || true
        fi
        if [[ ! -f $work/nginx.conf ]] && nginx_running; then "$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf -s quit || echo 'ROLLBACK FAILED: nginx stop' >&2; fi
        rm -rf "$NGINX_DIR/portal"
        if [[ -d $work/portal ]]; then cp -R "$work/portal" "$NGINX_DIR/portal"; fi
        if [[ -f $work/nginx.conf ]]; then cp -p "$work/nginx.conf" "$NGINX_DIR/nginx.conf"; else rm -f "$NGINX_DIR/nginx.conf"; fi
        if [[ -f $work/nginx.conf ]] && nginx_running; then "$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf -t && "$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf -s reload || echo 'ROLLBACK FAILED: nginx' >&2; fi
    fi
    rm -rf "$work"
    rmdir "$lock"
    exit "$status"
}
trap cleanup EXIT
if [[ $mode == --rollback ]]; then
    RELEASE=$(readlink "$base/previous" || true)
    target_dashboard=$(readlink "$SRV/portal/dashboard/previous" || true)
    target_credit=$previous_credit
    target_recharge=$previous_recharge
    target_bbps=$previous_bbps
    target_dmt=$previous_dmt
    target_aeps=$previous_aeps
    target_settlement=$previous_settlement
    target_upi=$previous_upi
    target_pg=$previous_pg
    target_insurance=$previous_insurance
    target_cms=$previous_cms
    target_network=$previous_network
    target_devices=$previous_devices
    target_registration=$previous_registration
    target_shell=$(readlink "$SRV/portal/shell/previous" || true)
    [[ -n $RELEASE && -n $target_dashboard && -n $target_shell && -f $envdir/previous.env && -f $envdir/previous-migrator.env ]] || { echo 'Previous release or matching environments missing' >&2; exit 1; }
    cp -p "$envdir/previous.env" "$work/new-bff.env"
    cp -p "$envdir/previous-migrator.env" "$work/new-migrator.env"
    [[ -f $envdir/previous-core-sim.env ]] || { echo 'Previous simulator environment missing' >&2; exit 1; }
    cp -p "$envdir/previous-core-sim.env" "$work/new-core-sim.env"
    [[ -f $base/$RELEASE/dist/simulator.js ]] || { echo 'Previous release predates simulator; deploy a simulator-capable release before rollback' >&2; exit 1; }
    target_admin_api=$previous_admin_api target_admin_web=$previous_admin_web target_kyc_web=$previous_kyc_web target_sales_web=$previous_sales_web
    if [[ -n $target_admin_api || -n $target_admin_web || -f $admin_envdir/previous-admin-api.env ]]; then
        [[ -n $target_admin_api && -n $target_admin_web && -f $admin_envdir/previous-admin-api.env ]] ||
            { echo 'Previous admin releases or matching environment missing' >&2; exit 1; }
        cp -p "$admin_envdir/previous-admin-api.env" "$work/new-admin-api.env"
    fi
else
    target_dashboard=$RELEASE target_credit=$RELEASE target_recharge=$RELEASE target_bbps=$RELEASE target_dmt=$RELEASE target_aeps=$RELEASE target_settlement=$RELEASE target_upi=$RELEASE target_pg=$RELEASE target_insurance=$RELEASE target_cms=$RELEASE target_network=$RELEASE target_devices=$RELEASE target_registration=$RELEASE target_shell=$RELEASE target_admin_api=$RELEASE target_admin_web=$RELEASE
    target_kyc_web=; [[ ! -f $kyc_web/$RELEASE/index.html ]] || target_kyc_web=$RELEASE
    target_sales_web=; [[ ! -f $sales_web/$RELEASE/index.html ]] || target_sales_web=$RELEASE
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/admin.env.enc" > "$work/new-admin-api.env"
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/local.env.enc" |
        sed -E '/^(SALES_ORIGIN|EMAIL_TRANSPORT|EMAIL_FROM|SMTP_(HOST|PORT|SECURE|USER|PASSWORD))=/d' > "$work/new-bff.env"
    cat >> "$work/new-bff.env" <<EOF
SALES_ORIGIN=$SALES_ORIGIN

EMAIL_TRANSPORT=smtp
SMTP_HOST=127.0.0.1
SMTP_PORT=$MAILPIT_SMTP_PORT
SMTP_SECURE=false
EMAIL_FROM=no-reply@v2.localhost
EOF
    if ! grep -Eq '^HOSTED_PROVIDERS=[^[:space:]]' "$work/new-bff.env"; then
        sed -E '/^HOSTED_PROVIDERS=/d' "$work/new-bff.env" > "$work/new-bff.env.next"
        mv "$work/new-bff.env.next" "$work/new-bff.env"
        printf 'HOSTED_PROVIDERS={"aadhaarWallet":{"allowedOrigins":["%s","https://onboarding.example"]},"esign":{"allowedOrigins":["%s","https://onboarding.example"]}}\n' "$API_ORIGIN" "$API_ORIGIN" >> "$work/new-bff.env"
    fi
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/migrator.env.enc" > "$work/new-migrator.env"
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/simulator.env.enc" > "$work/new-core-sim.env"
    if ! grep -Eq '^SIM_ONBOARDING_HOSTED_ORIGIN=[^[:space:]]' "$work/new-core-sim.env"; then
        printf 'SIM_ONBOARDING_HOSTED_ORIGIN=%s\n' "$API_ORIGIN" >> "$work/new-core-sim.env"
    fi
    if ! grep -Eq '^SIM_PUBLIC_ORIGIN=[^[:space:]]' "$work/new-core-sim.env"; then
        printf 'SIM_PUBLIC_ORIGIN=%s\n' "$API_ORIGIN" >> "$work/new-core-sim.env"
    fi
    if ! grep -Eq '^SIM_DMT_CONFIG=[^[:space:]]' "$work/new-core-sim.env"; then
        printf 'SIM_DMT_CONFIG={"splitEnabled":true,"chunkAmount":500000,"requiredSenderFields":["address","dateOfBirth","pincode"]}\n' >> "$work/new-core-sim.env"
    fi
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/sim-migrator.env.enc" > "$work/new-sim-migrator.env"
fi
for entry in "$base/$RELEASE" "$SRV/portal/dashboard/$target_dashboard" "$SRV/portal/shell/$target_shell"; do
    [[ -d $entry ]] || { echo "Release missing: $entry" >&2; exit 1; }
done
if [[ -n $target_credit && ! -d $SRV/portal/credit/$target_credit ]]; then
    echo "Release missing: $SRV/portal/credit/$target_credit" >&2
    exit 1
fi
if [[ -n $target_bbps && ! -d $SRV/portal/bbps/$target_bbps ]]; then
    echo "Release missing: $SRV/portal/bbps/$target_bbps" >&2
    exit 1
fi
if [[ -n $target_aeps && ! -d $SRV/portal/aeps/$target_aeps ]]; then
    echo "Release missing: $SRV/portal/aeps/$target_aeps" >&2
    exit 1
fi
if [[ -n $target_settlement && ! -d $SRV/portal/settlement/$target_settlement ]]; then
    echo "Release missing: $SRV/portal/settlement/$target_settlement" >&2
    exit 1
fi
if [[ -n $target_upi && ! -d $SRV/portal/upi/$target_upi ]]; then
    echo "Release missing: $SRV/portal/upi/$target_upi" >&2
    exit 1
fi
if [[ -n $target_insurance && ! -d $SRV/portal/insurance/$target_insurance ]]; then
    echo "Release missing: $SRV/portal/insurance/$target_insurance" >&2
    exit 1
fi
if [[ -n $target_cms && ! -d $SRV/portal/cms/$target_cms ]]; then
    echo "Release missing: $SRV/portal/cms/$target_cms" >&2
    exit 1
fi
if [[ -n $target_network && ! -d $SRV/portal/network/$target_network ]]; then
    echo "Release missing: $SRV/portal/network/$target_network" >&2
    exit 1
fi
if [[ -n $target_devices && ! -d $SRV/portal/devices/$target_devices ]]; then
    echo "Release missing: $SRV/portal/devices/$target_devices" >&2
    exit 1
fi
if [[ -n $target_registration && ! -d $SRV/portal/registration/$target_registration ]]; then
    echo "Release missing: $SRV/portal/registration/$target_registration" >&2
    exit 1
fi
if [[ -n $target_pg && ! -d $SRV/portal/pg/$target_pg ]]; then
    echo "Release missing: $SRV/portal/pg/$target_pg" >&2
    exit 1
fi
if [[ -n $target_dmt && ! -d $SRV/portal/dmt/$target_dmt ]]; then
    echo "Release missing: $SRV/portal/dmt/$target_dmt" >&2
    exit 1
fi
env -i PATH="$PATH" HOME="$HOME" TEST_AUTH_HOST_MARKER="$TEST_AUTH_HOST_MARKER" "$NODE_BIN" --env-file="$work/new-bff.env" --input-type=module - "$base/$RELEASE" <<'JS'
const { loadConfig } = await import(process.argv[2] + '/dist/platform/config.js');
const c = loadConfig();
if (c.DEPLOY_ENV !== 'test' || c.NODE_ENV !== 'production' || c.HOST !== '127.0.0.1' || c.TRUST_PROXY !== 1 || c.SHUTDOWN_TIMEOUT_MS > 10000 || !c.PORTAL_ORIGIN.startsWith('https://')) throw new Error('Invalid deployment config');
const { assertTestAuthHost } = await import(process.argv[2] + '/dist/modules/test-auth/test-auth.js');
assertTestAuthHost(c);
JS
if [[ -n $target_admin_api ]]; then
    [[ -f $admin_api/$target_admin_api/dist/server.js && -f $admin_web/$target_admin_web/index.html && -f $admin_web/$target_admin_web/config.json ]] ||
        { echo 'Admin release files missing' >&2; exit 1; }
    env -i PATH="$PATH" HOME="$HOME" "$NODE_BIN" --env-file="$work/new-admin-api.env" --input-type=module - "$admin_api/$target_admin_api" "$ADMIN_ORIGIN" "$ADMIN_API_PORT" <<'JS'
const { loadConfig } = await import(process.argv[2] + '/dist/platform/config.js');
const c = loadConfig();
if (process.env.DEPLOY_ENV !== 'test' || c.NODE_ENV !== 'production' || c.ADMIN_HOST !== '127.0.0.1' ||
    c.ADMIN_WEB_ORIGIN !== process.argv[3] || c.ADMIN_PORT !== Number(process.argv[4]) ||
    new URL(c.DATABASE_URL).username !== 'admin_app') throw new Error('Invalid admin deployment config');
JS
fi
if [[ $mode == deploy ]]; then
    (cd "$base/$RELEASE" && env -i PATH="$PATH" HOME="$HOME" DEPLOY_ENV=test "$NODE_BIN" --env-file="$work/new-sim-migrator.env" migrate.mjs --simulator)
    (cd "$base/$RELEASE" && env -i PATH="$PATH" HOME="$HOME" "$NODE_BIN" --env-file="$work/new-migrator.env" migrate.mjs)
    docker exec -i "$PG_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d coresim < "$ROOT/deploy/sql/sim-grants.sql"
fi
# RUNBOOK First bootstrap: reviewed runtime grants after every migration (idempotent).
if [[ $mode == deploy ]]; then
    cat "$ROOT/deploy/sql/runtime-grants.sql" "$ROOT/deploy/sql/admin-runtime-grants.sql" |
        docker exec -i "$PG_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d bff
fi
# Render public inputs and launchd agents; templates contain no secret values.
printf 'PORTAL_DOMAIN=%s\nAPI_DOMAIN=%s\nDASHBOARD_DOMAIN=%s\nCREDIT_DOMAIN=%s\nRECHARGE_DOMAIN=%s\nBBPS_DOMAIN=%s\nDMT_DOMAIN=%s\nAEPS_DOMAIN=%s\nSETTLEMENT_DOMAIN=%s\nUPI_DOMAIN=%s\nPG_DOMAIN=%s\nINSURANCE_DOMAIN=%s\nCMS_DOMAIN=%s\nNETWORK_DOMAIN=%s\nDEVICES_DOMAIN=%s\nREGISTRATION_DOMAIN=%s\nADMIN_DOMAIN=%s\nADMIN_API_DOMAIN=%s\nKYC_DOMAIN=%s\nSALES_DOMAIN=%s\nTLS_CERTIFICATE=%s\nTLS_CERTIFICATE_KEY=%s\n' "$PORTAL_DOMAIN" "$API_DOMAIN" "$DASHBOARD_DOMAIN" "$CREDIT_DOMAIN" "$RECHARGE_DOMAIN" "$BBPS_DOMAIN" "$DMT_DOMAIN" "$AEPS_DOMAIN" "$SETTLEMENT_DOMAIN" "$UPI_DOMAIN" "$PG_DOMAIN" "$INSURANCE_DOMAIN" "$CMS_DOMAIN" "$NETWORK_DOMAIN" "$DEVICES_DOMAIN" "$REGISTRATION_DOMAIN" "$ADMIN_DOMAIN" "$ADMIN_API_DOMAIN" "$KYC_DOMAIN" "$SALES_DOMAIN" "$CA_DIR/v2.localhost.pem" "$CA_DIR/v2.localhost.key.pem" > "$work/domains.env"
NGINX_RELEASE_ROOT=$SRV/portal NGINX_ADMIN_RELEASE_ROOT=$admin_web NGINX_KYC_RELEASE_ROOT=$kyc_web NGINX_SALES_RELEASE_ROOT=$sales_web NGINX_INCLUDE_DIR=$NGINX_DIR/portal NGINX_API_ACCESS_LOG=$NGINX_DIR/logs/access.log NGINX_HTTP_LISTEN=127.0.0.1:$HTTP_PORT NGINX_HTTPS_LISTEN=127.0.0.1:$HTTPS_PORT NGINX_HTTPS_PUBLIC_PORT=$HTTPS_PORT bash "$ROOT/deploy/scripts/render-nginx.sh" "$work/domains.env" "$work/rendered"
python3 - "$work/rendered/api.conf" <<'PY'
import pathlib, sys
path = pathlib.Path(sys.argv[1])
text = path.read_text()
sim_block = """    location ^~ /_sim/pg/ {
        proxy_pass http://127.0.0.1:3201;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Port $server_port;
        proxy_buffering off;
    }
"""
marker = "    location / {\n"
if marker not in text:
    raise SystemExit("api.conf missing location / block")
path.write_text(text.replace(marker, sim_block + marker, 1))
PY
if [[ -z $target_admin_api ]]; then rm -f "$work/rendered/admin.conf" "$work/rendered/admin-api.conf" "$work/rendered/kyc.conf"; fi
if [[ -z $target_sales_web ]]; then rm -f "$work/rendered/sales.conf"; fi
# launchd agents cannot read ~/Documents (macOS privacy protection): install the wrapper and
# its sourced files under the local root, as the server installs scripts outside the checkout.
mkdir -p "$runtime/local/launchd" "$runtime/scripts"
install -m 755 "$ROOT/deploy/local/launchd/run.sh" "$runtime/local/launchd/run.sh"
install -m 644 "$ROOT/deploy/local/lib.sh" "$runtime/local/lib.sh"
install -m 644 "$ROOT/deploy/scripts/common.sh" "$runtime/scripts/common.sh"
export LOCAL_ROOT NODE_BIN ROOT SRV LOG_DIR NGINX_DIR AGENT_PREFIX LAUNCH_AGENTS runtime work
python3 - <<'PY'
import html, os, pathlib
from urllib.parse import urlsplit

endpoint = os.environ.get('OTEL_EXPORTER_OTLP_ENDPOINT')
if endpoint is not None or not pathlib.Path(os.environ['work'], 'otel.env').exists():
    endpoint = endpoint or ''
    parsed = urlsplit(endpoint)
    if endpoint and (
        parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username is not None
        or parsed.query or parsed.fragment or any(c.isspace() or c in (chr(92), '"') for c in endpoint)
    ):
        raise SystemExit('Invalid OTEL_EXPORTER_OTLP_ENDPOINT')
    pathlib.Path(os.environ['work'], 'new-otel.env').write_text(f'OTEL_EXPORTER_OTLP_ENDPOINT="{endpoint}"\n')

root = pathlib.Path(os.environ['ROOT'])
env = os.environ
mapping = {'WRAPPER': env['runtime'] + '/local/launchd/run.sh', 'CURRENT': env['SRV'] + '/bff/current', 'LOG_DIR': env['LOG_DIR'], 'LOCAL_ROOT': env['LOCAL_ROOT'], 'NODE_BIN': env['NODE_BIN']}
for kind, port in [('bff', '3001'), ('bff', '3002'), ('worker', ''), ('core-sim', ''), ('admin-api', ''), ('audit-partitions', '')]:
    label = env['AGENT_PREFIX'] + '.' + kind + ('.' + port if port else '')
    current = env['SRV'] + '/admin-api/current' if kind == 'admin-api' else mapping['CURRENT']
    values = dict(mapping, LABEL=label, PORT=port, CURRENT=current)
    data = (root / ('deploy/local/launchd/' + kind + '.plist.tmpl')).read_text()
    for key, value in values.items(): data = data.replace('@' + key + '@', html.escape(value))
    pathlib.Path(env['LAUNCH_AGENTS'], label + '.plist').write_text(data)
config = (root / 'deploy/local/nginx.conf.tmpl').read_text().replace('@NGINX_DIR@', env['NGINX_DIR'])
pathlib.Path(env['NGINX_DIR'], 'nginx.conf.next').write_text(config)
PY
changed=true
if [[ -f $work/new-otel.env ]]; then mv -f "$work/new-otel.env" "$runtime/local/otel.env"; fi
cp -p "$work/new-bff.env" "$envdir/bff.env"
cp -p "$work/new-migrator.env" "$envdir/migrator.env"
cp -p "$work/new-core-sim.env" "$envdir/core-sim.env"
chmod 600 "$envdir/bff.env" "$envdir/migrator.env" "$envdir/core-sim.env"
switch_link "$RELEASE" "$base/current"
if [[ -n $target_admin_api ]]; then
    install -m 600 "$work/new-admin-api.env" "$admin_envdir/admin-api.env"
else
    rm -f "$admin_envdir/admin-api.env"
fi
restore_link "$target_admin_api" "$admin_api/current"
roll_services
restore_link "$target_admin_web" "$admin_web/current"
restore_link "$target_kyc_web" "$kyc_web/current"
restore_link "$target_sales_web" "$sales_web/current"
switch_link "$target_dashboard" "$SRV/portal/dashboard/current"
restore_link "$target_credit" "$SRV/portal/credit/current"
restore_link "$target_recharge" "$SRV/portal/recharge/current"
restore_link "$target_bbps" "$SRV/portal/bbps/current"
restore_link "$target_dmt" "$SRV/portal/dmt/current"
restore_link "$target_aeps" "$SRV/portal/aeps/current"
restore_link "$target_settlement" "$SRV/portal/settlement/current"
restore_link "$target_upi" "$SRV/portal/upi/current"
restore_link "$target_pg" "$SRV/portal/pg/current"
restore_link "$target_insurance" "$SRV/portal/insurance/current"
restore_link "$target_cms" "$SRV/portal/cms/current"
restore_link "$target_network" "$SRV/portal/network/current"
restore_link "$target_devices" "$SRV/portal/devices/current"
restore_link "$target_registration" "$SRV/portal/registration/current"
switch_link "$target_shell" "$SRV/portal/shell/current"
rm -rf "$NGINX_DIR/portal"
cp -R "$work/rendered" "$NGINX_DIR/portal"
mv -f "$NGINX_DIR/nginx.conf.next" "$NGINX_DIR/nginx.conf"
"$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf -t
if nginx_running; then "$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf -s reload; else "$NGINX_BIN" -p "$NGINX_DIR/" -c nginx.conf; fi
if ! launchctl print "gui/$uid/$AGENT_PREFIX.audit-partitions" >/dev/null 2>&1; then launchctl bootstrap "gui/$uid" "$LAUNCH_AGENTS/$AGENT_PREFIX.audit-partitions.plist"; fi
# Preserve one coherent rollback point and prune frontend and admin releases only after success.
restore_link "$old_dashboard" "$SRV/portal/dashboard/previous"
restore_link "$old_credit" "$SRV/portal/credit/previous"
restore_link "$old_recharge" "$SRV/portal/recharge/previous"
restore_link "$old_bbps" "$SRV/portal/bbps/previous"
restore_link "$old_dmt" "$SRV/portal/dmt/previous"
restore_link "$old_aeps" "$SRV/portal/aeps/previous"
restore_link "$old_settlement" "$SRV/portal/settlement/previous"
restore_link "$old_upi" "$SRV/portal/upi/previous"
restore_link "$old_pg" "$SRV/portal/pg/previous"
restore_link "$old_insurance" "$SRV/portal/insurance/previous"
restore_link "$old_cms" "$SRV/portal/cms/previous"
restore_link "$old_network" "$SRV/portal/network/previous"
restore_link "$old_devices" "$SRV/portal/devices/previous"
restore_link "$old_registration" "$SRV/portal/registration/previous"
restore_link "$old_shell" "$SRV/portal/shell/previous"
if [[ -n $old_bff ]]; then switch_link "$old_bff" "$base/previous"; else rm -f "$base/previous"; fi
if [[ -f $work/bff.env ]]; then cp -p "$work/bff.env" "$envdir/previous.env"; else rm -f "$envdir/previous.env"; fi
if [[ -f $work/migrator.env ]]; then cp -p "$work/migrator.env" "$envdir/previous-migrator.env"; else rm -f "$envdir/previous-migrator.env"; fi
if [[ -f $work/core-sim.env ]]; then cp -p "$work/core-sim.env" "$envdir/previous-core-sim.env"; else rm -f "$envdir/previous-core-sim.env"; fi
restore_link "$old_admin_api" "$admin_api/previous"
restore_link "$old_admin_web" "$admin_web/previous"
restore_link "$old_kyc_web" "$kyc_web/previous"
restore_link "$old_sales_web" "$sales_web/previous"
if [[ -f $work/admin-api.env ]]; then
    install -m 600 "$work/admin-api.env" "$admin_envdir/previous-admin-api.env"
else
    rm -f "$admin_envdir/previous-admin-api.env"
fi
changed=false
for dir in "$SRV/portal/dashboard" "$SRV/portal/credit" "$SRV/portal/recharge" "$SRV/portal/bbps" "$SRV/portal/dmt" "$SRV/portal/aeps" "$SRV/portal/settlement" "$SRV/portal/upi" "$SRV/portal/pg" "$SRV/portal/insurance" "$SRV/portal/cms" "$SRV/portal/network" "$SRV/portal/devices" "$SRV/portal/registration" "$SRV/portal/shell" "$base" "$admin_api" "$admin_web" "$kyc_web" "$sales_web"; do
    current=$(readlink "$dir/current" || true)
    old=$(readlink "$dir/previous" || true)
    count=0
    while IFS= read -r candidate; do
        [[ -n $candidate ]] || continue
        count=$((count + 1))
        if (( count > KEEP_RELEASES )) && [[ $candidate != "$current" && $candidate != "$old" ]]; then rm -rf "${dir:?}/${candidate:?}"; fi
    done < <(find "$dir" -mindepth 1 -maxdepth 1 -type d -exec stat -f '%m %N' {} \; | sort -nr | cut -d ' ' -f 2- | sed "s|^$dir/||")
done
printf 'Activated release %s\n' "$RELEASE"
