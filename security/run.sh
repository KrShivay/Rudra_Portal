#!/usr/bin/env bash
set -euo pipefail

if [[ ! "$*" =~ ^(baseline|active (api|admin|manager|sales|kyc|app|field|sdk|onboarding))$ ]]; then
  echo 'Usage: security/run.sh baseline | active <api|admin|manager|sales|kyc|app|field|sdk|onboarding>' >&2
  exit 2
fi
mode=$1
target=${2:-}
max_seconds=${SEC_ZAP_MAX_SECONDS:-$([[ $mode == baseline ]] && echo 1800 || echo 4800)}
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
for host in portal dashboard credit recharge bbps dmt aeps settlement sales admin api admin-api; do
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
results=$(mktemp -d "$root/security/results/$(date -u +%Y%m%dT%H%M%SZ)-$mode${target:+-$target}-XXXXXX")
mkdir -p "$results/home/.java"
container_name="rudra-zap-$(basename "$results")"
env_file=
login_pid=
watchdog_pid=
# Invoked by the EXIT trap.
# shellcheck disable=SC2329
cleanup() {
  if [[ -n $watchdog_pid ]]; then
    kill "$watchdog_pid" 2>/dev/null || true
    wait "$watchdog_pid" 2>/dev/null || true
  fi
  if [[ -n $login_pid ]]; then
    kill "$login_pid" 2>/dev/null || true
    wait "$login_pid" 2>/dev/null || true
  fi
  rm -f "$results/.token" "$results/.token.new"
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
  # The admin role cannot read credit requests, support tickets or IIBF certificates; the manager can.
  plan=api-active.yaml
  reports=(active.html active.json active.sarif.json)
  # Pass cookies through a private env file removed on exit, not the command line.
  env_file=$results/.session.env
  if [[ $target =~ ^(app|field|sdk|onboarding)$ ]]; then
    # Keeps the short-lived token fresh in the results folder that ZAP reads.
    node security/zap/login.mjs "$target" "$results/.token" &
    login_pid=$!
    until [[ -s $results/.token ]]; do
      kill -0 "$login_pid" 2>/dev/null || { echo 'The fixture sign-in failed.' >&2; exit 1; }
      sleep 0.5
    done
    echo 'RUDRA_ZAP_TOKEN_FILE=/zap/wrk/.token' > "$env_file"
  else
    node security/zap/login.mjs "$target"
    # shellcheck disable=SC2016
    node -e '
      const s = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
      if (!s.cookie) throw new Error("session.json is missing the cookie");
      console.log(`RUDRA_ZAP_COOKIE=${s.cookie}`);
    ' security/results/session.json > "$env_file"
  fi
  extra_args=(--env-file "$env_file" -v "$root/contracts:/zap/contracts:ro" -v "$root/security/zap/x-geo-sender.js:/zap/scripts/x-geo-sender.js:ro")
fi
# ZAP validates URLs before substituting variables, so render only the port; cookies stay placeholders.
mkdir -p "$plan_dir"
if [[ $target =~ ^(kyc|app|field|sdk|onboarding)$ ]]; then
  node security/zap/surface-plan.mjs "$target" "$port" "$plan_dir"
else
  # Keep only the plan blocks of the scanned surface; the manager uses the staff API too.
  keep=${target/manager/admin}
  drop=()
  for surface in api admin sales; do
    [[ $surface == "$keep" ]] || drop+=(-e "/# only $surface\$/,/# end $surface\$/d")
  done
  sed -e "s/\${RUDRA_ZAP_PORT}/$port/g" "${drop[@]}" \
    "$root/security/zap/$plan" > "$plan_dir/$plan"
fi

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
  "$image_id" bash -c 'zap.sh "$@"; code=$?; cp /tmp/rudra-zap/zap.log /zap/wrk/zap-internal.log; exit "$code"' zap \
  -cmd -silent -dir /tmp/rudra-zap -addonuninstall client -autorun "/zap/plans/$plan" \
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
  if [[ $mode == active ]] && grep 'Difference in response code' "$results/zap.log" >&2; then
    echo "The scan was not signed in from start to end. See $results/zap.log." >&2
    exit 1
  fi
  # A time limit ends the scan early without an error, so report every rule it cut.
  if grep -E 'stopped host/plugin|skipped .*(exceed|time)' "$results/zap-internal.log" >&2; then
    echo "The scan is incomplete: a time limit stopped the rules above. See $results/zap-internal.log." >&2
    exit 1
  fi
fi
exit "$status"
