#!/usr/bin/env bash
# Print the newest OTP the local test sender stored for a fixture mobile or a fictional
# applicant email (@example.test), for manual testing. Reading consumes that inbox copy
# (single use, like the server's test-inbox helper); the BFF still verifies the code
# normally. Only fixture mobiles and @example.test emails ever receive inbox codes.
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
target=${1:-}
# Same recipient keys as the BFF test inbox: the mobile, or `email:<lowercase address>`.
if [[ $target =~ ^[6-9][0-9]{9}$ ]]; then
    recipient=$target
elif [[ $target =~ ^[A-Za-z0-9._+-]{1,40}@[Ee][Xx][Aa][Mm][Pp][Ll][Ee]\.[Tt][Ee][Ss][Tt]$ ]]; then
    recipient="email:$(tr '[:upper:]' '[:lower:]' <<<"$target")"
else
    echo 'Usage: otp.sh <10-digit fixture mobile | name@example.test>' >&2; exit 2
fi
env_line=$(sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/local.env.enc" |
    grep -E '^(REDIS_URL|DEPLOY_ENV)=' | tr '\n' ' ')
redis_url=$(sed -E 's/.*REDIS_URL=([^ ]*).*/\1/' <<<"$env_line")
deploy_env=$(sed -nE 's/.*DEPLOY_ENV=([^ ]*).*/\1/p' <<<"$env_line")
# activate.sh only accepts DEPLOY_ENV=test for the local deploy.
deploy_env=${deploy_env:-test}
password=$(sed -E 's#^redis://:([^@]*)@.*#\1#' <<<"$redis_url")
[[ -n $password && $password != "$redis_url" ]] || { echo 'Cannot read the local Redis password' >&2; exit 1; }
prefix="bff:$deploy_env:"
# No stdin: inside the `while read` loop below, `docker exec -i` would swallow the remaining IDs.
cli() { docker exec -e REDISCLI_AUTH="$password" "$REDIS_CONTAINER" redis-cli --no-auth-warning --raw "$@" </dev/null; }
index="${prefix}test-sms:index:$(printf '%s' "$recipient" | shasum -a 256 | cut -d' ' -f1)"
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
