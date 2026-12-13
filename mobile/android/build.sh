#!/usr/bin/env bash
# Build without Gradle or network downloads. From mobile/ run bash android/build.sh [live.json].
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-$HOME/Android/Sdk}"
tools="$sdk/build-tools/${BUILD_TOOLS:-$(ls "$sdk/build-tools" | sort -V | tail -1)}"
android="$sdk/platforms/android-36/android.jar"
test -f "$android"
node build.mjs "$@"
mkdir -p build
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/res/drawable-nodpi" "$tmp/classes" "$tmp/dex"
cp web/icon-192.png "$tmp/res/drawable-nodpi/icon.png"
assets=dist
name=LoanMaster-Demo
sources=(android/MainActivity.java)
if [ "$#" -eq 0 ]; then
  node offline.mjs
  assets="$tmp/assets"
  mkdir "$assets"
  cp build/LoanMaster-Demo.html "$assets/"
  sed -e '/android.permission.INTERNET/d' \
    -e 's/package="ke.kabete.loanmaster"/package="ke.kabete.loanmaster.v2.demo"/' \
    -e 's/android:label="LoanMaster"/android:label="LoanMaster Demo 2"/' \
    android/AndroidManifest.xml > "$tmp/AndroidManifest.xml"
  if [ "${PORTAL_TEST:-0}" = 1 ]; then
    name=LoanMaster-Test
    sources+=(tests/PortalSmoke.java)
    sed -i '/<\/manifest>/i\    <instrumentation android:name="ke.kabete.loanmaster.PortalSmoke" android:targetPackage="ke.kabete.loanmaster.v2.demo"/>' "$tmp/AndroidManifest.xml"
  fi
else
  cp android/AndroidManifest.xml "$tmp/AndroidManifest.xml"
fi
"$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
"$tools/aapt2" link --manifest "$tmp/AndroidManifest.xml" -I "$android" \
  -A "$assets" -o "$tmp/app.apk" "$tmp/res.zip"
javac --release 11 -classpath "$android" -d "$tmp/classes" "${sources[@]}"
"$tools/d8" --min-api 26 --lib "$android" --output "$tmp/dex" "$tmp"/classes/ke/kabete/loanmaster/*.class
jar uf "$tmp/app.apk" -C "$tmp/dex" classes.dex
"$tools/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
if [ "$#" -ne 0 ]; then
  cp "$tmp/aligned.apk" build/LoanMaster-unsigned.apk
  echo "Sign build/LoanMaster-unsigned.apk with the association's own release key."
  exit 0
fi
# Disposable demo key. Never use it for a real deployment.
keytool -genkeypair -keystore "$tmp/demo.jks" -storepass demo-only -keypass demo-only \
  -alias demo -keyalg RSA -keysize 2048 -validity 365 -dname "CN=LoanMaster Offline Demo" >/dev/null
"$tools/apksigner" sign --ks "$tmp/demo.jks" --ks-pass pass:demo-only \
  --out "build/$name.apk" "$tmp/aligned.apk"
"$tools/apksigner" verify --verbose "build/$name.apk"
"$tools/aapt" dump permissions "build/$name.apk"
