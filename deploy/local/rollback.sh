#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
# RUNBOOK Rollback: restore previous code, matching env and frontend releases.
if $DRY_RUN; then bash "$ROOT/deploy/local/activate.sh" --dry-run --rollback; else bash "$ROOT/deploy/local/activate.sh" --rollback; fi
