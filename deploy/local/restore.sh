#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
backup=${1:-}; [[ $# -gt 0 ]] && shift
target=scratch; confirmed=false
while [[ $# -gt 0 ]]; do
    case $1 in
        --target) [[ $# -ge 2 ]] || exit 2; target=$2; shift 2 ;;
        --yes-i-mean-it) confirmed=true; shift ;;
        *) echo 'Usage: restore.sh <backup dir> [--target scratch|live] [--yes-i-mean-it]' >&2; exit 2 ;;
    esac
done
[[ -d $backup && ( $target == scratch || $target == live ) ]] || { echo 'Invalid backup or target' >&2; exit 2; }
if [[ $target == live ]] && ! $confirmed; then echo 'Live restore requires --yes-i-mean-it' >&2; exit 2; fi
[[ $target == live || $confirmed == false ]] || { echo 'Confirmation is only valid for live' >&2; exit 2; }
backup=$(cd "$backup" && pwd -P)
for file in bff.dump bff.counts coresim.dump coresim.counts redis.rdb; do
    [[ -f $backup/$file ]] || { echo "Missing $file" >&2; exit 1; }
done
(cd "$backup" && for file in bff.dump bff.counts coresim.dump coresim.counts redis.rdb; do
    [[ $(grep -cE "^[0-9a-f]{64}  $file$" SHA256SUMS) == 1 ]] || exit 1
done && [[ $(wc -l < SHA256SUMS | tr -d ' ') == 5 ]] && shasum -a 256 -c SHA256SUMS)
if [[ $target == scratch ]]; then
    for name in bff_drill coresim_drill; do
        exists=$(docker exec "$PG_CONTAINER" psql -X -qAt -U postgres -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='$name'")
        [[ $exists == 0 ]] || { echo "$name already exists; refusing to overwrite" >&2; exit 1; }
    done
fi
if [[ $target == live ]]; then
    for label in "$AGENT_PREFIX.worker" "$AGENT_PREFIX.admin-api" "$AGENT_PREFIX.core-sim" "$AGENT_PREFIX.audit-partitions"; do
        if launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; then launchctl bootout "gui/$(id -u)/$label"; fi
    done
    for port in $BFF_PORTS; do
        label=$AGENT_PREFIX.bff.$port
        if launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; then launchctl bootout "gui/$(id -u)/$label"; fi
    done
fi
for db in bff coresim; do
    name=$db
    [[ $target == live ]] || name=${db}_drill
    exists=$(docker exec "$PG_CONTAINER" psql -X -qAt -U postgres -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='$name'")
    if [[ $target == scratch && $exists != 0 ]]; then echo "$name already exists; refusing to overwrite" >&2; exit 1; fi
    if [[ $target == live && $exists != 0 ]]; then
        docker exec "$PG_CONTAINER" dropdb -U postgres --force "$name"
    fi
    owner=migrator; [[ $db == bff ]] || owner=coresim_migrator
    docker exec "$PG_CONTAINER" createdb -U postgres -O "$owner" "$name"
    docker exec -i "$PG_CONTAINER" pg_restore -U postgres -d "$name" --exit-on-error < "$backup/$db.dump"
    if [[ $target == live ]]; then
        roles='app, admin_app, migrator'; [[ $db == bff ]] || roles='coresim_app, coresim_migrator'
        docker exec "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "REVOKE ALL ON DATABASE $name FROM PUBLIC; GRANT CONNECT ON DATABASE $name TO $roles;"
    fi
    docker exec "$PG_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$name" -c 'SELECT count(*) FROM drizzle.__drizzle_migrations' >/dev/null
done
if [[ $target == live ]]; then
    # AOF takes precedence over RDB at startup; remove it only in the managed volume.
    [[ $(docker inspect -f '{{index .Config.Labels "local.v2.managed"}}' "$REDIS_CONTAINER") == true ]] || { echo 'Unmanaged Redis container' >&2; exit 1; }
    docker stop "$REDIS_CONTAINER" >/dev/null
    docker run --rm --volumes-from "$REDIS_CONTAINER" --entrypoint sh redis:7 -c 'rm -rf /data/appendonlydir /data/appendonly.aof'
    docker cp "$backup/redis.rdb" "$REDIS_CONTAINER:/data/dump.rdb"
    docker run --rm --volumes-from "$REDIS_CONTAINER" --entrypoint sh redis:7 -c 'chown redis:redis /data/dump.rdb && chmod 600 /data/dump.rdb'
    docker start "$REDIS_CONTAINER" >/dev/null
    echo 'Live data restored. Services remain stopped; verify Redis and restart the deployment.'
else
    echo 'Scratch databases restored; Redis was not changed.'
fi
