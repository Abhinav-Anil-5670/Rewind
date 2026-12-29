#!/usr/bin/env bash
# From the repository root after running the Expo Android Gradle wrapper.
# Builds a stand-alone instrumentation APK with no app or release credentials.
set -euo pipefail
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
serial=${1:?Pass an emulator serial, for example emulator-5554}
[[ "$serial" =~ ^emulator-[0-9]+$ ]] || { echo "Only disposable emulators are supported"; exit 1; }
sdk="$ANDROID_HOME"
bt="$sdk/build-tools/37.0.0"
jar="$sdk/platforms/android-35/android.jar"
gradle="${GRADLE_USER_HOME:-$HOME/.gradle}"
libs=("$gradle"/wrapper/dists/gradle-9.4.1-bin/*/gradle-9.4.1/lib)
lib=${libs[0]}
stdlib="$lib/kotlin-stdlib-2.3.0.jar"
[[ -f "$stdlib" && -f "$jar" && -x "$bt/d8" ]] || {
  echo "Need Gradle 9.4.1 wrapper cache, Android Platform 35 and Build Tools 37.0.0"
  exit 1
}
mkdir -p .expo
out=$(mktemp -d .expo/widget-checks.XXXXXX)
java -cp "$lib/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-reflect -no-stdlib \
  -classpath "$stdlib:$jar" -d "$out/checks.jar" \
  modules/rewind-folder/android/src/main/java/app/rewind/widgets/{WidgetState,WidgetStore,CommandGate,MiniModel,WidgetArt,PlaybackClock,PocketLayout,RecentCards}.kt \
  tests/android/WidgetChecks.kt
"$bt/d8" --min-api 24 --lib "$jar" --output "$out" "$out/checks.jar" "$stdlib"
cd "$out"
cat > AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="local.rewind.widgetchecks">
  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35"/>
  <application android:debuggable="true" android:allowBackup="false"/>
  <instrumentation android:name="app.rewind.widgets.WidgetChecks" android:targetPackage="local.rewind.widgetchecks"/>
</manifest>
XML
"$bt/aapt2" link -o checks.apk -I "$jar" --manifest AndroidManifest.xml
zip -q checks.apk classes.dex
# Use the standard generated Android debug keystore, never a release key.
debugKey=${ANDROID_DEBUG_KEYSTORE:-../../android/app/debug.keystore}
"$bt/apksigner" sign --ks "$debugKey" --ks-pass env:ANDROID_DEBUG_STORE_PASSWORD checks.apk
adb -s "$serial" install -r checks.apk
adb -s "$serial" shell am instrument -w local.rewind.widgetchecks/app.rewind.widgets.WidgetChecks | tee result.log
grep -q 'result=PASS pocket, classic clock, mini, artwork, state, commands, configuration' result.log
