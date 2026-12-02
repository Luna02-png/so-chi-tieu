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
# --- Bấm "Đăng nhập bằng Google": máy ảo không có tài khoản Google → app phải báo lỗi dễ hiểu, không được crash ---
adb logcat -c
for y in 250 280 310; do adb shell input tap 160 $y; sleep 2; done
sleep 6
adb exec-out screencap -p > smoke/03-bam-dang-nhap.png
adb logcat -d > smoke/logcat2.txt
if grep -E "FATAL EXCEPTION" smoke/logcat2.txt; then echo "CRASH_KHI_DANG_NHAP" | tee -a smoke/result.txt; exit 1; fi
adb shell pidof $PKG >/dev/null && echo "DANG_NHAP_KHONG_CRASH" | tee -a smoke/result.txt
echo "SMOKE_OK" | tee -a smoke/result.txt
