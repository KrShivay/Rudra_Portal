#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ $# == 0 ]] || { echo 'Usage: backup.sh' >&2; exit 2; }
umask 077
base=$LOCAL_ROOT/backups
case "$base/" in "$ROOT/"*) echo 'Backups must be outside the repository' >&2; exit 1 ;; esac
mkdir -p "$base"
case "$(cd "$base" && pwd -P)/" in "$ROOT/"*) echo 'Backups must be outside the repository' >&2; exit 1 ;; esac
chmod 700 "$base"
keep=${BACKUP_KEEP:-7}
[[ $keep =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid BACKUP_KEEP' >&2; exit 2; }
lock=$base/.backup-lock
mkdir "$lock" || { echo 'Backup already running' >&2; exit 1; }
work=$(mktemp -d "$base/.pending.XXXXXXXX")
pid=
cleanup() {
    if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
    rm -rf "$work" "$lock"
}
trap cleanup EXIT
for db in bff coresim; do
    mkfifo "$work/input"
    docker exec -i "$PG_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" < "$work/input" > "$work/snapshot" &
    pid=$!
    exec 3> "$work/input"
    if [[ $db == bff ]]; then
        counts="SELECT 'agents|'||count(*) FROM public.agents UNION ALL SELECT 'test_agents|'||count(*) FROM public.test_agents UNION ALL SELECT 'transactions|'||count(*) FROM public.transactions UNION ALL SELECT 'fixture|'||count(*) FROM public.test_agents t JOIN public.agents a ON a.id=t.agent_id;"
    else
        counts="SELECT 'wallets|'||count(*) FROM public.wallets UNION ALL SELECT 'transactions|'||count(*) FROM public.transactions UNION ALL SELECT 'ledger_entries|'||count(*) FROM public.ledger_entries;"
    fi
    printf '%s\n' 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;' 'SELECT pg_export_snapshot();' "$counts" "SELECT 'READY';" >&3
    deadline=$((SECONDS + 60))
    until grep -q '^READY$' "$work/snapshot"; do
        kill -0 "$pid" 2>/dev/null || { echo "Snapshot query failed for $db" >&2; exit 1; }
        (( SECONDS < deadline )) || { echo 'Snapshot timed out' >&2; exit 1; }
        sleep 1
    done
    snapshot=$(head -n 1 "$work/snapshot")
    [[ $snapshot =~ ^[0-9A-Fa-f-]+$ ]] || { echo 'Invalid snapshot' >&2; exit 1; }
    sed '1d;$d' "$work/snapshot" > "$work/$db.counts"
    docker exec "$PG_CONTAINER" pg_dump -U postgres -Fc --snapshot="$snapshot" "$db" > "$work/$db.dump"
    printf '%s\n' 'COMMIT;' '\q' >&3
    exec 3>&-
    wait "$pid"; pid=
    rm "$work/input" "$work/snapshot"
done
redis_url=$(sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/local.env.enc" | sed -n 's/^REDIS_URL=//p')
password=$(sed -E 's#^redis://:([^@]*)@.*#\1#' <<< "$redis_url")
[[ -n $password && $password != "$redis_url" ]] || { echo 'Cannot read Redis password' >&2; exit 1; }
redis() { docker exec -e REDISCLI_AUTH="$password" "$REDIS_CONTAINER" redis-cli --no-auth-warning --raw "$@"; }
[[ $(redis INFO persistence | tr -d '\r' | sed -n 's/^rdb_bgsave_in_progress://p') == 0 ]] || { echo 'Redis save already running' >&2; exit 1; }
[[ $(redis BGSAVE) == 'Background saving started' ]] || { echo 'Redis BGSAVE failed' >&2; exit 1; }
deadline=$((SECONDS + 120))
while [[ $(redis INFO persistence | tr -d '\r' | sed -n 's/^rdb_bgsave_in_progress://p') != 0 ]]; do
    (( SECONDS < deadline )) || { echo 'Redis save timed out' >&2; exit 1; }
    sleep 1
done
[[ $(redis INFO persistence | tr -d '\r' | sed -n 's/^rdb_last_bgsave_status://p') == ok ]] || { echo 'Redis save failed' >&2; exit 1; }
docker cp "$REDIS_CONTAINER:/data/dump.rdb" "$work/redis.rdb"
chmod 600 "$work"/*
(cd "$work" && shasum -a 256 bff.dump bff.counts coresim.dump coresim.counts redis.rdb > SHA256SUMS)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dest=$base/$stamp
[[ ! -e $dest ]] || { echo 'Backup timestamp already exists' >&2; exit 1; }
mv "$work" "$dest"
printf '# TYPE rd_backup_last_success_timestamp_seconds gauge\nrd_backup_last_success_timestamp_seconds %s\n' "$(date -u +%s)" > "$base/.backup.prom.tmp"
mv "$base/.backup.prom.tmp" "$base/backup.prom"
find "$base" -mindepth 1 -maxdepth 1 -type d -name '????????T??????Z' | LC_ALL=C sort -r | awk -v keep="$keep" 'NR > keep' | while IFS= read -r old; do rm -rf "$old"; done
printf '%s\n' "$dest"
