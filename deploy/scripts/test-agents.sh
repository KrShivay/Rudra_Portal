#!/usr/bin/env bash
# Test server only, as root: create fixture agents, or restore them with --reset.
# Uses the migrator DB role (fixtures write agent tables) and the root-only
# /etc/rudra-bff/test-fixtures.env for fixture credentials.
set -euo pipefail
marker=/etc/rudra-test-auth
if [[ ! -f $marker ]]; then echo "Test auth host marker $marker is missing" >&2; exit 1; fi
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --reset ) ]]; then echo 'Usage: test-agents.sh [--reset]' >&2; exit 2; fi
# Later EnvironmentFile entries override earlier ones (migrator DATABASE_URL wins).
exec systemd-run --quiet --wait --pipe --collect \
    --uid=bff --gid=bff --working-directory=/srv/rudra/bff/current \
    --property=EnvironmentFile=/etc/rudra-bff/bff.env \
    --property=EnvironmentFile=/etc/rudra-bff/migrator.env \
    --property=EnvironmentFile=/etc/rudra-bff/test-fixtures.env \
    --property=NoNewPrivileges=yes /usr/bin/node dist/tools/test-agents.js "$@"
