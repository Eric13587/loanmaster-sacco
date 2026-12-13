#!/usr/bin/env bash
# Run only in a fresh emulator. This instrumented demo never gets distributed.
set -euo pipefail
cd "$(dirname "$0")/.."
# Locally require an explicit disposable target. The CI workflow provisions
# exactly one fresh emulator. Never let adb default to a plugged-in phone.
serial=${ANDROID_SERIAL:-}
if [[ -z "$serial" && ${GITHUB_ACTIONS:-} == true ]]; then
  serial=$(adb devices | awk '$1 ~ /^emulator-[0-9]+$/ && $2 == "device" {print $1}')
fi
if ! [[ "$serial" =~ ^emulator-[0-9]+$ ]] ||
    ! [[ "$(adb -s "$serial" shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]; then
  echo "Set ANDROID_SERIAL to one fresh disposable Android emulator." >&2
  exit 1
fi
package=ke.kabete.loanmaster.v31.demo
if adb -s "$serial" shell pm path "$package" | grep '^package:' >/dev/null; then
  echo "This emulator already has Demo 3.1. Use a fresh emulator." >&2
  exit 1
fi
PORTAL_TEST=1 bash android/build.sh
adb -s "$serial" install --no-incremental build/LoanMaster-Test.apk
adb -s "$serial" shell am instrument -w "$package/ke.kabete.loanmaster.PortalSmoke" > build/result.txt &
job=$!
sleep 3
if adb -s "$serial" shell dumpsys window | grep -E "mCurrentFocus=.* $package/" >/dev/null; then
  adb -s "$serial" exec-out screencap -p > build/overview.png
fi
wait "$job"
cat build/result.txt
grep -q 'portal=passed' build/result.txt
