#!/usr/bin/env bash
# shellcheck disable=SC2034  # values are consumed by the scripts that source this file
# Shared settings for the macOS local deployment (P1.4). No sudo anywhere.
# Sourced by deploy/local/*.sh; every value can be overridden from the environment.
set -euo pipefail
# shellcheck source=deploy/scripts/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/../scripts/common.sh"

LOCAL_ROOT=${LOCAL_ROOT:-$HOME/.rudra-local}
[[ $LOCAL_ROOT =~ ^/[a-zA-Z0-9/_.-]+$ && $LOCAL_ROOT != / && $LOCAL_ROOT != "$HOME" ]] ||
    { echo 'Invalid LOCAL_ROOT' >&2; exit 2; }

# Server layout mirrored under the local root.
SRV=$LOCAL_ROOT/srv/rudra             # bff/<release>, portal/<app>/<release>, */current
ETC=$LOCAL_ROOT/etc                   # rudra-bff/{bff,migrator,test-fixtures}.env (600), rudra-test-auth
NGINX_DIR=$LOCAL_ROOT/nginx           # nginx.conf, portal/ (rendered), logs/, tmp/
CA_DIR=$LOCAL_ROOT/ca                 # ca.pem, ca-key.pem, v2.localhost.{pem,key.pem}
SECRETS_DIR=$LOCAL_ROOT/secrets       # age.key (600), local.env.enc, migrator.env.enc, fixtures.env.enc
LOG_DIR=$LOCAL_ROOT/logs
export SOPS_AGE_KEY_FILE=$SECRETS_DIR/age.key
export TEST_AUTH_HOST_MARKER=$ETC/rudra-test-auth

# Domains: *.localhost resolves to 127.0.0.1 without /etc/hosts.
PORTAL_DOMAIN=${PORTAL_DOMAIN:-portal.v2.localhost}
API_DOMAIN=${API_DOMAIN:-api.v2.localhost}
DASHBOARD_DOMAIN=${DASHBOARD_DOMAIN:-dashboard.v2.localhost}
CREDIT_DOMAIN=${CREDIT_DOMAIN:-credit.v2.localhost}
RECHARGE_DOMAIN=${RECHARGE_DOMAIN:-recharge.v2.localhost}
BBPS_DOMAIN=${BBPS_DOMAIN:-bbps.v2.localhost}
DMT_DOMAIN=${DMT_DOMAIN:-dmt.v2.localhost}
AEPS_DOMAIN=${AEPS_DOMAIN:-aeps.v2.localhost}
SETTLEMENT_DOMAIN=${SETTLEMENT_DOMAIN:-settlement.v2.localhost}
UPI_DOMAIN=${UPI_DOMAIN:-upi.v2.localhost}
PG_DOMAIN=${PG_DOMAIN:-pg.v2.localhost}
INSURANCE_DOMAIN=${INSURANCE_DOMAIN:-insurance.v2.localhost}
CMS_DOMAIN=${CMS_DOMAIN:-cms.v2.localhost}
NETWORK_DOMAIN=${NETWORK_DOMAIN:-network.v2.localhost}
DEVICES_DOMAIN=${DEVICES_DOMAIN:-devices.v2.localhost}
REGISTRATION_DOMAIN=${REGISTRATION_DOMAIN:-registration.v2.localhost}
ADMIN_DOMAIN=${ADMIN_DOMAIN:-admin.v2.localhost}
KYC_DOMAIN=${KYC_DOMAIN:-kyc.v2.localhost}
SALES_DOMAIN=${SALES_DOMAIN:-sales.v2.localhost}
ADMIN_API_DOMAIN=${ADMIN_API_DOMAIN:-admin-api.v2.localhost}
HTTPS_PORT=${HTTPS_PORT:-8443}         # nginx binds 127.0.0.1 only
HTTP_PORT=${HTTP_PORT:-8080}
PORTAL_ORIGIN=https://$PORTAL_DOMAIN:$HTTPS_PORT
API_ORIGIN=https://$API_DOMAIN:$HTTPS_PORT
DASHBOARD_ORIGIN=https://$DASHBOARD_DOMAIN:$HTTPS_PORT
CREDIT_ORIGIN=https://$CREDIT_DOMAIN:$HTTPS_PORT
RECHARGE_ORIGIN=https://$RECHARGE_DOMAIN:$HTTPS_PORT
BBPS_ORIGIN=https://$BBPS_DOMAIN:$HTTPS_PORT
DMT_ORIGIN=https://$DMT_DOMAIN:$HTTPS_PORT
AEPS_ORIGIN=https://$AEPS_DOMAIN:$HTTPS_PORT
SETTLEMENT_ORIGIN=https://$SETTLEMENT_DOMAIN:$HTTPS_PORT
UPI_ORIGIN=https://$UPI_DOMAIN:$HTTPS_PORT
PG_ORIGIN=https://$PG_DOMAIN:$HTTPS_PORT
INSURANCE_ORIGIN=https://$INSURANCE_DOMAIN:$HTTPS_PORT
CMS_ORIGIN=https://$CMS_DOMAIN:$HTTPS_PORT
NETWORK_ORIGIN=https://$NETWORK_DOMAIN:$HTTPS_PORT
DEVICES_ORIGIN=https://$DEVICES_DOMAIN:$HTTPS_PORT
REGISTRATION_ORIGIN=https://$REGISTRATION_DOMAIN:$HTTPS_PORT
ADMIN_ORIGIN=https://$ADMIN_DOMAIN:$HTTPS_PORT
KYC_ORIGIN=https://$KYC_DOMAIN:$HTTPS_PORT
SALES_ORIGIN=https://$SALES_DOMAIN:$HTTPS_PORT
ADMIN_API_ORIGIN=https://$ADMIN_API_DOMAIN:$HTTPS_PORT
ADMIN_API_PORT=3301

# BFF instances (as bff@3001/3002) and Docker services on loopback-only ports.
# 5432/6379 belong to unrelated existing containers: never use or touch them.
BFF_PORTS=${BFF_PORTS:-3001 3002}
PG_CONTAINER=v2-local-postgres
REDIS_CONTAINER=v2-local-redis
MAILPIT_CONTAINER=v2-local-mailpit
PG_PORT=${PG_PORT:-55432}
REDIS_PORT=${REDIS_PORT:-56379}
MAILPIT_SMTP_PORT=${MAILPIT_SMTP_PORT:-51025}
MAILPIT_UI_PORT=${MAILPIT_UI_PORT:-58025}

# launchd user agents replacing the systemd units.
LAUNCH_AGENTS=$HOME/Library/LaunchAgents
AGENT_PREFIX=local.v2
# Node 22 and nginx: an explicit NODE_BIN/NGINX_BIN wins, else the first match below.
find_node22() {
    local candidate nvm=("$HOME"/.nvm/versions/node/v22.*/bin/node)
    for candidate in "$(command -v node 2>/dev/null)" "${nvm[@]}" /opt/homebrew/opt/node@22/bin/node /usr/local/opt/node@22/bin/node; do
        [[ -n $candidate && -x $candidate ]] || continue
        [[ $("$candidate" -p 'process.versions.node.split(".")[0]' 2>/dev/null) == 22 ]] && { echo "$candidate"; return; }
    done
}
NODE_BIN=${NODE_BIN:-$(find_node22)}
NGINX_BIN=${NGINX_BIN:-$(command -v nginx 2>/dev/null || echo /opt/homebrew/bin/nginx)}
KEEP_RELEASES=${KEEP_RELEASES:-5}

# Atomic symlink switch without GNU mv -T: rename(2) replaces the link itself.
switch_link() { # switch_link <target> <link>
    local tmp
    tmp="$(dirname "$2")/.$(basename "$2")-next"
    run ln -sfn "$1" "$tmp"
    run python3 -c 'import os,sys; os.replace(sys.argv[1], sys.argv[2])' "$tmp" "$2"
}

# The repo .sops.yaml only covers deploy/secrets; local files use their own neutral config.
sops_local() {
    local config=$SECRETS_DIR/.sops.yaml
    if [[ ! -f $config ]]; then
        mkdir -p "$SECRETS_DIR" && chmod 700 "$SECRETS_DIR"
        printf 'creation_rules:\n  - path_regex: .*\n' > "$config"
    fi
    sops --config "$config" "$@"
}

# nginx -t can leave an empty pid file; only a live pid means nginx is running.
nginx_running() {
    local pid
    pid=$(cat "$NGINX_DIR/logs/nginx.pid" 2>/dev/null || true)
    [[ $pid =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null
}
