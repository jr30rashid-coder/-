#!/usr/bin/env bash
set -euo pipefail

APK_PATH="dist-apk/OurFreeModel-Android-v2.9.10.apk"
echo "::notice title=EmulatorBoot::Android 14 (API 34) emulator booted; starting adb install"

for i in 1 2 3 4 5 6 7 8 9 10; do
  BOOT_OK=$(adb shell getprop sys.boot_completed | tr -d '\r\n' || true)
  if [ "$BOOT_OK" = "1" ]; then break; fi
  sleep 2
done
adb shell wm dismiss-keyguard || true

set +e
INSTALL_OUT=$(adb install -r "$APK_PATH" 2>&1)
INSTALL_RC=$?
set -e

CLEAN_INSTALL=$(echo "$INSTALL_OUT" | tr '\r\n' ' ')
echo "adb install rc=$INSTALL_RC output: $CLEAN_INSTALL"

if [ "$INSTALL_RC" -ne 0 ] || ! echo "$CLEAN_INSTALL" | grep -q "Success"; then
  echo "::error title=AdbInstallFailed::rc=$INSTALL_RC output=$CLEAN_INSTALL"
  exit 1
fi

# Verify Android Launcher (Intent.ACTION_MAIN + Intent.CATEGORY_LAUNCHER) discovers MainActivity
LAUNCHER_RES=$(adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER | grep "io.ebonyvinyl.ofm.mobile/.MainActivity" | tr -d '\r\n' || true)
echo "Launcher query result: $LAUNCHER_RES"
if [ -z "$LAUNCHER_RES" ]; then
  echo "::error title=LauncherNotDiscoverable::MainActivity not returned by CATEGORY_LAUNCHER query"
  exit 1
fi

# Simulate real user tapping the app icon in the Android Launcher
MONKEY_OUT=$(adb shell monkey -p io.ebonyvinyl.ofm.mobile -c android.intent.category.LAUNCHER 1 2>&1 | tr '\r\n' ' ')
echo "Monkey launcher tap output: $MONKEY_OUT"
if ! echo "$MONKEY_OUT" | grep -q "Events injected: 1"; then
  echo "::error title=LauncherTapFailed::$MONKEY_OUT"
  exit 1
fi

sleep 5
PID=$(adb shell pidof io.ebonyvinyl.ofm.mobile | tr -d '\r\n' || true)
echo "Running PID: $PID"

if [ -z "$PID" ]; then
  CRASH_LOG=$(adb logcat -d -b crash | tail -n 25 | tr '\r\n' ' ')
  echo "::error title=LaunchCrash::App process died after launch: $CRASH_LOG"
  exit 1
fi

echo "::notice title=LauncherAndInstallVerified::Launcher resolved ($LAUNCHER_RES) | Tapped via CATEGORY_LAUNCHER | Alive PID=$PID"
