#!/usr/bin/env bash
# CI uses an empty test emulator, never a personal journal.
set -euo pipefail
cd "$(dirname "$0")/.."
adb install build/LoanMaster-Demo.apk
adb shell am start -W -n ke.kabete.loanmaster.demo/ke.kabete.loanmaster.MainActivity
wait_for() {
  for attempt in {1..12}; do
    adb shell uiautomator dump /sdcard/lm.xml >/dev/null || continue
    adb exec-out cat /sdcard/lm.xml > build/screen.xml
    if grep -q "$1" build/screen.xml; then return 0; fi
    sleep 1
  done
  adb logcat -d -t 200 | grep -E 'AndroidRuntime|chromium|loanmaster' || true
  return 1
}
wait_for 'Explore demo account'
adb exec-out screencap -p > build/welcome.png
coords=$(python3 - <<'PY'
import re,xml.etree.ElementTree as ET
for el in ET.parse('build/screen.xml').iter():
    if "Explore demo account" in el.get("text","")+el.get("content-desc",""):
        l,t,r,b=map(int,re.findall("[0-9]+",el.get("bounds")))
        print((l+r)//2,(t+b)//2)
        break
else: raise ValueError("Missing demo button")
PY
)
adb shell input tap $coords
wait_for 'Amani'
adb exec-out screencap -p > build/overview.png
grep -q '185,000' build/screen.xml
