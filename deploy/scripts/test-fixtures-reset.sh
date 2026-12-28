#!/usr/bin/env bash
# Test server only: restore every registered fixture agent (test-agents.sh --reset).
# Install as /usr/local/bin/rudra-test-fixtures-reset (root:root 755). The SSH key is
# restricted to this script: command="/usr/local/bin/rudra-test-fixtures-reset",restrict
# It takes no arguments, so the key can only reset fixtures; it cannot read OTPs or
# create, change or list anything else. The key's user re-runs it as root through one
# sudoers rule; root reads the fixture credentials.
set -euo pipefail
marker=/etc/rudra-test-auth
if [[ $# -gt 0 || -n ${SSH_ORIGINAL_COMMAND:-} ]]; then echo 'Usage: no arguments' >&2; exit 2; fi
if [[ ! -f $marker ]]; then echo "Test auth host marker $marker is missing" >&2; exit 1; fi
if (( EUID != 0 )); then exec sudo -n /usr/local/bin/rudra-test-fixtures-reset; fi
# One reset at a time; a second caller waits up to 60 seconds.
exec 9>/run/rudra-test-fixtures-reset.lock
flock -w 60 9
# Later EnvironmentFile entries override earlier ones (migrator DATABASE_URL wins).
systemd-run --quiet --wait --pipe --collect \
    --uid=bff --gid=bff --working-directory=/srv/rudra/bff/current \
    --property=EnvironmentFile=/etc/rudra-bff/bff.env \
    --property=EnvironmentFile=/etc/rudra-bff/migrator.env \
    --property=EnvironmentFile=/etc/rudra-bff/test-fixtures.env \
    --property=NoNewPrivileges=yes /usr/bin/node dist/tools/test-agents.js --reset
