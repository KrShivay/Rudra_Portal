#!/usr/bin/env bash
# Start or resize the Colima profile used by the local deployment.
set -euo pipefail

profile=${COLIMA_PROFILE:-default}
cpus=${COLIMA_CPUS:-2}
memory=${COLIMA_MEMORY_GIB:-8}
disk=${COLIMA_DISK_GIB:-}
resize=${COLIMA_RESIZE:-0}
check=false
for arg in "$@"; do
    case $arg in
        --yes) resize=1 ;;
        --check-config) check=true ;;
        *) echo 'Usage: vm.sh [--yes] [--check-config]' >&2; exit 2 ;;
    esac
done
[[ $profile =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || { echo 'Invalid COLIMA_PROFILE' >&2; exit 2; }
for setting in COLIMA_CPUS COLIMA_MEMORY_GIB COLIMA_DISK_GIB; do
    value=${!setting-}
    case $setting in COLIMA_CPUS) value=$cpus ;; COLIMA_MEMORY_GIB) value=$memory ;; esac
    [[ $setting == COLIMA_DISK_GIB && -z $value ]] && continue
    [[ $value =~ ^[0-9]+$ && $value =~ [1-9] ]] || { echo "$setting must be a positive integer" >&2; exit 2; }
done
[[ $resize == 0 || $resize == 1 ]] || { echo 'COLIMA_RESIZE must be 0 or 1' >&2; exit 2; }
$check && { echo "Profile $profile: $cpus CPU, $memory GiB memory${disk:+, $disk GiB disk}"; exit 0; }
command -v colima >/dev/null || { echo 'Missing prerequisite: colima' >&2; exit 1; }
command -v python3 >/dev/null || { echo 'Missing prerequisite: python3' >&2; exit 1; }
if ! listing=$(colima list --json); then
    echo 'Unable to list Colima profiles as JSON; check Colima and Lima before retrying' >&2
    exit 1
fi
if ! info=$(printf '%s\n' "$listing" | python3 -c '
import json, sys
try:
    entries = [json.loads(line) for line in sys.stdin if line.strip()]
    matches = [entry for entry in entries if entry.get("name") == sys.argv[1]]
    if len(matches) > 1:
        raise ValueError("duplicate profile")
    if not matches:
        print("Absent 0 0 0")
    else:
        entry = matches[0]
        status = entry["status"]
        cpu, memory, disk = (entry[key] for key in ("cpus", "memory", "disk"))
        if status not in ("Running", "Stopped") or any(type(n) is not int or n <= 0 for n in (cpu, memory, disk)):
            raise ValueError("unknown status or size")
        print(status, cpu, memory, disk)
except (ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
    print(f"Cannot read Colima profile: {error}", file=sys.stderr)
    sys.exit(1)
' "$profile"); then
    exit 1
fi
read -r status current_cpus current_memory current_disk <<< "$info"
if [[ -n $disk && $status != Absent ]] && ! python3 -c 'import sys; sys.exit(int(sys.argv[1]) * 1073741824 < int(sys.argv[2]))' "$disk" "$current_disk"; then
    echo 'COLIMA_DISK_GIB cannot shrink an existing disk' >&2; exit 1
fi
start=(colima start --profile "$profile" --cpu "$cpus" --memory "$memory")
[[ -z $disk ]] || start+=(--disk "$disk")
if [[ $status == Running ]]; then
    if python3 -c 'import sys; sys.exit(not (int(sys.argv[1]) == int(sys.argv[2]) and int(sys.argv[3]) == int(sys.argv[4]) * 1073741824 and (not sys.argv[5] or int(sys.argv[5]) * 1073741824 == int(sys.argv[6]))))' "$current_cpus" "$cpus" "$current_memory" "$memory" "$disk" "$current_disk"; then
        echo "Colima $profile already has $cpus CPU and $memory GiB memory."
    else
        printf 'Colima %s current: %s CPU, %s bytes memory, %s bytes disk; wanted: %s CPU, %s GiB memory' "$profile" "$current_cpus" "$current_memory" "$current_disk" "$cpus" "$memory"
        [[ -z $disk ]] || printf ', %s GiB disk' "$disk"
        printf '.\nRestarting stops all containers for about a minute; data volumes stay.\n'
        if [[ $resize != 1 ]]; then
            printf 'Run: COLIMA_PROFILE=%q COLIMA_CPUS=%q COLIMA_MEMORY_GIB=%q ' "$profile" "$cpus" "$memory" >&2
            [[ -z $disk ]] || printf 'COLIMA_DISK_GIB=%q ' "$disk" >&2
            printf 'pnpm deploy:local:vm --yes\n' >&2
            exit 1
        fi
        colima stop --profile "$profile"
        "${start[@]}"
    fi
else
    "${start[@]}"
fi
printf 'DOCKER_HOST=unix://%s/.colima/%s/docker.sock\n' "$HOME" "$profile"
