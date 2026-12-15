#!/usr/bin/env bash
# Opt-in installer for self-hosted Sentry outside the repository (~16 GB RAM required).
set -euo pipefail

SENTRY_SELF_HOSTED_VERSION="${SENTRY_SELF_HOSTED_VERSION:-26.11.0}"
SENTRY_DIR="${SENTRY_DIR:-$HOME/Documents/ai-work/Rudra/sentry-self-hosted}"
REPO_URL="https://github.com/getsentry/self-hosted.git"
DRY_RUN=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      echo "Usage: $0 [--dry-run]"
      echo "Env: SENTRY_SELF_HOSTED_VERSION=$SENTRY_SELF_HOSTED_VERSION SENTRY_DIR=$SENTRY_DIR"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

run_cmd() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "DRY RUN: $*"
  else
    "$@"
  fi
}

run_cmd mkdir -p "$(dirname "$SENTRY_DIR")"

if [[ -d "$SENTRY_DIR/.git" ]]; then
  run_cmd git -C "$SENTRY_DIR" fetch --depth 1 origin "refs/tags/$SENTRY_SELF_HOSTED_VERSION:refs/tags/$SENTRY_SELF_HOSTED_VERSION"
  run_cmd git -C "$SENTRY_DIR" checkout -q "$SENTRY_SELF_HOSTED_VERSION"
else
  run_cmd git clone --branch "$SENTRY_SELF_HOSTED_VERSION" --depth 1 "$REPO_URL" "$SENTRY_DIR"
fi

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "DRY RUN: (cd $SENTRY_DIR && REPORT_SELF_HOSTED_ISSUES=0 ./install.sh --no-report-self-hosted-issues --skip-user-creation)"
  exit 0
fi

cd "$SENTRY_DIR"
REPORT_SELF_HOSTED_ISSUES=0 ./install.sh --no-report-self-hosted-issues --skip-user-creation

echo ""
echo "Sentry self-hosted $SENTRY_SELF_HOSTED_VERSION installed in $SENTRY_DIR."
echo "Next:"
echo "  cd \"$SENTRY_DIR\""
echo "  docker compose up -d"
echo "  docker compose run --rm web createuser --email admin@rudra.local --password '<strong-password>' --superuser --no-input"
