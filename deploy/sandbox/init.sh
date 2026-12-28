#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$DIR/.env"
EXAMPLE_FILE="$DIR/.env.example"
CERTS_DIR="$DIR/certs"

FORCE=false
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=true ;;
    *)
      echo "Usage: bash deploy/sandbox/init.sh [--force]" >&2
      exit 2
      ;;
  esac
done

for cmd in openssl python3; do
  command -v "$cmd" >/dev/null || {
    echo "Missing prerequisite: $cmd" >&2
    exit 1
  }
done

mkdir -p "$CERTS_DIR"

if [[ -f "$ENV_FILE" && "$FORCE" != true ]]; then
  echo "deploy/sandbox/.env already exists (pass --force to regenerate)."
  exit 0
fi

gen_pin() {
  python3 -c 'import secrets, sys
def weak(v):
    steps = {int(b) - int(a) for a, b in zip(v, v[1:])}
    return steps in ({0}, {1}, {-1})
while True:
    v = "%06d" % secrets.randbelow(10**6)
    if not weak(v) and v not in sys.argv[1:]:
        print(v)
        break' "$@"
}

# 18 characters; the fixed prefix guarantees a letter and a digit (8–20 password rule).
gen_password() {
  printf 'a1%s' "$(openssl rand -hex 8)"
}

umask 077
PG_PASS=$(openssl rand -hex 24)
REDIS_PASS=$(openssl rand -hex 24)
SESS_PEPPER=$(openssl rand -hex 32)
ID_PEPPER=$(openssl rand -hex 32)
DATA_KEY=$(openssl rand -hex 32)
ADMIN_PEPPER=$(openssl rand -hex 32)
BOOTSTRAP_TOKEN=$(openssl rand -hex 32)
FIXTURE_PASS=$(gen_password)
FIXTURE_PIN=$(gen_pin)
FIXTURE_TPIN=$(gen_pin "$FIXTURE_PIN")
ADMIN_PASS=$(gen_password)

tmp=$(mktemp "$DIR/.env.XXXXXX")
trap 'rm -f "$tmp"' EXIT

while IFS= read -r line || [[ -n "$line" ]]; do
  case "$line" in
    POSTGRES_PASSWORD=*) printf 'POSTGRES_PASSWORD=%s\n' "$PG_PASS" ;;
    REDIS_PASSWORD=*) printf 'REDIS_PASSWORD=%s\n' "$REDIS_PASS" ;;
    SESSION_PEPPER=*) printf 'SESSION_PEPPER=%s\n' "$SESS_PEPPER" ;;
    IDENTITY_PEPPER_V1=*) printf 'IDENTITY_PEPPER_V1=%s\n' "$ID_PEPPER" ;;
    DATA_KEY_V1=*) printf 'DATA_KEY_V1=%s\n' "$DATA_KEY" ;;
    ADMIN_SESSION_PEPPER=*) printf 'ADMIN_SESSION_PEPPER=%s\n' "$ADMIN_PEPPER" ;;
    ADMIN_BOOTSTRAP_TOKEN=*) printf 'ADMIN_BOOTSTRAP_TOKEN=%s\n' "$BOOTSTRAP_TOKEN" ;;
    TEST_FIXTURE_PASSWORD=*) printf 'TEST_FIXTURE_PASSWORD=%s\n' "$FIXTURE_PASS" ;;
    TEST_FIXTURE_PIN=*) printf 'TEST_FIXTURE_PIN=%s\n' "$FIXTURE_PIN" ;;
    TEST_FIXTURE_TPIN=*) printf 'TEST_FIXTURE_TPIN=%s\n' "$FIXTURE_TPIN" ;;
    ADMIN_FIXTURE_PASSWORD=*) printf 'ADMIN_FIXTURE_PASSWORD=%s\n' "$ADMIN_PASS" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < "$EXAMPLE_FILE" > "$tmp"

mv "$tmp" "$ENV_FILE"
chmod 600 "$ENV_FILE"
echo "Generated $ENV_FILE (git-ignored) and ensured $CERTS_DIR exists."
