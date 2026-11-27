#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ $# == 0 ]] || { echo 'Usage: drill.sh' >&2; exit 2; }
for db in bff_drill coresim_drill; do
    exists=$(docker exec "$PG_CONTAINER" psql -X -qAt -U postgres -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='$db'")
    [[ $exists == 0 ]] || { echo "$db already exists; refusing drill" >&2; exit 1; }
done
start=$SECONDS
backup=$(bash "$(dirname "$0")/backup.sh")
backup_seconds=$((SECONDS - start))
cleanup() {
    for db in bff_drill coresim_drill; do docker exec "$PG_CONTAINER" dropdb -U postgres --if-exists --force "$db" || true; done
}
trap cleanup EXIT
start=$SECONDS
bash "$(dirname "$0")/restore.sh" "$backup" --target scratch
restore_seconds=$((SECONDS - start))
for db in bff coresim; do
    if [[ $db == bff ]]; then
        query="SELECT 'agents|'||count(*) FROM public.agents UNION ALL SELECT 'test_agents|'||count(*) FROM public.test_agents UNION ALL SELECT 'transactions|'||count(*) FROM public.transactions UNION ALL SELECT 'fixture|'||count(*) FROM public.test_agents t JOIN public.agents a ON a.id=t.agent_id;"
    else
        query="SELECT 'wallets|'||count(*) FROM public.wallets UNION ALL SELECT 'transactions|'||count(*) FROM public.transactions UNION ALL SELECT 'ledger_entries|'||count(*) FROM public.ledger_entries;"
    fi
    actual=$(docker exec "$PG_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "${db}_drill" -c "$query")
    [[ $actual == "$(cat "$backup/$db.counts")" ]] || { echo "$db snapshot counts differ" >&2; exit 1; }
done
[[ $(sed -n 's/^fixture|//p' "$backup/bff.counts") -gt 0 ]] || { echo 'No fixture agent is readable' >&2; exit 1; }
size=$(du -sk "$backup" | awk '{print $1}')
cleanup
trap - EXIT
summary="$(date -u '+%Y-%m-%d %H:%M:%S UTC') | backup ${backup_seconds}s | restore ${restore_seconds}s | ${size} KiB | snapshot counts, migrations and fixture passed | $backup"
(umask 077; printf '%s\n' "$summary" | tee -a "$LOCAL_ROOT/backups/drill-log.md")
chmod 600 "$LOCAL_ROOT/backups/drill-log.md"
