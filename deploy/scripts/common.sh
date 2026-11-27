#!/usr/bin/env bash
set -euo pipefail
# Shared local argument validation; never enable xtrace around secret handling.
DRY_RUN=false
if [[ ${1:-} == --dry-run ]]; then DRY_RUN=true; shift; fi
export ROOT
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
run() {
    if $DRY_RUN; then printf 'DRY RUN:'; printf ' %q' "$@"; printf '\n'; else "$@"; fi
}
validate_target() {
    : "${DEPLOY_HOST:?Set DEPLOY_HOST to the SSH user@host}"
    [[ $DEPLOY_HOST =~ ^[a-zA-Z0-9_@.-]+$ && $DEPLOY_HOST != -* ]] || { echo 'Invalid SSH target' >&2; exit 2; }
    [[ $RELEASE =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ && $RELEASE != current ]] || { echo 'Invalid RELEASE' >&2; exit 2; }
    [[ $DEPLOY_ROOT =~ ^/[a-zA-Z0-9/_-]+$ && $DEPLOY_ROOT != / ]] || { echo 'Invalid DEPLOY_ROOT' >&2; exit 2; }
    [[ $KEEP_RELEASES =~ ^[1-9][0-9]*$ ]] || { echo 'KEEP_RELEASES must be positive' >&2; exit 2; }
}
