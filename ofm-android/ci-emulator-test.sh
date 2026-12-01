#!/usr/bin/env bash
set -euo pipefail

APK_PATH="dist-apk/OurFreeModel-Android-v2.9.4.apk"
echo "::notice title=EmulatorBoot::Android 14 (API 34) emulator booted; starting adb install"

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

# Verify Android's Launcher subsystem resolves our MAIN + CATEGORY_LAUNCHER icon!
set +e
LAUNCHER_RES=$(adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER io.ebonyvinyl.ofm.mobile 2>&1 | tr '\r\n' ' ')
QUERY_RES=$(adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER 2>&1 | tr '\r\n' ' ' | cut -c1-400)
set -e
echo "::notice title=LauncherQuery::resolve=($LAUNCHER_RES) | all_launchers=($QUERY_RES)"
echo "$LAUNCHER_RES" | grep -q "io.ebonyvinyl.ofm.mobile"

# Launch strictly via CATEGORY_LAUNCHER (simulates tapping the icon in the phone's App Drawer)
set +e
MONKEY_OUT=$(adb shell monkey -p io.ebonyvinyl.ofm.mobile -c android.intent.category.LAUNCHER 1 2>&1 | tr '\r\n' ' ')
set -e
echo "::notice title=MonkeyLauncherTap::$MONKEY_OUT"
echo "$MONKEY_OUT" | grep -q "Events injected: 1"

sleep 5
PID=$(adb shell pidof io.ebonyvinyl.ofm.mobile | tr -d '\r\n' || true)
echo "Running PID: $PID"

if [ -z "$PID" ]; then
  CRASH_LOG=$(adb logcat -d -b crash | tail -n 25 | tr '\r\n' ' ')
  echo "::error title=LaunchCrash::App process died after launch: $CRASH_LOG"
  exit 1
fi

echo "::notice title=LauncherAndInstallVerified::Launcher resolved ($LAUNCHER_RES) | Tapped via CATEGORY_LAUNCHER | Alive PID=$PID"
