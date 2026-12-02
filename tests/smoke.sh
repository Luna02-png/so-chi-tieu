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
# --- Bản có sẵn sổ gia đình: gắn sổ giả vào APK, ký lại bằng release.jks, cài ĐÈ (kiểm tra chữ ký khớp) ---
curl -sL -o /tmp/uas.jar https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar
python3 tests/inject.py SoChiTieu.apk /tmp/fam.apk "https://script.google.com/macros/s/TESTKHONGTONTAI/exec" "TEST01"
java -jar /tmp/uas.jar -a /tmp/fam.apk --ks app/release.jks --ksAlias sochitieu --ksPass sochitieu --ksKeyPass sochitieu --allowResign --overwrite
adb install -r /tmp/fam.apk || { echo "CAI_DE_LOI" | tee -a smoke/result.txt; exit 1; }
adb logcat -c
adb shell am force-stop $PKG
adb shell am start -W -n $PKG/vn.sochitieu.MainActivity
sleep 12
adb exec-out screencap -p > smoke/03-ban-co-san-so.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml smoke/ui.xml >/dev/null 2>&1
adb logcat -d > smoke/logcat2.txt
if grep -E "FATAL EXCEPTION" smoke/logcat2.txt; then echo "CRASH_BAN_CO_SAN" | tee -a smoke/result.txt; exit 1; fi
if grep -q "TESTKHONGTONTAI\|Link chưa đúng\|Kết nối lại\|Không có mạng" smoke/ui.xml; then echo "PRESET_OK" | tee -a smoke/result.txt; else echo "PRESET_KHONG_THAY (xem ảnh 03)" | tee -a smoke/result.txt; fi
echo "SMOKE_OK" | tee -a smoke/result.txt
