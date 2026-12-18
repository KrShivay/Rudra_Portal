#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../bff"
runtime=${LOCAL_ROOT:-"$HOME/.rudra-local"}/etc/rudra-bff
node --env-file="$runtime/bff.env" --env-file="$runtime/migrator.env" \
  --env-file="$runtime/core-sim.env" --import tsx scripts/seed-load.ts "$@"
