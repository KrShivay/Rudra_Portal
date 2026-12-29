#!/usr/bin/env bash
set -euo pipefail

onboarding_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
android_root=$(cd "$onboarding_dir/.." && pwd)
repo=$(cd "$android_root/../.." && pwd)
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK directory}"
adb="$ANDROID_HOME/platform-tools/adb"
emulator="$ANDROID_HOME/emulator/emulator"
avd=Pixel_9_Pro
# ONBOARDING_DEVICE=<serial or host:port> runs on that device (e.g. a phone over ADB TCP)
# instead of the AVD; the BFF and OTP relay are then reached through adb reverse.
device=${ONBOARDING_DEVICE:-}
local_root=${LOCAL_ROOT:-"$HOME/.rudra-local"}
local_root=$(cd "$local_root" && pwd)
ca="$local_root/ca/ca.pem"
[[ -x "$adb" ]] || { echo "Install Android SDK platform-tools." >&2; exit 1; }
[[ -n "$device" || -x "$emulator" ]] || { echo "Install the Android emulator or set ONBOARDING_DEVICE." >&2; exit 1; }
[[ -r "$ca" ]] || { echo "Missing local deploy CA at $ca." >&2; exit 1; }

curl --fail --silent --show-error --max-time 10 --noproxy '*' \
    --cacert "$ca" --resolve api.v2.localhost:8443:127.0.0.1 \
    https://api.v2.localhost:8443/readyz >/dev/null

mkdir -p "$onboarding_dir/build/emulator-e2e"
results=$(mktemp -d "$onboarding_dir/build/emulator-e2e/run.XXXXXX")
printf 'Emulator e2e output: %s\n' "$results"
relay_pid=
serial=
reversed=
# 8443: a WebView resolves *.localhost to the device itself, so nginx is tunnelled too.
reverse_ports=(3999 8443)
local_host=10.0.2.2
cleanup() {
    if [[ -n "$reversed" ]]; then
        for port in "${reverse_ports[@]}"; do
            "$adb" -s "$serial" reverse --remove "tcp:$port" >/dev/null 2>&1 || true
        done
    fi
    if [[ -n "$relay_pid" ]]; then
        kill "$relay_pid" 2>/dev/null || true
        wait "$relay_pid" 2>/dev/null || true
    fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

find_avd() {
    local candidate name
    while read -r candidate; do
        name=$("$adb" -s "$candidate" emu avd name 2>/dev/null | tr -d '\r' | head -n 1) || continue
        if [[ "$name" == "$avd" ]]; then
            printf '%s\n' "$candidate"
            return 0
        fi
    done < <("$adb" devices | awk '/^emulator-/ {print $1}')
    return 1
}

"$adb" start-server
if [[ -n "$device" ]]; then
    if [[ "$device" == *:* ]]; then "$adb" connect "$device" >/dev/null; fi
    [[ $("$adb" -s "$device" get-state 2>/dev/null) == device ]] || { echo "Device $device is not connected and authorised." >&2; exit 1; }
    serial=$device
    # A physical device can't use the emulator's 10.0.2.2 host alias.
    local_host=127.0.0.1
elif ! serial=$(find_avd); then
    nohup "$emulator" -avd "$avd" -no-window -no-audio </dev/null >"$results/emulator.log" 2>&1 &
    emulator_pid=$!
fi

deadline=$((SECONDS + 240))
while :; do
    if [[ -z "$serial" ]]; then serial=$(find_avd) || true; fi
    if [[ -n "$serial" && $("$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') == 1 ]]; then
        break
    fi
    if [[ -n "${emulator_pid:-}" ]] && ! kill -0 "$emulator_pid" 2>/dev/null; then
        echo "$avd exited before boot. See $results/emulator.log." >&2
        exit 1
    fi
    if (( SECONDS >= deadline )); then
        echo "Timed out waiting for ${device:-$avd} to boot." >&2
        exit 1
    fi
    sleep 2
done
"$adb" -s "$serial" shell input keyevent KEYCODE_WAKEUP
"$adb" -s "$serial" shell wm dismiss-keyguard

cd "$repo/bff"
LOCAL_ROOT="$local_root" node --import tsx "$onboarding_dir/scripts/otp-relay.mjs" >"$results/otp-relay.log" 2>&1 &
relay_pid=$!
deadline=$((SECONDS + 30))
until grep -qx 'OTP relay ready' "$results/otp-relay.log"; do
    if ! kill -0 "$relay_pid" 2>/dev/null || (( SECONDS >= deadline )); then
        echo "OTP relay failed to start. See $results/otp-relay.log." >&2
        exit 1
    fi
    sleep 0.25
done
reversed=1
for port in "${reverse_ports[@]}"; do
    "$adb" -s "$serial" reverse "tcp:$port" "tcp:$port"
done

# API 36 requires user interaction to install a CA into the user store. Bundle the
# public CA for the BFF domain in this debug build so headless runs need no installer.
cd "$android_root"
touch "$results/gradle-start"
status=0
ANDROID_SERIAL="$serial" ./gradlew :onboarding-demo:connectedDebugAndroidTest "-PonboardingLocalCa=$ca" \
    "-PonboardingLocalHost=$local_host" \
    -Pandroid.testInstrumentationRunnerArguments.class=dev.rd.onboarding.demo.LocalDeployOnboardingTest \
    2>&1 | tee "$results/gradle.log" || status=$?
for kind in reports outputs; do
    source_dir="onboarding-demo/build/$kind/androidTest-results/connected"
    if [[ "$kind" == reports ]]; then source_dir="onboarding-demo/build/reports/androidTests/connected"; fi
    if [[ -d "$source_dir" ]] && [[ -n $(find "$source_dir" -type f -newer "$results/gradle-start" -print -quit) ]]; then
        cp -R "$source_dir" "$results/$kind"
    fi
done
printf 'Emulator e2e output: %s\n' "$results"
exit "$status"
