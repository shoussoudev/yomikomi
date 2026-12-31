#!/bin/bash
# Plays the demo with a controller's buttons on an emulator the size of the Retroid Pocket 2S.
set -u; O=/tmp/check; mkdir -p $O; P=dev.shoussou.yomikomi
shot() { adb exec-out screencap -p > "$O/$1.png"; }
b() { adb shell input gamepad keyevent "$1"; sleep "${2:-0.6}"; } # 96 A, 97 B, 20 down, 105 R2, 4 back
adb shell wm size 640x480; adb shell wm density 240; adb shell settings put system user_rotation 0
adb install -r /tmp/yomikomi-*.apk || exit 1
adb logcat -c; adb shell am start -W -n $P/.MainActivity; sleep 20; shot 1-home
b 96 12; shot 2-demo
b 105 3; shot 3-help; b 105; b 105 1; shot 4-all; b 97; b 4 2; shot 5-menu
adb shell input keyevent 3; sleep 2; adb shell am start -n $P/.MainActivity; sleep 3; shot 6-back
adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity; sleep 10; shot 7-home-again
b 20; b 96 2; shot 8-games; b 96 2; shot 9-add; b 20; b 96 5; shot a-folder
adb shell dumpsys webviewupdate | head -5 > $O/webview.txt; adb logcat -d -s Yomikomi AndroidRuntime chromium > $O/log.txt
cat $O/log.txt | tail -40
adb shell pidof $P > /dev/null || { echo "the app stopped"; exit 1; }
! grep -qE "FATAL|ERROR .*(Uncaught|Error)" $O/log.txt
