#!/usr/bin/env bash
set -euo pipefail
base=$1 release=$2 keep=$3
cd "$base"
# A lock also prevents overlapping deploys from pruning each other's releases.
exec 9>.deploy.lock
flock -n 9
old=$(readlink current || true)
ln -s "$release" .current-next
mv -Tf .current-next current
# Retain N newest releases PLUS current/previous even during rollback.
count=0
while IFS= read -r candidate; do
    count=$((count + 1))
    if (( count > keep )) && [[ $candidate != "$release" && $candidate != "$old" ]]; then
        rm -rf -- "$candidate"
    fi
done < <(find . -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' | sort -nr | cut -d' ' -f2-)
