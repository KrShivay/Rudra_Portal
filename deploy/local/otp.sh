#!/usr/bin/env bash
# Print the newest OTP the local test sender stored for a fixture mobile, for manual browser
# testing. Reading consumes that inbox copy (single use, like the server's test-inbox helper);
# the BFF still verifies the code normally. Only fixture mobiles ever receive inbox codes.
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
mobile=${1:-}
if [[ ! $mobile =~ ^[6-9][0-9]{9}$ ]]; then echo 'Usage: otp.sh <10-digit fixture mobile>' >&2; exit 2; fi
env_line=$(sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/local.env.enc" |
    grep -E '^(REDIS_URL|DEPLOY_ENV)=' | tr '\n' ' ')
redis_url=$(sed -E 's/.*REDIS_URL=([^ ]*).*/\1/' <<<"$env_line")
deploy_env=$(sed -nE 's/.*DEPLOY_ENV=([^ ]*).*/\1/p' <<<"$env_line")
deploy_env=${deploy_env:-local}
password=$(sed -E 's#^redis://:([^@]*)@.*#\1#' <<<"$redis_url")
[[ -n $password && $password != "$redis_url" ]] || { echo 'Cannot read the local Redis password' >&2; exit 1; }
prefix="bff:$deploy_env:"
cli() { docker exec -i -e REDISCLI_AUTH="$password" "$REDIS_CONTAINER" redis-cli --no-auth-warning --raw "$@"; }
index="${prefix}test-sms:index:$(printf '%s' "$mobile" | shasum -a 256 | cut -d' ' -f1)"
deadline=$((SECONDS + 10))
while :; do
    newest='' best=-1
    while IFS= read -r id; do
        [[ $id =~ ^[0-9a-f-]{36}$ ]] || continue
        ttl=$(cli TTL "${prefix}test-sms:$id")
        if (( ttl > best )); then best=$ttl newest=$id; fi
    done < <(cli SMEMBERS "$index")
    if [[ -n $newest && $best -gt 0 ]]; then
        code=$(cli GETDEL "${prefix}test-sms:$newest")
        if [[ $code =~ ^[0-9]{6}$ ]]; then echo "$code (expires in ${best}s)"; exit 0; fi
    fi
    if (( SECONDS >= deadline )); then break; fi
    sleep 0.25
done
echo 'No unread OTP (expired, already read, or not delivered)' >&2
exit 1
