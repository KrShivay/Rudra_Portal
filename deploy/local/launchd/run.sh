#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/../lib.sh"
# RUNBOOK First bootstrap step 3 and step 5: runtime uses only its own env.
kind=${1:?Expected service kind}
if [[ $kind == admin-api ]]; then cd "$SRV/admin-api/current"; else cd "$SRV/bff/current"; fi
case $kind in
    admin-api) run exec env -i PATH="$PATH" HOME="$HOME" LOG_FILE="$LOG_DIR/admin-api.log" "$NODE_BIN" --env-file="$ETC/rudra-admin/admin-api.env" dist/server.js ;;
    bff) port=${2:?Expected BFF port}; run exec env -i PATH="$PATH" HOME="$HOME" LOG_FILE="$LOG_DIR/bff-$port.log" PORT="$port" TEST_AUTH_HOST_MARKER="$TEST_AUTH_HOST_MARKER" "$NODE_BIN" --max-old-space-size=640 --env-file="$ETC/rudra-bff/bff.env" --env-file-if-exists="$LOCAL_ROOT/runtime/local/otel.env" dist/server.js ;;
    core-sim) run exec env -i PATH="$PATH" HOME="$HOME" LOG_FILE="$LOG_DIR/core-sim.log" DEPLOY_ENV=test NODE_ENV=production "$NODE_BIN" --env-file="$ETC/rudra-bff/core-sim.env" dist/simulator.js ;;
    worker) run exec env -i PATH="$PATH" HOME="$HOME" LOG_FILE="$LOG_DIR/worker.log" TEST_AUTH_HOST_MARKER="$TEST_AUTH_HOST_MARKER" "$NODE_BIN" --env-file="$ETC/rudra-bff/bff.env" --env-file-if-exists="$LOCAL_ROOT/runtime/local/otel.env" dist/worker.js ;;
    audit) run exec env -i PATH="$PATH" HOME="$HOME" "$NODE_BIN" --env-file="$ETC/rudra-bff/migrator.env" migrate.mjs --audit-partitions-only ;;
    *) echo 'Unknown agent' >&2; exit 2 ;;
esac
