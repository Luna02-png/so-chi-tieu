#!/bin/bash
# Cài APK lên máy ảo, mở app, chụp màn hình, kiểm tra không bị crash.
set -x
PKG=vn.sochitieu.giadinh
mkdir -p smoke
adb install -r SoChiTieu.apk
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb logcat -c
adb shell am start -W -n $PKG/vn.sochitieu.MainActivity
sleep 8
adb exec-out screencap -p > smoke/01-mo-app.png
# Gõ thử link sai để xem app báo lỗi đúng, không crash
adb shell input tap 540 700; sleep 1
adb shell input keyevent KEYCODE_BACK
sleep 2
adb exec-out screencap -p > smoke/02-sau-thao-tac.png
adb shell dumpsys activity activities | grep -q "$PKG" && echo "APP_DANG_CHAY" | tee smoke/result.txt
adb logcat -d > smoke/logcat.txt
if grep -E "FATAL EXCEPTION|AndroidRuntime: Process: $PKG" smoke/logcat.txt; then echo "CRASH" | tee -a smoke/result.txt; exit 1; fi
adb shell pidof $PKG || { echo "APP_KHONG_CHAY" | tee -a smoke/result.txt; exit 1; }
echo "SMOKE_OK" | tee -a smoke/result.txt
