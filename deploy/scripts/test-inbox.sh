#!/usr/bin/env bash
# Test server only: print and consume one fixture OTP for Playwright.
# Install as /usr/local/bin/rudra-test-inbox (root:root 755). The SSH key is
# restricted to this script: command="/usr/local/bin/rudra-test-inbox",restrict
# The key's user re-runs it as root through one sudoers rule; root reads bff.env.
set -euo pipefail
marker=/etc/rudra-test-auth
uuid='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
id=${1:-${SSH_ORIGINAL_COMMAND:-}}
if [[ ! $id =~ $uuid ]]; then echo 'Usage: <challenge-uuid>' >&2; exit 2; fi
if [[ ! -f $marker ]]; then echo "Test auth host marker $marker is missing" >&2; exit 1; fi
if (( EUID != 0 )); then exec sudo -n /usr/local/bin/rudra-test-inbox "$id"; fi
exec systemd-run --quiet --wait --pipe --collect \
    --uid=bff --gid=bff --working-directory=/srv/rudra/bff/current \
    --property=EnvironmentFile=/etc/rudra-bff/bff.env \
    --property=NoNewPrivileges=yes /usr/bin/node dist/tools/test-inbox.js "$id"
