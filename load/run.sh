#!/usr/bin/env bash
set -euo pipefail

profile=${1:-}
if [[ $# != 1 || ! $profile =~ ^(smoke|peak|soak)$ ]]; then
  echo 'Usage: load/run.sh <smoke|peak|soak>' >&2
  exit 2
fi

cd "$(dirname "$0")/.."
root=$PWD
local_root=${LOCAL_ROOT:-"$HOME/.rudra-local"}
port=${HTTPS_PORT:-8443}
if [[ ! $port =~ ^[0-9]{1,5}$ ]] || (( 10#$port < 1 || 10#$port > 65535 )); then
  echo 'HTTPS_PORT must be a valid local deploy port' >&2
  exit 2
fi
port=$((10#$port))
export LOAD_API_ORIGIN="https://api.v2.localhost:$port"
export LOAD_PORTAL_ORIGIN="https://portal.v2.localhost:$port"
export LOAD_PROFILE=$profile
export LOAD_K6_DIAL_ADDRESS=${LOAD_K6_DIAL_ADDRESS:-192.168.5.2}
ca=$local_root/ca/ca.pem

if [[ $(node -p 'process.versions.node.split(".")[0]') != 22 || ! -r $ca ]]; then
  echo 'Node 22 and the local deploy CA are required' >&2
  exit 1
fi
holder_count=$(node -p 'require("./load/profiles.json")[process.env.LOAD_PROFILE].holders')
if [[ $(ulimit -n) != unlimited ]] && (( $(ulimit -n) < holder_count + 128 )); then
  echo "Raise the load generator's open-file limit above $((holder_count + 128))" >&2
  exit 1
fi

image=grafana/k6:1.0.0
docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
umask 077
mkdir -p load/results
results=$(mktemp -d "$root/load/results/$(date -u +%Y%m%dT%H%M%SZ)-$profile-XXXXXX")
sessions_file="$results/k6-sessions.json"
name=rudra-load-${results##*/}
echo "Results: $results"
sse_pid=
k6_pid=
cleanup() {
  if [[ -n $k6_pid ]]; then
    docker stop "$name" >/dev/null 2>&1 || true
    wait "$k6_pid" || true
  fi
  if [[ -n $sse_pid ]]; then
    kill -TERM "$sse_pid" 2>/dev/null || true
    wait "$sse_pid" || true
  fi
  rm -f "$sessions_file"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

NODE_EXTRA_CA_CERTS="$ca" LOAD_SESSIONS_OUT="$sessions_file" \
  node load/sse-holders.mjs "$profile" "$results" &
sse_pid=$!
deadline=$((SECONDS + 480))
while [[ ! -f $results/sse-ready ]]; do
  if ! kill -0 "$sse_pid" 2>/dev/null || (( SECONDS >= deadline )); then
    echo 'SSE holders did not reach target. See sse-summary.json.' >&2
    exit 1
  fi
  sleep 1
done

docker run --rm --name "$name" --network host --user "$(id -u):$(id -g)" \
  -e LOAD_PROFILE -e LOAD_API_ORIGIN -e LOAD_PORTAL_ORIGIN -e LOAD_K6_DIAL_ADDRESS \
  -e LOAD_SESSIONS_FILE=/results/k6-sessions.json \
  -e SSL_CERT_FILE=/rudra-ca.pem \
  -v "$root/load:/load:ro" -v "$results:/results" -v "$ca:/rudra-ca.pem:ro" \
  "$image" run /load/k6/main.js &
k6_pid=$!
status=0
wait "$k6_pid" || status=$?
k6_pid=
kill -TERM "$sse_pid" 2>/dev/null || true
wait "$sse_pid" || { if (( status == 0 )); then status=1; fi; }
sse_pid=
node load/sse-check.mjs "$results/sse-summary.json" || { if (( status == 0 )); then status=1; fi; }
exit "$status"
