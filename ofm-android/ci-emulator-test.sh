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

# Inspect Android 14 PackageManager's exact parsed state for io.ebonyvinyl.ofm.mobile
set +e
DUMPSYS_PKG=$(adb shell dumpsys package io.ebonyvinyl.ofm.mobile 2>&1 | sed 's/  */ /g' | tr '\r\n' '|')
MONKEY_OUT=$(adb shell monkey -p io.ebonyvinyl.ofm.mobile -c android.intent.category.LAUNCHER 1 2>&1 | tr '\r\n' ' ')
set -e

echo "::notice title=DumpsysPkg1::$(echo "$DUMPSYS_PKG" | cut -c1-450)"
echo "::notice title=DumpsysPkg2::$(echo "$DUMPSYS_PKG" | cut -c451-900)"
echo "::notice title=DumpsysPkg3::$(echo "$DUMPSYS_PKG" | cut -c901-1350)"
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
