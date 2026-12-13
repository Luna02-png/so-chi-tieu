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
# --- Bảng ghi nhanh trên MÀN HÌNH KHOÁ: khoá máy → mở bảng → máy vẫn khoá, bảng hiện đè lên ---
adb shell locksettings set-disabled false >/dev/null 2>&1 || true
adb shell input keyevent KEYCODE_SLEEP; sleep 2; adb shell input keyevent KEYCODE_WAKEUP; sleep 2
adb shell dumpsys activity activities | grep -iE "KeyguardController|mKeyguardShowing|keyguardShowing" | head -5 | tee smoke/keyguard-truoc.txt
adb shell am force-stop $PKG; sleep 1
adb shell input keyevent KEYCODE_SLEEP; sleep 2; adb shell input keyevent KEYCODE_WAKEUP; sleep 2
adb shell am start -n $PKG/vn.sochitieu.MainActivity --ez quick true
sleep 5
adb exec-out screencap -p > smoke/04-ghi-nhanh-man-hinh-khoa.png
adb shell dumpsys activity activities | grep -iE "KeyguardController|mKeyguardShowing|keyguardShowing|occluded" | head -8 | tee smoke/keyguard-sau.txt
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -3 | tee smoke/top.txt
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
if grep -q "QuickAddActivity" smoke/top.txt && grep -q "Khoản chi" smoke/qa.xml && grep -q "Khoản thu" smoke/qa.xml; then echo "BANG_GHI_NHANH_HIEN" | tee -a smoke/result.txt; else echo "BANG_GHI_NHANH_KHONG_HIEN" | tee -a smoke/result.txt; exit 1; fi
if grep -qiE "mKeyguardShowing=true|keyguardShowing=true" smoke/keyguard-sau.txt; then echo "MAY_VAN_KHOA" | tee -a smoke/result.txt; else echo "KHONG_XAC_NHAN_DUOC_DANG_KHOA" | tee -a smoke/result.txt; fi
# Nhập số tiền, chọn Khoản thu, bấm Lưu (máy ảo chưa đăng nhập → phải báo cần đăng nhập, không crash)
tapText() { python3 - "$1" <<'PY'
import re,sys,subprocess
x=open('smoke/qa.xml',encoding='utf-8').read()
m=re.search(r'text="'+re.escape(sys.argv[1])+r'"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
if m:
  a,b,c,d=map(int,m.groups());subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)])
  print('tap',sys.argv[1])
else: print('khong thay',sys.argv[1])
PY
}
adb shell input text 45000; sleep 1
tapText "+ Khoản thu"; sleep 1
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
grep -o 'text="45.000"' smoke/qa.xml && echo "SO_TIEN_TU_CHAM_45.000" | tee -a smoke/result.txt
grep -q 'text="Lương"' smoke/qa.xml && echo "CHON_THU_DOI_DANH_MUC_THU" | tee -a smoke/result.txt
adb shell input keyevent KEYCODE_BACK; sleep 1
# Số tiền có số lẻ (từ 2.9.5): xoá ô số tiền (con trỏ vẫn ở ô đó), gõ "1234.5" (bàn phím tiếng Anh có dấu ".") → ô hiện "1.234,5"
adb shell input keyevent KEYCODE_MOVE_END; adb shell input keyevent 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67 67; sleep 1
adb shell input text 1234.5; sleep 1
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
if grep -q 'text="1.234,5"' smoke/qa.xml; then echo "BANG_KHOA_GO_SO_LE_1.234,5" | tee -a smoke/result.txt
else echo "BANG_KHOA_KHONG_GO_DUOC_SO_LE" | tee -a smoke/result.txt; grep -oE 'text="[0-9.,]+"' smoke/qa.xml | head -5 | tee -a smoke/result.txt; exit 1; fi
adb exec-out screencap -p > smoke/04a-so-le.png   # không bấm Back ở đây: bàn phím không bật, Back sẽ đóng bảng
# Chọn danh mục "Khác" → hiện ô gõ danh mục mới (không còn mục riêng "Khác (danh mục mới)…")
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
grep -q 'Gõ danh mục mới' smoke/qa.xml && { echo "O_DANH_MUC_MOI_HIEN_SAN" | tee -a smoke/result.txt; exit 1; }
tapText "Lương"; sleep 2
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
grep -q 'Khác (danh mục mới)' smoke/qa.xml && { echo "CON_MUC_KHAC_RIENG" | tee -a smoke/result.txt; exit 1; }
tapText "Khác"; sleep 2
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
adb exec-out screencap -p > smoke/04b-chon-khac.png
if grep -q 'Gõ danh mục mới' smoke/qa.xml; then echo "CHON_KHAC_HIEN_O_DANH_MUC_MOI" | tee -a smoke/result.txt; else echo "CHON_KHAC_KHONG_HIEN_O_DANH_MUC_MOI" | tee -a smoke/result.txt; exit 1; fi
# ô danh mục đổi thành ô gõ (không còn để chữ "Khác"), có nút ▾ quay lại danh sách
if grep -q 'content-desc="Danh mục"' smoke/qa.xml; then echo "VAN_CON_O_DANH_SACH_KHI_CHON_KHAC" | tee -a smoke/result.txt; exit 1; fi
grep -q 'Chọn danh mục có sẵn' smoke/qa.xml && echo "CO_NUT_QUAY_LAI_DANH_SACH" | tee -a smoke/result.txt
adb shell dumpsys input_method | grep -qE "mInputShown=true|mIsInputViewShown=true" && { adb shell input keyevent KEYCODE_BACK; sleep 1; }
# Chọn "Khác" mà chưa gõ tên → không lưu, nhắc gõ rõ là khác gì
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
tapText "Lưu"; sleep 2
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
if grep -q 'Gõ tên danh mục cụ thể' smoke/qa.xml; then echo "KHAC_BAT_BUOC_GO_TEN" | tee -a smoke/result.txt; else echo "KHAC_DE_TRONG_VAN_LUU" | tee -a smoke/result.txt; exit 1; fi
adb shell input text QuaTang; sleep 1
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
if grep -q 'text="QuaTang"' smoke/qa.xml; then echo "GO_DUOC_TEN_DANH_MUC" | tee -a smoke/result.txt; else echo "KHONG_GO_DUOC_TEN_DANH_MUC" | tee -a smoke/result.txt; exit 1; fi
adb exec-out screencap -p > smoke/04c-go-ten-danh-muc.png
adb shell dumpsys input_method | grep -qE "mInputShown=true|mIsInputViewShown=true" && { adb shell input keyevent KEYCODE_BACK; sleep 1; }
adb shell input swipe 160 520 160 120 3000; sleep 1   # kéo chậm = cuộn, không phải vuốt mở khoá
adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1
tapText "Lưu"; sleep 3
adb shell uiautomator dump /sdcard/qa2.xml >/dev/null 2>&1; adb pull /sdcard/qa2.xml smoke/qa2.xml >/dev/null 2>&1
adb exec-out screencap -p > smoke/05-bam-luu-khi-chua-dang-nhap.png
grep -q "đăng nhập Google trước" smoke/qa2.xml && echo "BAO_CAN_DANG_NHAP" | tee -a smoke/result.txt
adb logcat -d > smoke/logcat3.txt
if grep -E "FATAL EXCEPTION" smoke/logcat3.txt; then echo "CRASH_GHI_NHANH" | tee -a smoke/result.txt; exit 1; fi
# --- Bảng tự hiện mỗi khi khoá máy (dịch vụ màn hình khoá) ---
adb shell am force-stop $PKG; sleep 1
adb shell appops set $PKG SYSTEM_ALERT_WINDOW allow
adb shell wm size 1080x2400; adb shell wm density 420; sleep 2   # kích thước giống điện thoại Xiaomi
adb shell am start -n $PKG/vn.sochitieu.MainActivity --ez lockOn true; sleep 5
adb shell dumpsys activity services $PKG | grep -E "LockService|isForeground" | head -4 | tee smoke/lockservice.txt
# chưa cấp quyền đọc thông báo → bảng phải nói rõ cần bật ở đâu
adb shell input keyevent KEYCODE_HOME; sleep 1; adb shell input keyevent KEYCODE_SLEEP; sleep 4; adb shell input keyevent KEYCODE_WAKEUP; sleep 4
adb shell uiautomator dump /sdcard/qa6.xml >/dev/null 2>&1; adb pull /sdcard/qa6.xml smoke/qa6.xml >/dev/null 2>&1
if grep -q 'Truy cập thông báo' smoke/qa6.xml; then echo "BAO_CHUA_BAT_QUYEN_THONG_BAO" | tee -a smoke/result.txt; else echo "KHONG_BAO_QUYEN_THONG_BAO" | tee -a smoke/result.txt; exit 1; fi
adb shell wm dismiss-keyguard; sleep 2
adb shell cmd notification allow_listener $PKG/vn.sochitieu.NotiListener; sleep 2
adb shell cmd notification post -S bigtext -t TinNhanThu smoke1 MeOiToiNayAnGi >/dev/null 2>&1; sleep 2
# Thêm thông báo kiểu tin nhắn (như Messenger/Zalo) và kiểu hộp thư (như Gmail)
adb shell cmd notification post -S messaging --conversation NhomGiaDinh --message Bo:ToiNayAnLau smoke2 x >/dev/null 2>&1
adb shell cmd notification post -S inbox --line DonHangDaGiao --line HoaDonDienThang12 -t HopThu smoke3 x >/dev/null 2>&1; sleep 2
adb shell input keyevent KEYCODE_HOME; sleep 1
adb shell input keyevent KEYCODE_SLEEP; sleep 4
adb shell input keyevent KEYCODE_WAKEUP; sleep 4
adb exec-out screencap -p > smoke/06-tu-hien-khi-bat-man-hinh.png
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 | tee smoke/top2.txt
adb shell dumpsys activity activities | grep -iE "KeyguardShowing=|Occluded=" | head -2 | tee smoke/keyguard2.txt
adb shell uiautomator dump /sdcard/qa3.xml >/dev/null 2>&1; adb pull /sdcard/qa3.xml smoke/qa3.xml >/dev/null 2>&1
adb logcat -d | grep -E "SoChiTieuLock|Background activity|BAL|Abort background" | tail -40 > smoke/lock-log.txt
adb logcat -d | grep -E "sochitieu|SoChiTieu|Killing|has died|ActivityManager: Start proc" | tail -60 > smoke/proc-log.txt
adb shell dumpsys activity services vn.sochitieu.giadinh | head -20 > smoke/services-after.txt
if grep -q "QuickAddActivity" smoke/top2.txt && grep -q "Khoản thu" smoke/qa3.xml && ! grep -q "GHI NHANH CHI TIÊU" smoke/qa3.xml && ! grep -q "Mở khoá máy" smoke/qa3.xml; then echo "TU_HIEN_KHI_KHOA_MAY" | tee -a smoke/result.txt; else echo "KHONG_TU_HIEN_KHI_KHOA_MAY" | tee -a smoke/result.txt; exit 1; fi
# Vuốt lên (ở vùng trống dưới khung) → máy hiện ô mở khoá; máy ảo không đặt mật khẩu nên mở luôn → bảng tự ẩn
# Khung thu chi nằm ở nửa trên; thông báo hiện ở nửa dưới
python3 - <<'PY' | tee -a smoke/result.txt
import re
x=open('smoke/qa3.xml',encoding='utf-8').read()
m=re.search(r'text="Lưu"[^>]*bounds="\[\d+,\d+\]\[\d+,(\d+)\]"',x)
h=max(int(b) for b in re.findall(r'bounds="\[\d+,\d+\]\[\d+,(\d+)\]"',x))
print("KHUNG_NUA_TREN" if m and int(m.group(1)) <= h*0.55 else "KHUNG_KHONG_NAM_NUA_TREN %s/%s" % (m and m.group(1), h))
n=re.search(r'text="MeOiToiNayAnGi"[^>]*bounds="\[\d+,(\d+)\]',x)
print("THONG_BAO_O_NUA_DUOI" if n and int(n.group(1)) >= h*0.5 else "THONG_BAO_KHONG_HIEN")
PY
grep -q "KHUNG_NUA_TREN" smoke/result.txt && grep -q "THONG_BAO_O_NUA_DUOI" smoke/result.txt || exit 1
grep -q 'ToiNayAnLau' smoke/qa3.xml && echo "HIEN_THONG_BAO_KIEU_TIN_NHAN" | tee -a smoke/result.txt || { echo "THIEU_THONG_BAO_KIEU_TIN_NHAN" | tee -a smoke/result.txt; exit 1; }
grep -q 'HoaDonDienThang12' smoke/qa3.xml && echo "HIEN_THONG_BAO_KIEU_HOP_THU" | tee -a smoke/result.txt || { echo "THIEU_THONG_BAO_KIEU_HOP_THU" | tee -a smoke/result.txt; exit 1; }
# Đồng hồ trên bảng phải chạy theo thời gian thực
adb shell settings put system screen_off_timeout 1800000
T1=$(grep -oE 'text="[0-9]{2}:[0-9]{2}"' smoke/qa3.xml | head -1)
sleep 61
adb shell input keyevent KEYCODE_WAKEUP; sleep 2
NOW0=$(adb shell date +%H:%M | tr -d '\r')   # đọc giờ máy trước và sau khi chụp (phút có thể vừa đổi giữa chừng)
adb shell uiautomator dump /sdcard/qa4.xml >/dev/null 2>&1; adb pull /sdcard/qa4.xml smoke/qa4.xml >/dev/null 2>&1
T2=$(grep -oE 'text="[0-9]{2}:[0-9]{2}"' smoke/qa4.xml | head -1); NOW=$(adb shell date +%H:%M | tr -d '\r')
[ "$T2" = "text=\"$NOW0\"" ] && NOW=$NOW0
echo "GIO_TREN_BANG $T1 -> $T2 (may: $NOW0..$NOW)" | tee -a smoke/result.txt
grep -oE 'text="(Thứ|Chủ Nhật)[^"]*"' smoke/qa4.xml | head -1 | tee -a smoke/result.txt
if [ -n "$T1" ] && [ "$T1" != "$T2" ] && [ "$T2" = "text=\"$NOW\"" ]; then echo "DONG_HO_CHAY_THAT" | tee -a smoke/result.txt; else echo "DONG_HO_KHONG_CHAY" | tee -a smoke/result.txt; exit 1; fi
# #78 Ô Ngày + Giờ trên bảng màn hình khoá: mặc định "Hôm nay dd/mm" + "Giờ: lúc bấm Lưu"; chạm → hộp chọn (máy vẫn khoá); chọn giờ → "Giờ: HH:MM" + nút ✕
tapRx() { python3 - "$1" <<'PY'
import re,sys,subprocess
x=open('smoke/qa.xml',encoding='utf-8').read()
m=re.search(sys.argv[1]+r'[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
if m:
  a,b,c,d=map(int,m.groups()[-4:]);subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)]);print('tap',sys.argv[1])
else: print('khong thay',sys.argv[1])
PY
}
dumpQa() { adb shell uiautomator dump /sdcard/qa.xml >/dev/null 2>&1; adb pull /sdcard/qa.xml smoke/qa.xml >/dev/null 2>&1; }
dumpQa
if grep -q 'content-desc="Chọn ngày"' smoke/qa.xml && grep -qE 'text="Hôm nay [0-9]{2}/[0-9]{2}"' smoke/qa.xml && grep -q 'text="Giờ: lúc bấm Lưu"' smoke/qa.xml; then echo "BANG_KHOA_CO_O_NGAY_GIO" | tee -a smoke/result.txt
else echo "BANG_KHOA_THIEU_O_NGAY_GIO" | tee -a smoke/result.txt; exit 1; fi
tapRx 'text="Giờ: lúc bấm Lưu"'; sleep 2; dumpQa
adb exec-out screencap -p > smoke/06b-chon-gio.png
keyguardOn() { adb shell dumpsys activity activities | grep -iE "KeyguardShowing=true|mKeyguardShowing=true" | head -1 | grep -q .; }
if grep -qE 'TimePicker|RadialTimePickerView' smoke/qa.xml && keyguardOn; then echo "BANG_KHOA_MO_HOP_CHON_GIO_KHI_MAY_KHOA" | tee -a smoke/result.txt
else echo "BANG_KHOA_KHONG_MO_HOP_CHON_GIO" | tee -a smoke/result.txt; grep -oE 'class="[^"]+"' smoke/qa.xml | sort | uniq -c | sort -rn | head -8 | tee -a smoke/result.txt; exit 1; fi
tapRx 'text="OK"'; sleep 2; dumpQa
if grep -qE 'text="Giờ: [0-9]{2}:[0-9]{2}"' smoke/qa.xml && grep -q 'content-desc="Bỏ giờ đã chọn"' smoke/qa.xml; then echo "BANG_KHOA_CHON_GIO_XONG $(grep -oE 'text="Giờ: [0-9]{2}:[0-9]{2}"' smoke/qa.xml | head -1)" | tee -a smoke/result.txt
else echo "BANG_KHOA_CHON_GIO_KHONG_DOI" | tee -a smoke/result.txt; exit 1; fi
adb exec-out screencap -p > smoke/06c-da-chon-gio.png
tapRx 'content-desc="Bỏ giờ đã chọn"'; sleep 1; dumpQa
grep -q 'text="Giờ: lúc bấm Lưu"' smoke/qa.xml && echo "BANG_KHOA_BO_GIO_DA_CHON" | tee -a smoke/result.txt || { echo "BANG_KHOA_KHONG_BO_DUOC_GIO" | tee -a smoke/result.txt; exit 1; }
tapRx 'content-desc="Chọn ngày"'; sleep 2; dumpQa
adb exec-out screencap -p > smoke/06d-chon-ngay.png
if grep -qE 'DatePicker|DayPickerView|text="CANCEL"|text="Cancel"' smoke/qa.xml; then echo "BANG_KHOA_MO_HOP_CHON_NGAY" | tee -a smoke/result.txt
else echo "BANG_KHOA_KHONG_MO_HOP_CHON_NGAY" | tee -a smoke/result.txt; exit 1; fi
# chọn hôm qua (ngày trong tháng − 1) rồi OK → "Hôm qua dd/mm"; ngày 1 thì bấm CANCEL → vẫn "Hôm nay"
DOM=$(adb shell date +%d | tr -d '\r' | sed 's/^0//')
if [ "${DOM:-1}" -gt 1 ]; then
  tapRx "text=\"$((DOM-1))\""; sleep 1; tapRx 'text="OK"'; sleep 2; dumpQa
  grep -qE 'text="Hôm qua [0-9]{2}/[0-9]{2}"' smoke/qa.xml && echo "BANG_KHOA_CHON_NGAY_HOM_QUA $(grep -oE 'text="Hôm qua [0-9/]+"' smoke/qa.xml | head -1)" | tee -a smoke/result.txt || { echo "BANG_KHOA_CHON_NGAY_KHONG_DOI" | tee -a smoke/result.txt; grep -oE 'text="[^"]+"' smoke/qa.xml | head -30 | tr '\n' ' ' | tee -a smoke/result.txt; exit 1; }
  adb exec-out screencap -p > smoke/06e-da-chon-hom-qua.png
else
  tapRx 'text="(CANCEL|Cancel)"'; sleep 1; dumpQa
  grep -qE 'text="Hôm nay [0-9]{2}/[0-9]{2}"' smoke/qa.xml && echo "BANG_KHOA_HUY_CHON_NGAY_GIU_HOM_NAY" | tee -a smoke/result.txt || { echo "BANG_KHOA_HUY_CHON_NGAY_SAI" | tee -a smoke/result.txt; exit 1; }
fi
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 | grep -q "QuickAddActivity" && echo "BANG_KHOA_VAN_HIEN_SAU_CHON_NGAY_GIO" | tee -a smoke/result.txt || { echo "BANG_KHOA_MAT_SAU_CHON_NGAY_GIO" | tee -a smoke/result.txt; exit 1; }
if adb logcat -d | grep -E "FATAL EXCEPTION"; then echo "CRASH_CHON_NGAY_GIO" | tee -a smoke/result.txt; exit 1; fi
# Thông báo ghim chỉ ghi "Sổ chi tiêu · Chạm để ghi nhanh": không số tiền, không nút số tiền cố định
adb shell dumpsys notification --noredact > smoke/noti-dump.txt 2>&1
grep -A80 "pkg=vn.sochitieu.giadinh" smoke/noti-dump.txt | head -120 > smoke/noti-ghim.txt
if grep -q "Chạm để ghi nhanh" smoke/noti-ghim.txt && grep -q "Sổ chi tiêu" smoke/noti-ghim.txt && ! grep -qE "Ghi khoản khác|đã ghi|Ăn sáng|Đổ xăng" smoke/noti-ghim.txt; then
  echo "THONG_BAO_GHIM_GON" | tee -a smoke/result.txt
else echo "THONG_BAO_GHIM_CON_SO_TIEN_HOAC_NUT" | tee -a smoke/result.txt; grep -E "android.title|android.text|actions" smoke/noti-ghim.txt | head -6 | tee -a smoke/result.txt; exit 1; fi
grep -qE "deleteIntent=PendingIntent|deleteIntent=" smoke/noti-ghim.txt && echo "THONG_BAO_GHIM_TU_GHIM_LAI_KHI_VUOT_BO" | tee -a smoke/result.txt
grep -q 'content-desc="Phương thức"' smoke/qa3.xml && grep -q 'text="Tiền mặt"' smoke/qa3.xml && echo "CO_O_PHUONG_THUC" | tee -a smoke/result.txt || { echo "THIEU_O_PHUONG_THUC" | tee -a smoke/result.txt; exit 1; }
grep -q 'content-desc="Mở app Sổ chi tiêu"' smoke/qa3.xml && echo "CO_ICON_MO_APP" | tee -a smoke/result.txt || { echo "THIEU_ICON_MO_APP" | tee -a smoke/result.txt; exit 1; }
read W H < <(adb shell wm size | head -1 | grep -oE '[0-9]+x[0-9]+' | tr 'x' ' ')
echo "man hinh $W x $H" | tee -a smoke/result.txt
# lệnh input và uiautomator dùng kích thước đang hiển thị (Override 1080x…); W/H ở trên là kích thước thật
read LW LH < <(adb shell wm size | grep -i override | grep -oE '[0-9]+x[0-9]+' | tr 'x' ' ')
[ -z "$LH" ] && { LW=$W; LH=$H; }
adb shell input swipe $((W/2)) $((H*85/100)) $((W/2)) $((H*30/100)) 250; sleep 3
adb logcat -d | grep -E "SoChiTieuLock" | tail -5 >> smoke/lock-log.txt
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 | tee smoke/top3.txt
if grep -q "QuickAddActivity" smoke/top3.txt; then echo "BANG_KHONG_AN_SAU_MO_KHOA" | tee -a smoke/result.txt; exit 1; else echo "MO_KHOA_THI_BANG_AN" | tee -a smoke/result.txt; fi
# Vuốt lên ngay trên vùng thông báo (ít thông báo, không phải cuộn) → cũng mở khoá
panelTop() { adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 | grep -q "QuickAddActivity"; }
adb shell input keyevent KEYCODE_SLEEP; sleep 4; adb shell input keyevent KEYCODE_WAKEUP; sleep 4
adb shell uiautomator dump /sdcard/qa7.xml >/dev/null 2>&1; adb pull /sdcard/qa7.xml smoke/qa7.xml >/dev/null 2>&1
NY=$(python3 - <<'PY'
import re
x=open('smoke/qa7.xml',encoding='utf-8').read()
m=re.search(r'text="MeOiToiNayAnGi"[^>]*bounds="\[\d+,(\d+)\]\[\d+,(\d+)\]"',x)
print((int(m.group(1))+int(m.group(2)))//2 if m else 0)
PY
)
echo "dong thong bao y=$NY (man hinh $LW x $LH)" | tee -a smoke/result.txt
if [ "$NY" -gt 0 ] && panelTop; then
  adb shell input swipe $((LW/2)) $NY $((LW/2)) $((NY - LH*45/100)) 250; sleep 3
  if panelTop; then echo "VUOT_TREN_THONG_BAO_KHONG_MO_KHOA" | tee -a smoke/result.txt; adb logcat -d | grep SoChiTieuLock | tail -6 | tee -a smoke/result.txt; exit 1; else echo "VUOT_TREN_THONG_BAO_MO_KHOA" | tee -a smoke/result.txt; fi
else echo "KHONG_THAY_THONG_BAO_DE_VUOT" | tee -a smoke/result.txt; exit 1; fi
# Nhiều thông báo (phải cuộn): kéo ngắn trên thông báo = cuộn xem; vuốt dài và nhanh = mở khoá
for i in $(seq 4 18); do adb shell cmd notification post -t ThongBao$i smoke$i NoiDungThu$i >/dev/null 2>&1; done; sleep 2
adb shell input keyevent KEYCODE_SLEEP; sleep 4; adb shell input keyevent KEYCODE_WAKEUP; sleep 4
adb exec-out screencap -p > smoke/08-nhieu-thong-bao.png
notiY() { adb shell uiautomator dump /sdcard/qa8.xml >/dev/null 2>&1; adb pull /sdcard/qa8.xml smoke/qa8.xml >/dev/null 2>&1
  python3 -c "import re;x=open('smoke/qa8.xml',encoding='utf-8').read();m=re.search(r'text=\"NoiDungThu18\"[^>]*bounds=\"\\[\\d+,(\\d+)\\]',x);print(m.group(1) if m else -1)"; }
if panelTop; then
  Y1=$(notiY)
  adb shell input swipe $((LW/2)) $((LH*85/100)) $((LW/2)) $((LH*65/100)) 300; sleep 2   # kéo ngắn ~150 dp (chỗ khác là mở khoá, trên thông báo nhiều thì là cuộn)
  Y2=$(notiY)
  echo "thong bao moi nhat y: $Y1 -> $Y2" | tee -a smoke/result.txt
  if panelTop && [ "$Y1" != "$Y2" ]; then echo "NHIEU_THONG_BAO_KEO_NGAN_LA_CUON" | tee -a smoke/result.txt; else echo "KEO_NGAN_KHONG_CUON_HOAC_MO_KHOA" | tee -a smoke/result.txt; adb logcat -d | grep SoChiTieuLock | tail -6 | tee -a smoke/result.txt; exit 1; fi
  adb shell input swipe $((LW/2)) $((LH*85/100)) $((LW/2)) $((LH*30/100)) 250; sleep 3      # vuốt dài, nhanh
  if panelTop; then echo "VUOT_DAI_TREN_THONG_BAO_KHONG_MO_KHOA" | tee -a smoke/result.txt; adb logcat -d | grep SoChiTieuLock | tail -6 | tee -a smoke/result.txt; exit 1; else echo "NHIEU_THONG_BAO_VUOT_DAI_MO_KHOA" | tee -a smoke/result.txt; fi
else echo "BANG_KHONG_HIEN_KHI_NHIEU_THONG_BAO" | tee -a smoke/result.txt; exit 1; fi
adb logcat -d | grep -E "SoChiTieuLock" | tail -12 >> smoke/lock-log.txt
# #65 Tự ghi từ tin nhắn ngân hàng: thông báo "BIDV … -50,000VND … ND: smoke" → app đọc được khoản chi 50.000 (máy ảo chưa đăng nhập nên chỉ đọc, không ghi lên sổ)
adb shell "cmd notification post -S bigtext -t BIDV smsbank 'TK 560xxx8294 tai BIDV -50,000VND vao 10:08 12/12/2026. So du:1,000,000VND. ND: smoke test'" >/dev/null 2>&1; sleep 4
adb shell "cmd notification post -S bigtext -t VIETTEL_5G smsqc 'KHUI QUA 27 TY XU - Nap the 100.000d tang 20%'" >/dev/null 2>&1; sleep 3
adb logcat -d | grep SoChiTieuSms | tail -8 | tee smoke/sms-log.txt
if grep -q "doc duoc chi 50.000 BIDV | smoke test" smoke/sms-log.txt && ! grep -q "VIETTEL\|100.000" smoke/sms-log.txt; then echo "TU_GHI_TIN_NGAN_HANG_DOC_DUNG" | tee -a smoke/result.txt
else echo "TU_GHI_TIN_NGAN_HANG_KHONG_DOC_DUOC" | tee -a smoke/result.txt; exit 1; fi
adb shell cmd notification cancel com.android.shell smsbank >/dev/null 2>&1 || true; adb shell cmd notification cancel com.android.shell smsqc >/dev/null 2>&1 || true
# #72 Quét tin nhắn ngân hàng cũ: app khai báo quyền đọc tin nhắn (chỉ hỏi khi người dùng bấm "Quét"), chưa được cấp sẵn
if adb shell dumpsys package $PKG | grep -q "android.permission.READ_SMS"; then echo "QUET_TIN_CU_CO_KHAI_BAO_QUYEN_DOC_TIN" | tee -a smoke/result.txt
else echo "QUET_TIN_CU_THIEU_QUYEN_DOC_TIN" | tee -a smoke/result.txt; exit 1; fi
# Chạm vào thông báo → mở khoá → mở luôn app của thông báo. App phụ TestNoti đăng thông báo "BamDeMoAppThu";
# chạm thì phải mở màn hình Opened của app đó (Android 14: app gửi lệnh mở phải cho phép rõ ràng, không thì bị chặn)
adb install -r TestNoti.apk >/dev/null 2>&1; adb shell pm grant vn.sochitieu.testnoti android.permission.POST_NOTIFICATIONS || true
adb shell am start -W -n vn.sochitieu.testnoti/.Post >/dev/null 2>&1; sleep 2; adb shell input keyevent KEYCODE_HOME
sleep 2; adb shell input keyevent KEYCODE_SLEEP; sleep 4; adb shell input keyevent KEYCODE_WAKEUP; sleep 4
adb shell uiautomator dump /sdcard/qa9.xml >/dev/null 2>&1; adb pull /sdcard/qa9.xml smoke/qa9.xml >/dev/null 2>&1
TXY=$(python3 - <<'PY'
import re
x=open('smoke/qa9.xml',encoding='utf-8').read()
m=re.search(r'text="BamDeMoAppThu"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
print("%d %d" % ((int(m.group(1))+int(m.group(3)))//2,(int(m.group(2))+int(m.group(4)))//2) if m else "")
PY
)
if [ -n "$TXY" ] && panelTop; then
  adb shell input tap $TXY; sleep 5
  adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 | tee smoke/top5.txt
  adb exec-out screencap -p > smoke/09-cham-thong-bao.png
  if grep -q "vn.sochitieu.testnoti/.Opened" smoke/top5.txt; then echo "CHAM_THONG_BAO_MO_DUNG_APP" | tee -a smoke/result.txt
  else echo "CHAM_THONG_BAO_KHONG_MO_APP" | tee -a smoke/result.txt; adb logcat -d | grep -E "SoChiTieuLock|Background activity|BAL" | tail -12 | tee -a smoke/result.txt; exit 1; fi
  adb shell input keyevent KEYCODE_HOME; sleep 1
else echo "KHONG_THAY_THONG_BAO_CO_LENH_MO ($TXY)" | tee -a smoke/result.txt; exit 1; fi
adb shell input keyevent KEYCODE_SLEEP; sleep 4; adb shell input keyevent KEYCODE_WAKEUP; sleep 4
adb shell uiautomator dump /sdcard/qa5.xml >/dev/null 2>&1; adb pull /sdcard/qa5.xml smoke/qa5.xml >/dev/null 2>&1
python3 - <<'PY'
import re,subprocess
x=open('smoke/qa5.xml',encoding='utf-8').read()
m=re.search(r'content-desc="Mở app Sổ chi tiêu"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
if m:
  a,b,c,d=map(int,m.groups()); subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)]); print('tap icon')
else: print('khong thay icon')
PY
sleep 4
adb shell dumpsys activity activities | grep -E "ResumedActivity" | head -2 | tee smoke/top4.txt
if grep -q "MainActivity" smoke/top4.txt; then echo "ICON_MO_KHOA_ROI_MO_APP" | tee -a smoke/result.txt; else echo "ICON_KHONG_MO_APP" | tee -a smoke/result.txt; exit 1; fi
adb logcat -d > smoke/logcat4.txt
if grep -A2 "FATAL EXCEPTION" smoke/logcat4.txt | grep -q "Process: vn.sochitieu"; then echo "CRASH_DICH_VU_KHOA" | tee -a smoke/result.txt; exit 1; fi
# --- Thông báo ghim "Sổ chi tiêu · Chạm để ghi nhanh" luôn còn ---
# đang ghim = thông báo số 7 của app có trong danh sách thông báo đang hiện (không tính bản lưu cũ)
pinned() { local L; L=$(adb shell cmd notification list 2>/dev/null | tr -d '\r')
  if echo "$L" | grep -q '|'; then echo "$L" | grep -q "|$PKG|7|"
  else adb shell dumpsys notification --noredact 2>/dev/null | grep -A60 "pkg=$PKG" | grep -q "Chạm để ghi nhanh"; fi; }
adb shell cmd notification list 2>/dev/null | head -30 > smoke/noti-list.txt
pinned && echo "THONG_BAO_GHIM_CON_SAU_KHI_DONG_MO_BANG" | tee -a smoke/result.txt || { echo "THONG_BAO_GHIM_MAT_SAU_KHI_DONG_MO_BANG" | tee -a smoke/result.txt; exit 1; }
# 1) Kéo thanh thông báo xuống, vuốt ngang bỏ thông báo ghim → app phải tự ghim lại
adb logcat -c
adb shell input keyevent KEYCODE_HOME; sleep 1
adb shell cmd statusbar expand-notifications; sleep 3
SXY=""
for t in 1 2 3; do
  adb shell uiautomator dump /sdcard/sh.xml >/dev/null 2>&1; adb pull /sdcard/sh.xml smoke/shade.xml >/dev/null 2>&1
  SXY=$(python3 - <<'PY2'
import re
try: x=open('smoke/shade.xml',encoding='utf-8').read()
except Exception: x=''
m=re.search(r'text="Chạm để ghi nhanh"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x)
print("%d %d" % (int(m.group(1)),(int(m.group(2))+int(m.group(4)))//2) if m else "")
PY2
)
  [ -n "$SXY" ] && break; sleep 2
done
adb exec-out screencap -p > smoke/10-thanh-thong-bao.png
if [ -z "$SXY" ]; then echo "KHONG_THAY_THONG_BAO_GHIM_TRONG_THANH_THONG_BAO" | tee -a smoke/result.txt; exit 1; fi
read SX SY <<< "$SXY"
adb shell input swipe $((SX + 20)) $SY $((LW - 5)) $SY 150; sleep 1
adb shell uiautomator dump /sdcard/sh2.xml >/dev/null 2>&1; adb pull /sdcard/sh2.xml smoke/shade2.xml >/dev/null 2>&1
sleep 6
adb exec-out screencap -p > smoke/11-sau-khi-vuot-bo.png
adb shell cmd statusbar collapse; sleep 1
adb logcat -d | grep -E "SoChiTieuLock" | tail -8 > smoke/ghim-log.txt
if grep -q "bi vuot bo" smoke/ghim-log.txt; then echo "DA_VUOT_BO_THONG_BAO_GHIM" | tee -a smoke/result.txt
else echo "MAY_KHONG_CHO_VUOT_BO_THONG_BAO_GHIM" | tee -a smoke/result.txt; fi
pinned && echo "VUOT_BO_THI_TU_GHIM_LAI" | tee -a smoke/result.txt || { echo "VUOT_BO_LA_MAT_THONG_BAO_GHIM" | tee -a smoke/result.txt; cat smoke/ghim-log.txt | tee -a smoke/result.txt; exit 1; }
# 2) Cài bản cập nhật app (máy gỡ hết thông báo của app) → tự ghim lại, bảng màn hình khoá chạy lại, không cần mở app
adb logcat -c
adb install -r SoChiTieu.apk >/dev/null; sleep 8
adb logcat -d | grep -E "SoChiTieuLock" | tail -6 | tee smoke/capnhat-log.txt
pinned && echo "CAP_NHAT_APP_TU_GHIM_LAI" | tee -a smoke/result.txt || { echo "CAP_NHAT_APP_MAT_THONG_BAO_GHIM" | tee -a smoke/result.txt; exit 1; }
adb shell dumpsys activity services $PKG | grep -q "LockService" && echo "CAP_NHAT_APP_BANG_KHOA_CHAY_LAI" | tee -a smoke/result.txt || { echo "CAP_NHAT_APP_BANG_KHOA_KHONG_CHAY" | tee -a smoke/result.txt; exit 1; }
# 3) Bảng ghi nhanh vẫn tự hiện khi khoá máy sau khi cập nhật (chưa mở app lần nào)
adb shell input keyevent KEYCODE_SLEEP; sleep 4; adb shell input keyevent KEYCODE_WAKEUP; sleep 4
panelTop && echo "CAP_NHAT_APP_BANG_VAN_TU_HIEN" | tee -a smoke/result.txt || { echo "CAP_NHAT_APP_BANG_KHONG_TU_HIEN" | tee -a smoke/result.txt; exit 1; }
pinned && echo "THONG_BAO_GHIM_CON_KHI_KHOA_MAY" | tee -a smoke/result.txt || { echo "KHOA_MAY_MAT_THONG_BAO_GHIM" | tee -a smoke/result.txt; exit 1; }
adb shell wm dismiss-keyguard; sleep 2
adb logcat -d > smoke/logcat5.txt
if grep -A2 "FATAL EXCEPTION" smoke/logcat5.txt | grep -q "Process: vn.sochitieu"; then echo "CRASH_THONG_BAO_GHIM" | tee -a smoke/result.txt; exit 1; fi
# --- Tự cập nhật giao diện: cài APK "giao diện cũ" → mở app → phải tự tải bản giao diện mới nhất (đã kiểm tra mã) và dùng luôn ---
MAN=$(curl -sf "https://raw.githubusercontent.com/Luna02-png/so-chi-tieu/apk/web/manifest.json?t=$(date +%s)" || true)
WV=$(echo "$MAN" | python3 -c "import sys,json;print(json.load(sys.stdin)['web']['version'])" 2>/dev/null || echo "")
if [ -n "$WV" ] && [ -f SoChiTieu-old.apk ]; then
  adb install -r SoChiTieu-old.apk >/dev/null
  adb logcat -c
  adb shell am force-stop $PKG; sleep 1
  adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; sleep 1
  adb shell am start -n $PKG/vn.sochitieu.MainActivity; sleep 30
  adb logcat -d | grep -E "SoChiTieuOta" | tee smoke/ota.txt
  if grep -q "downloaded web=$WV" smoke/ota.txt && grep -q "active=true current=$WV" smoke/ota.txt; then echo "TU_CAP_NHAT_GIAO_DIEN_OK (ban $WV)" | tee -a smoke/result.txt; else echo "TU_CAP_NHAT_GIAO_DIEN_LOI" | tee -a smoke/result.txt; exit 1; fi
  adb exec-out screencap -p > smoke/07-sau-tu-cap-nhat.png
else
  echo "BO_QUA_THU_TU_CAP_NHAT (chua co ban phat hanh)" | tee -a smoke/result.txt
fi
echo "SMOKE_OK" | tee -a smoke/result.txt
