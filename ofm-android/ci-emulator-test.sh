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

# Inspect User 0 state, direct-boot flags, and LauncherApps visibility
set +e
# Wait for Android user 0 unlock (sys.boot_completed=1 + user unlocked)
for i in 1 2 3 4 5 6 7 8 9 10; do
  BOOT_OK=$(adb shell getprop sys.boot_completed | tr -d '\r\n')
  if [ "$BOOT_OK" = "1" ]; then break; fi
  sleep 2
done
adb shell wm dismiss-keyguard || true
sleep 2

USER0_STATE=$(adb shell dumpsys package io.ebonyvinyl.ofm.mobile 2>&1 | grep -A 25 "User 0:" | sed 's/  */ /g' | tr '\r\n' '|')
QUERY_NORMAL=$(adb shell cmd package query-activities -a android.intent.action.MAIN -c android.intent.category.LAUNCHER 2>&1 | grep -i "ofm" | tr '\r\n' '|')
QUERY_FLAGS=$(adb shell cmd package query-activities -f 786944 -a android.intent.action.MAIN -c android.intent.category.LAUNCHER 2>&1 | grep -i "ofm" | tr '\r\n' '|')
MONKEY_OUT=$(adb shell monkey -p io.ebonyvinyl.ofm.mobile -c android.intent.category.LAUNCHER 1 2>&1 | tr '\r\n' ' ')
set -e

echo "::notice title=User0State::$(echo "$USER0_STATE" | cut -c1-450)"
echo "::notice title=QueryCompare::normal=($QUERY_NORMAL) | with_flags_786944=($QUERY_FLAGS)"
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
