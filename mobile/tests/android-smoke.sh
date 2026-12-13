#!/usr/bin/env bash
# Run only in a fresh emulator. This instrumented demo never gets distributed.
set -euo pipefail
cd "$(dirname "$0")/.."
PORTAL_TEST=1 bash android/build.sh
adb install --no-incremental build/LoanMaster-Test.apk
adb shell am instrument -w ke.kabete.loanmaster.v2.demo/ke.kabete.loanmaster.PortalSmoke > build/result.txt &
job=$!
sleep 3
adb exec-out screencap -p > build/overview.png
wait "$job"
cat build/result.txt
if ! grep -q 'portal=passed' build/result.txt; then
  adb logcat -d | grep -E 'chromium|AndroidRuntime.*Exception|Activity.*loanmaster' | tail -40 || true
  exit 1
fi
