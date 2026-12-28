#!/usr/bin/env bash
# Operations: stop the local services; --purge --yes removes local state.
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
purge=false
yes=false
for arg in "$@"; do
    case $arg in --purge) purge=true ;; --yes) yes=true ;; *) echo 'Usage: down.sh [--dry-run] [--purge --yes]' >&2; exit 2 ;; esac
done
if $purge && ! $yes; then echo '--purge requires --yes' >&2; exit 2; fi
if $yes && ! $purge; then echo '--yes requires --purge' >&2; exit 2; fi
if $DRY_RUN; then
    echo "DRY RUN: unload launchd agents matching $AGENT_PREFIX."
    run "$NGINX_BIN" -p "$NGINX_DIR/" -c "$NGINX_DIR/nginx.conf" -s quit
    run docker stop "$PG_CONTAINER" "$REDIS_CONTAINER" "$MAILPIT_CONTAINER"
    if $purge; then run docker rm "$PG_CONTAINER" "$REDIS_CONTAINER" "$MAILPIT_CONTAINER"; run docker volume rm v2-local-postgres-data v2-local-redis-data; run rm -rf "$LOCAL_ROOT"; fi
    exit 0
fi
while IFS= read -r label; do
    [[ -n $label ]] || continue
    run launchctl bootout "gui/$(id -u)/$label"
done < <(launchctl list | awk -v prefix="$AGENT_PREFIX." 'index($3,prefix)==1 {print $3}')
if nginx_running; then
    run "$NGINX_BIN" -p "$NGINX_DIR/" -c "$NGINX_DIR/nginx.conf" -s quit
fi
for name in "$PG_CONTAINER" "$REDIS_CONTAINER" "$MAILPIT_CONTAINER"; do
    if docker inspect "$name" >/dev/null 2>&1; then
        [[ $(docker inspect -f '{{index .Config.Labels "local.v2.managed"}}' "$name") == true ]] || { echo "Refusing unmanaged container $name" >&2; exit 1; }
        run docker stop "$name" >/dev/null
        if $purge; then run docker rm "$name" >/dev/null; fi
    fi
done
if $purge; then
    for volume in v2-local-postgres-data v2-local-redis-data; do
        if docker volume inspect "$volume" >/dev/null 2>&1; then
            [[ $(docker volume inspect -f '{{index .Labels "local.v2.managed"}}' "$volume") == true ]] || { echo "Refusing unmanaged volume $volume" >&2; exit 1; }
            run docker volume rm "$volume"
        fi
    done
    run rm -rf "$LOCAL_ROOT"
fi
