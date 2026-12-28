#!/usr/bin/env bash
# Operations and acceptance: service status, releases and HTTPS readiness.
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ $# -eq 0 ]] || { echo 'Usage: status.sh [--dry-run]' >&2; exit 2; }
if $DRY_RUN; then
    run docker ps -a --filter "name=$PG_CONTAINER" --filter "name=$REDIS_CONTAINER"
    run launchctl list
    run curl --fail http://127.0.0.1:3201/readyz
    run curl --fail --cacert "$CA_DIR/ca.pem" "$API_ORIGIN/readyz"
    run curl --fail --cacert "$CA_DIR/ca.pem" "$ADMIN_API_ORIGIN/readyz"
    run curl --fail --cacert "$CA_DIR/ca.pem" "$SALES_ORIGIN/config.json"
    exit 0
fi
docker ps -a --filter "name=$PG_CONTAINER" --filter "name=$REDIS_CONTAINER" --format '{{.Names}}: {{.Status}}'
launchctl list | awk -v prefix="$AGENT_PREFIX." 'index($3,prefix)==1 {print}'
if [[ -f $NGINX_DIR/logs/nginx.pid ]]; then
    pid=$(cat "$NGINX_DIR/logs/nginx.pid")
    if [[ $pid =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then echo "nginx running (pid $pid)"; else echo 'nginx pid is stale'; fi
else
    echo 'nginx pid file absent'
fi
for link in "$SRV/bff/current" "$SRV/portal/shell/current" "$SRV/portal/dashboard/current" "$SRV/portal/credit/current" "$SRV/portal/recharge/current" "$SRV/portal/bbps/current" "$SRV/portal/dmt/current" "$SRV/portal/aeps/current" "$SRV/portal/settlement/current" "$SRV/portal/upi/current" "$SRV/portal/pg/current" "$SRV/portal/insurance/current" "$SRV/portal/cms/current" "$SRV/portal/network/current" "$SRV/portal/devices/current" "$SRV/portal/registration/current" "$SRV/admin-api/current" "$SRV/admin/web/current" "$SRV/kyc/web/current" "$SRV/sales/web/current"; do
    if [[ -L $link ]]; then printf '%s -> %s\n' "$link" "$(readlink "$link")"; else printf '%s: absent\n' "$link"; fi
done
curl --fail --silent --show-error http://127.0.0.1:3201/readyz
printf '\n'
curl --fail --silent --show-error --cacert "$CA_DIR/ca.pem" "$API_ORIGIN/readyz"
printf '\n'
if [[ -L $SRV/sales/web/current ]]; then
    curl --fail --silent --show-error --cacert "$CA_DIR/ca.pem" "$SALES_ORIGIN/config.json" >/dev/null
fi
if [[ -L $SRV/admin-api/current ]]; then
    curl --fail --silent --show-error --cacert "$CA_DIR/ca.pem" "$ADMIN_API_ORIGIN/readyz"
    printf '\n'
fi
