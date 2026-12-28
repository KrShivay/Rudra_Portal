#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ( ${1:-} != baseline && ${1:-} != active ) ]]; then
  echo 'Usage: security/run.sh baseline|active' >&2
  exit 2
fi
mode=$1
max_seconds=${SEC_ZAP_MAX_SECONDS:-$([[ $mode == baseline ]] && echo 1800 || echo 5400)}
if [[ ! $max_seconds =~ ^[1-9][0-9]*$ ]]; then
  echo 'SEC_ZAP_MAX_SECONDS must be a positive whole number of seconds.' >&2
  exit 2
fi

cd "$(dirname "$0")/.."
root=$PWD
port=${HTTPS_PORT:-8443}
if [[ ! $port =~ ^[0-9]{1,5}$ ]] || (( 10#$port < 1 || 10#$port > 65535 )); then
  echo 'HTTPS_PORT must be a valid local deploy port' >&2
  exit 2
fi
port=$((10#$port))
if (( port == 443 )); then
  echo 'Use a non-default HTTPS_PORT so ZAP scope matches the request URLs.' >&2
  exit 2
fi

# Match the Mac loopback route used by the local k6 runner.
host_address=${SEC_ZAP_DIAL_ADDRESS:-192.168.5.2}
host_args=()
for host in portal dashboard credit recharge bbps dmt aeps settlement admin api admin-api; do
  host_args+=(--add-host "$host.v2.localhost:$host_address")
done

# Resolve the already-pulled stable image to its immutable SHA-256 image ID.
image_tag=zaproxy/zap-stable:latest
if ! image_id=$(docker image inspect --format '{{.Id}}' "$image_tag"); then
  echo "Local Docker image $image_tag is required." >&2
  exit 1
fi

umask 077
mkdir -p security/results
results=$(mktemp -d "$root/security/results/$(date -u +%Y%m%dT%H%M%SZ)-$mode-XXXXXX")
mkdir -p "$results/home/.java"
container_name="rudra-zap-$(basename "$results")"
env_file=
watchdog_pid=
# Invoked by the EXIT trap.
# shellcheck disable=SC2329
cleanup() {
  if [[ -n $watchdog_pid ]]; then
    kill "$watchdog_pid" 2>/dev/null || true
    wait "$watchdog_pid" 2>/dev/null || true
  fi
  if [[ -n $env_file ]]; then
    rm -f "$env_file"
  fi
}
trap cleanup EXIT
printf 'image=%s\nhttps_port=%s\n' "$image_id" "$port" > "$results/run.txt"
echo "Results written to $results"

# ZAP's upstream TLS handling accepts the local certificate.
plan=baseline.yaml
plan_dir=$results/plan
reports=(baseline.html baseline.json baseline.sarif.json)
extra_args=()
if [[ $mode == active ]]; then
  # Fixture sessions only; fixtures.sh --reset revokes them, so run when nobody is reviewing.
  node security/zap/login.mjs
  plan=api-active.yaml
  reports=(active.html active.json active.sarif.json)
  # Pass cookies through a private env file removed on exit, not the command line.
  env_file=$results/.session.env
  # shellcheck disable=SC2016
  node -e '
    const s = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
    if (!s.bff?.cookie || !s.admin?.cookie) throw new Error("session.json is missing a cookie");
    console.log(`RUDRA_ZAP_BFF_COOKIE=${s.bff.cookie}\nRUDRA_ZAP_ADMIN_COOKIE=${s.admin.cookie}`);
  ' security/results/session.json > "$env_file"
  extra_args=(--env-file "$env_file" -v "$root/contracts:/zap/contracts:ro")
fi
# ZAP validates URLs before substituting variables, so render only the port; cookies stay placeholders.
mkdir -p "$plan_dir"
sed "s/\${RUDRA_ZAP_PORT}/$port/g" "$root/security/zap/$plan" > "$plan_dir/$plan"

status=0
(
  trap 'kill "$sleep_pid" 2>/dev/null || true; exit' TERM
  sleep "$max_seconds" &
  sleep_pid=$!
  wait "$sleep_pid"
  touch "$results/.timed-out"
  if ! docker kill "$container_name" >/dev/null 2>&1; then
    rm -f "$results/.timed-out"
  fi
) &
watchdog_pid=$!
# Uninstall the client add-on, which creates a Firefox profile; these plans need no browser.
docker run --rm --name "$container_name" --pull never --network host --user "$(id -u):$(id -g)" \
  "${host_args[@]}" ${extra_args[@]+"${extra_args[@]}"} -e "RUDRA_ZAP_PORT=$port" \
  -e HOME=/zap/wrk/home -e JAVA_TOOL_OPTIONS=-Djava.util.prefs.userRoot=/zap/wrk/home/.java \
  -v "$plan_dir:/zap/plans:ro" -v "$results:/zap/wrk:rw" \
  "$image_id" zap.sh -cmd -silent -dir /tmp/rudra-zap -addonuninstall client -autorun "/zap/plans/$plan" \
  2>&1 | tee "$results/zap.log" || status=$?

if [[ -e $results/.timed-out ]]; then
  wait "$watchdog_pid" || true
  watchdog_pid=
  if [[ -e $results/.timed-out ]]; then
    echo "ZAP exceeded $max_seconds seconds and was stopped. See $results/zap.log." >&2
    exit 1
  fi
fi

if (( status == 0 || status == 2 )); then
  for report in "${reports[@]}"; do
    if [[ ! -s $results/$report ]]; then
      echo "Missing report $report. See $results/zap.log." >&2
      exit 1
    fi
  done
fi
exit "$status"
