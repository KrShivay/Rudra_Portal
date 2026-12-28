#!/usr/bin/env bash
set -euo pipefail

onboarding_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
android_root=$(cd "$onboarding_dir/.." && pwd)
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK directory}"
adb="$ANDROID_HOME/platform-tools/adb"
emulator="$ANDROID_HOME/emulator/emulator"
avd=Pixel_9_Pro
# ONBOARDING_DEVICE=<serial or host:port> runs on that device (e.g. a phone over ADB TCP)
# instead of the AVD.
device=${ONBOARDING_DEVICE:-}
out_dir=${1:-"$onboarding_dir/build/sdk-screens"}
mkdir -p "$onboarding_dir/build"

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
serial=
if [[ -n "$device" ]]; then
    if [[ "$device" == *:* ]]; then "$adb" connect "$device" >/dev/null; fi
    [[ $("$adb" -s "$device" get-state 2>/dev/null) == device ]] || { echo "Device $device is not connected and authorised." >&2; exit 1; }
    serial=$device
elif ! serial=$(find_avd); then
    nohup "$emulator" -avd "$avd" -no-window -no-audio </dev/null >"$onboarding_dir/build/emulator-screenshots.log" 2>&1 &
    emulator_pid=$!
    deadline=$((SECONDS + 240))
    while :; do
        serial=$(find_avd) || true
        if [[ -n "$serial" && $("$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') == 1 ]]; then
            break
        fi
        if ! kill -0 "$emulator_pid" 2>/dev/null || (( SECONDS >= deadline )); then
            echo "Timed out waiting for $avd to boot." >&2
            exit 1
        fi
        sleep 2
    done
fi

"$adb" -s "$serial" shell input keyevent KEYCODE_WAKEUP
"$adb" -s "$serial" shell wm dismiss-keyguard

cd "$android_root"
ANDROID_SERIAL="$serial" ./gradlew :onboarding-demo:installDebug :onboarding-demo:installDebugAndroidTest

"$adb" -s "$serial" shell rm -rf /sdcard/Android/data/dev.rd.onboarding.demo/files/sdk-screens
instrument_out=$("$adb" -s "$serial" shell am instrument -w -e class dev.rd.onboarding.demo.SdkScreenshotTest \
    dev.rd.onboarding.demo.test/androidx.test.runner.AndroidJUnitRunner)
printf '%s\n' "$instrument_out"
grep -q '^OK (' <<<"$instrument_out"

mkdir -p "$out_dir"
rm -f "$out_dir"/*.png
"$adb" -s "$serial" pull /sdcard/Android/data/dev.rd.onboarding.demo/files/sdk-screens/. "$out_dir"
ls -1 "$out_dir"/*.png
