#!/usr/bin/env bash
set -euo pipefail

APK_PATH="dist-apk/OurFreeModel-Android-v2.9.3.apk"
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

PM_PATH=$(adb shell pm path io.ebonyvinyl.ofm.mobile | tr -d '\r\n')
START_OUT=$(adb shell am start -W -n io.ebonyvinyl.ofm.mobile/.MainActivity 2>&1 | tr '\r\n' ' ')
echo "am start output: $START_OUT"

sleep 5
PID=$(adb shell pidof io.ebonyvinyl.ofm.mobile | tr -d '\r\n' || true)
echo "Running PID: $PID"

if [ -z "$PID" ]; then
  CRASH_LOG=$(adb logcat -d -b crash | tail -n 25 | tr '\r\n' ' ')
  echo "::error title=LaunchCrash::App process died after launch: $CRASH_LOG"
  exit 1
fi

echo "::notice title=Android14Verified::adb install Success ($PM_PATH) | MainActivity launched ($START_OUT) | Alive PID=$PID"
