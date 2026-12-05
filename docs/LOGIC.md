# Sổ chi tiêu — toàn bộ logic của app

> File này là **nguồn duy nhất** mô tả cách app hoạt động. Mỗi lần sửa app phải cập nhật file này
> (bản giống hệt nằm trong Project Claude: `claude/so-chi-tieu-v2-tong-quan.md`).
> Mỗi lần sửa app: cập nhật file này **và** lưu tóm tắt logic vào bộ nhớ (memory) của Project.
> Phiên bản hiện tại: **2.9.3** (versionCode 28) — cập nhật 05/12/2026.

## 1. Tổng quan
- App Android **"Sổ chi tiêu"** (`vn.sochitieu.giadinh`), ghi thu chi cá nhân và gia đình. Miễn phí cho người dùng và cho chủ app.
- **Đăng nhập Google** → tự có **sổ cá nhân**. Muốn dùng chung: tạo **sổ nhóm** → gửi **mã mời 8 ký tự**.
- Dữ liệu lưu trên **Firebase** dự án `so-chi-tieu-eb0c0` (gói **Spark** miễn phí, Firestore đặt ở Singapore `asia-southeast1`). Mất mạng vẫn ghi, có mạng tự gửi.
- Code: GitHub `Luna02-png/so-chi-tieu`. GitHub Actions tự kiểm tra + đóng gói APK mỗi lần đẩy lên `main`; APK + ảnh chụp + nhật ký test nằm ở nhánh `apk`.

## 2. Cấu trúc code
| Phần | File | Vai trò |
|---|---|---|
| Giao diện | `app/src/main/assets/index.html` | Toàn bộ màn hình (HTML/CSS/JS) chạy trong WebView |
| Lớp dữ liệu | `web/fb.js` | Firebase JS: đăng nhập, sổ, mã mời, thu chi, xu hướng |
| Xuất dữ liệu | `web/export.js` | Excel (.xlsx, SheetJS) + Google Sheet một chạm (Sheets API) + chia sẻ (Drive API) |
| Mẫu Google Sheet | `web/gstpl.js` | Dựng file giống mẫu QUAN_LY_CHI_TIEU: công thức, định dạng, biểu đồ, ô chọn, khoá (hàm thuần, test được) |
| Gói JS | `web/entry.js` → `assets/fb.js` | `npm run build:web` (esbuild) — `window.DB`, `window.EXP` |
| Android | `app/src/main/java/vn/sochitieu/*.java` | WebView, đăng nhập Google, quyền Drive, chia sẻ file, thông báo + bảng ghi nhanh màn hình khoá (`QuickAddActivity`, `QuickAdd`) |
| Luật bảo mật | `firestore.rules` | Ai đọc/ghi được gì (đã xuất bản lên Firebase thật) |
| Máy chủ Sheet cũ | `apps-script/Code.gs` | Apps Script cho file QUAN_LY_CHI_TIEU (chỉ dùng ở mục Nâng cao) |
| Test | `tests/` | `test.js` (Code.gs, 55 bài), `rules.test.mjs` (45), `app-e2e.mjs` (117), `ParseTest` (unit), `smoke.sh` (Android ảo) |

WebView tải giao diện qua `https://appassets.androidplatform.net/assets/index.html` (WebViewAssetLoader) để Firebase (đăng nhập, lưu ngoại tuyến IndexedDB) chạy đúng.

## 3. Dữ liệu trên Firestore
```
users/{uid}            { name, email, bookIds[], activeBookId }            — chỉ chính người đó đọc/ghi
invites/{CODE}         { bookId, bookName, createdBy }                     — ai đăng nhập cũng tra ĐÚNG 1 mã, không liệt kê được
books/{bookId}         { name, type: personal|group, ownerUid, inviteCode,
                         catsOut[], catsIn[], methods[], budgets{nhóm: số},
                         extraPeople[], sheet{url,key}|null, gsheet{...}|null }
books/{b}/members/{uid} { name, role: owner|member, email, code? }
books/{b}/tx/{txId}    { type: chi|thu, amount, cat, note, who, method,
                         date 'yyyy-mm-dd', month 'yyyy-mm', by, at, updatedAt }
```
- Mã mời: 8 ký tự từ `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (bỏ 0/O/1/I). Đổi mã → mã cũ bị xoá, hết dùng được.
- Danh mục mặc định: chi = Ăn uống, Nhà ở, Điện nước, Đi lại, Mua sắm, Giải trí, Sức khỏe, Gia đình, Du lịch, Hóa đơn, Đầu tư, Khác; thu = Lương, Thưởng, Trading, Kinh doanh, Đầu tư, Khác; phương thức = Tiền mặt, Ngân hàng, Thẻ tín dụng, Ví điện tử, Khác. Sửa được trong Cài đặt sổ.
- "Ai chi" = tên thành viên trong sổ + `extraPeople` (người không dùng app, VD con nhỏ).

## 4. Luật bảo mật (firestore.rules)
- Chỉ **thành viên** (có `books/{b}/members/{uid}`) mới đọc/ghi sổ, thành viên, thu chi.
- Tạo sổ: người tạo phải là `ownerUid`, tự thêm mình `role: owner` trong cùng 1 lần ghi.
- Tham gia: tự thêm mình `role: member` với `code` = đúng `inviteCode` hiện tại của sổ.
- Không tự nâng quyền, không đổi `ownerUid`. Chủ sổ mời ra được; ai cũng tự rời được. Chỉ chủ sổ xoá được sổ.
- Khoản thu chi phải hợp lệ: `amount` là số > 0 và < 10^13; `type` ∈ {chi, thu}; `date` dạng `yyyy-mm-dd`; `month` = 7 ký tự đầu của `date`; chuỗi giới hạn độ dài (cat 60, note 300, who 60, method 40).
- Người chưa đăng nhập: bị chặn hết (đã thử trên Firebase thật: 403).

## 5. Luồng chính
- **Đăng nhập**: Android Credential Manager (`GetSignInWithGoogleOption`, Web client ID `358561627164-6g07…`) → idToken → phần giao diện đăng nhập Firebase JS **trước** → xong mới đăng nhập Firebase phía Android (`nativeSignIn`) cho nút ghi nhanh. Chạy song song sẽ lỗi `auth/duplicate-raw-id` ở lần đầu (đã sửa ở 2.0.1); nếu vẫn gặp thì tự thử lại sau 1,5 giây.
- **Lần đầu**: tạo `users/{uid}` + sổ cá nhân "Sổ của <tên>".
- **Mở sổ**: theo dõi realtime sổ, thành viên, khoản trong tháng đang xem. Bị mời ra (không còn trong danh sách thành viên / bị chặn quyền) → báo, bỏ sổ khỏi danh sách, về sổ khác.
- **Ghi khoản**: ghi ngay vào máy (Firestore offline) → tự gửi lên. **Lịch sử ghi nhận (từ 2.9.3)**: mỗi khoản chỉ hiện chấm màu, danh mục, người · ghi chú · phương thức và số tiền — **cây bút và thùng rác ẩn**. **Ấn giữ ~1,2 giây** vào khoản → khoản tô đỏ nhạt, hiện **cây bút + thùng rác cạnh nhau** (rung nhẹ, tự ẩn sau 6 giây hoặc khi chạm chỗ khác). Cây bút = sửa (mở trang Ghi chép với khoản đó, ghi đè cùng id; dùng cho sửa nhỏ). Thùng rác = xoá ngay khoản đó, có "Hoàn tác". **Chạm nhanh vào khoản không làm gì** (trước 2.9.3 chạm = mở sửa và cây bút hiện sẵn). Không có nút X để tránh lỡ tay.
- **Danh mục "Khác" = thêm danh mục mới (từ 2.9)**: "Khác" luôn có và luôn ở cuối danh sách (chi và thu). Chọn chip **Khác** → hiện ô **"Gõ danh mục cụ thể, VD: Tiết kiệm"** (con trỏ nhảy vào ô). **Từ 2.9.2 bắt buộc gõ** ("Khác là khác gì"): để trống mà bấm Lưu → không lưu, báo "Gõ tên danh mục cụ thể (VD: Tiết kiệm) rồi bấm Lưu." và đưa con trỏ vào ô; riêng khi **sửa** một khoản cũ vốn ở "Khác" thì để trống vẫn giữ "Khác".
  - gõ tên mới → chuẩn hoá (bỏ khoảng trắng thừa, tối đa 40 ký tự, viết hoa chữ đầu: "tiết  kiệm" → "Tiết kiệm") → khoản ghi vào danh mục đó, danh mục được thêm vào sổ bằng `DB.addCategory` (`arrayUnion` vào `catsOut`/`catsIn`, nên 2 người cùng thêm không mất của nhau) → mọi máy trong sổ tự có chip mới; lần sau chip mới được chọn sẵn; báo "Đã lưu … · thêm danh mục "Tiết kiệm"".
  - gõ trùng tên danh mục có sẵn (không phân biệt hoa thường) → dùng luôn danh mục có sẵn, không tạo trùng.
  - (2.9.0–2.9.1: để trống → ghi vào "Khác"; bỏ từ 2.9.2.)
  - Sửa một khoản có danh mục đã bị xoá khỏi danh sách → tự chọn "Khác" và điền sẵn tên cũ (giữ nguyên, không tự thêm lại vào danh sách).
  - Màu chấm danh mục: 8 màu cố định (`--s1..--s8`, có bản cho nền tối, đã kiểm tra người mù màu phân biệt được). "Khác" màu xám `--s0`. **Tiết kiệm luôn xanh lá `--s6`** (từ 2.9.3, mọi danh mục có chữ "tiết kiệm", không phân biệt dấu/hoa thường — `isSave`): chấm màu, phần trong biểu đồ, và **số tiền trong lịch sử cũng màu xanh lá**; các danh mục khác xoay vòng 7 màu còn lại theo vị trí (không dùng xanh lá).
- **Xu hướng** (Thống kê › Xu hướng): kỳ Ngày (30) · Tuần (thứ 2→CN, 12) · Tháng (12) · Quý (8) · Năm (5); tính trong `fb.js` (`buckets`/`bucketize`) giống hệt Code.gs, **mỗi kỳ có thêm `byCat {chi:{danh mục: tiền}, thu:{…}}`** → tải 1 lần, đổi kiểu xem không tải lại (lưu máy `tr2_<sổ>_<kỳ>`). 3 kiểu xem (từ 2.9, nhớ lựa chọn):
  - **Tổng thu chi**: 2 đường Thu/Chi (bật/tắt từng đường), chạm biểu đồ xem Thu · Chi · Chênh lệch từng kỳ, % chi so với kỳ trước.
  - **Theo nhóm**: chọn **Nhóm chi** hoặc **Nhóm thu** → biểu đồ **cột chồng**, mỗi kỳ 1 cột chia theo danh mục: 6 danh mục nhiều tiền nhất trong khoảng đang xem có màu riêng, phần còn lại (kể cả "Khác") gộp màu xám "Còn lại"; giữa các phần cách 2px, đầu cột bo tròn. Chú thích màu ở trên. Chạm 1 cột → bảng chi tiết kỳ đó: từng danh mục (số tiền, % trong nhóm, tăng/giảm so với kỳ trước hoặc "mới") + tổng nhóm. Chạm tên danh mục (ở chú thích hoặc bảng chi tiết) → chuyển sang "Theo danh mục" của danh mục đó.
  - **Theo danh mục**: chọn 1 danh mục (ô chọn chia Nhóm chi / Nhóm thu, có cả danh mục cũ còn trong dữ liệu) → đường xu hướng màu của danh mục; chạm kỳ → số tiền, phần trong nhóm (%), so với kỳ trước; tóm tắt tổng, trung bình, kỳ nhiều nhất.
  - Bỏ ô "Lọc nhóm" cũ (thay bằng "Theo danh mục").
  - **Khoảng thời gian của Xu hướng** (thêm sau 2.9.3, giao diện tự cập nhật): ô chọn dưới hàng Ngày/Tuần/Tháng/Quý/Năm — *Gần nhất (12 tháng / 30 ngày…)* (**mặc định**, như trước) hoặc *Tự chọn từ ngày… đến ngày…* (2 ô ngày). Tự chọn → `DB.seriesRange(sổ, kỳ, từ, đến)`: các kỳ phủ khoảng đó, kỳ đầu/cuối cắt đúng theo từ ngày/đến ngày (`rangeBuckets`), chỉ cộng khoản có ngày trong khoảng; tối đa 120 kỳ (quá thì hiện 120 kỳ cuối và ghi rõ, nên chọn kỳ lớn hơn). Cả 3 kiểu xem (Tổng, Theo nhóm, Theo danh mục) dùng khoảng này; câu tóm tắt ghi "01/09/2026 – 05/12/2026 (4 tháng): …". Nhớ lựa chọn (`trRg`, `trRf`, `trRt`).
  - **Lọc theo người** (thêm sau 2.9.3): ô **Mọi người / từng người** cạnh ô khoảng thời gian (người = thành viên sổ + người thêm tay + tên có trong dữ liệu, "Chưa ghi tên" nếu có khoản không ghi người). Mỗi kỳ trong dữ liệu xu hướng có sẵn `who {tên: {thu, chi, count, byCat}}` (`addWho` trong `bucketize`/`rangeBuckets`) → đổi người không phải tải lại; cả 3 kiểu xem và câu tóm tắt ("12 tháng gần nhất · Bố Tuấn: …") theo người đang chọn. Nhớ lựa chọn (`trWho`). Ô khoảng gần nhất ghi gọn "12 tháng qua", "30 ngày qua"….
- **Ngân sách**: theo nhóm chi, dùng chung cả sổ; vượt thì đỏ.
- **Chọn khoảng thời gian (thêm từ 2.9.3, giao diện tự cập nhật)** — phần xem theo tháng ở thanh trên (‹ T12/2026 ›, trang Ghi chép, ngân sách, `watchMonth`) giữ nguyên:
  - **Chọn nhanh tháng**: chạm vào nhãn **T12/2026** ở thanh trên → bảng 12 tháng (T1…T12, tháng đang xem tô xanh, tháng hiện tại viền xanh), ‹ › đổi năm; **chạm "Năm 2026 ▾" → bảng 12 năm** (‹ › lùi/tới 12 năm, năm hiện tại viền xanh) để chọn nhanh năm rồi quay về bảng tháng của năm đó; nút "Về tháng này" / "Đóng" — nhảy thẳng tới tháng bất kỳ, không phải bấm ‹ từng tháng (‹ › vẫn dùng được như cũ).
  - **Sổ ghi** có ô **Khoảng thời gian**: *Tháng đang xem (T../....)* (**mặc định**, = tháng ở thanh trên, như trước) · *Toàn bộ lịch sử* · *Hôm nay* · *Tuần này* (thứ 2→CN) · *Năm nay* · *Tự chọn từ ngày… đến ngày…* (2 ô ngày; chọn 1 ngày thì để 2 ô bằng nhau). Dòng tóm tắt: khoảng · số khoản · thu · chi (theo cả bộ lọc người/loại/tìm). Ngày khác năm nay ghi kèm năm (VD "T4, 17/9/2025"). Nhiều khoản → hiện 300 khoản, nút **"Xem thêm (còn N khoản)"**. Khoản cũ vẫn ấn giữ → cây bút để sửa / thùng rác để xoá; sửa xong danh sách tự cập nhật.
  - **Thống kê › Theo danh mục và Theo người** dùng chung 1 ô Khoảng thời gian (mặc định *Tháng đang xem* = như trước); khoảng khác thì cộng mọi khoản chi trong khoảng, **ngân sách (còn/vượt) chỉ hiện khi xem theo tháng**. Xu hướng giữ nguyên (Ngày/Tuần/Tháng/Quý/Năm).
  - Dữ liệu: khoảng khác "Tháng đang xem" → `DB.watchRange(sổ, từ, đến)` (rỗng = toàn bộ sổ) theo dõi trực tiếp, chỉ bật khi đang chọn khoảng đó, đổi sổ thì tắt; nhớ lựa chọn trên máy (`rg_h`, `rg_k`, ngày tự chọn `rgf_*`/`rgt_*`). Mặc định xem theo tháng nên không tốn thêm lượt đọc; chọn "Toàn bộ lịch sử" thì đọc 1 lần toàn bộ khoản của sổ (gói miễn phí 50.000 lượt đọc/ngày).

## 5b. Giao diện chia trang (từ 2.6)
- Thanh công cụ lớn cố định trên cùng (dưới thanh tên sổ/tháng): **Ghi chép · Sổ ghi · Thống kê · Cài đặt**; mỗi mục là một trang (`data-pg`), không còn cuộn dài.
  - Ghi chép = ô nhập + "Còn lại tháng này". Sổ ghi = danh sách khoản theo khoảng thời gian đã chọn (mặc định tháng đang xem) (ấn giữ 1,2 giây vào khoản → hiện cây bút (sửa → tự về trang Ghi chép) và thùng rác (xoá)).
  - **Thống kê** có nhánh con: Xu hướng (Ngày (30 ngày) · Tuần · Tháng · Quý · Năm) · Theo danh mục · Theo người. **Cài đặt** có nhánh con: Ghi nhanh · Sổ đang dùng · Các sổ · Google Sheet & Excel (gồm mục Nâng cao) · Tài khoản. Bấm tiêu đề nhánh → chỉ hiện nhánh đó (`data-sub`).
  - Nhớ trang/nhánh đang xem (localStorage `nav`). Nút tên sổ ở đầu → Cài đặt › Các sổ. Mở sổ / tham gia sổ xong → về Ghi chép. `window.showFor(sel)` mở đúng trang chứa một phần tử (test dùng để bấm như người dùng).
  - Biểu đồ xu hướng vẽ lại khi mở nhánh Xu hướng (lúc ẩn không đo được kích thước).

## 6. Ghi nhanh trên màn hình khoá (Android)
- **Bảng tự hiện mỗi khi khoá máy (từ 2.3)**: `LockService` là dịch vụ nền (foreground, loại `specialUse`, dùng chung thông báo ghim ID 7). Dịch vụ nghe `SCREEN_OFF`: tắt màn hình thì đặt sẵn `QuickAddActivity` (chế độ `lock`) lên trên màn hình khoá, nên bật màn hình lên là thấy ngay. Nghe thêm `SCREEN_ON` dự phòng (thử sau 0,3 s và 1,2 s): máy đang khoá mà bảng chưa hiện thì mở. Log tag `SoChiTieuLock`. Đang gọi điện thì không hiện.
  - Điều kiện chạy: công tắc **"Bảng ghi nhanh trên màn hình khoá"** (`lockOn`, mặc định bật) **và** quyền **"Hiển thị trên ứng dụng khác"** (`SYSTEM_ALERT_WINDOW`, để được mở màn hình từ nền). `LockService.sync()` chạy khi mở app, khi đổi công tắc, khi khởi động máy.
  - **Xiaomi/Redmi/POCO** (MIUI/HyperOS): còn phải bật trong Quyền khác: **"Hiển thị trên màn hình khoá"** (AppOps 10020) + **"Mở cửa sổ mới khi đang chạy nền"** (10021), cộng thêm Tự khởi động và Pin "Không hạn chế". `Perms.java` đọc trạng thái 10020/10021 và mở thẳng trang quyền của Xiaomi (`com.miui.securitycenter`). Cài đặt hiện danh sách ✓ / ! / • kèm nút "Mở".
  - **Bố cục từ 2.5** (theo yêu cầu): không còn chữ "GHI NHANH CHI TIÊU"; **khung thu chi ở nửa trên** (hàng Danh mục + **Phương thức** (Tiền mặt, Ngân hàng…; mặc định phương thức đã chọn trong app; danh sách từ sổ, gửi xuống qua `setConfig.methods`); bên phải nút Chi/Thu có **biểu tượng app**: chạm → nhập mật khẩu/vân tay → mở thẳng app; nhãn chuyển thành chữ gợi ý trong ô cho gọn: Chi/Thu, Danh mục, Số tiền, nút +10k…, Ghi chú, Huỷ/Lưu); **giờ + thứ/ngày ở giữa** (chạy thật); **nửa dưới là thông báo của máy**: `NotiListener` (NotificationListenerService, quyền "Truy cập thông báo") → danh sách thẻ (biểu tượng + tên app · giờ, tiêu đề, nội dung 3 dòng; đọc được mọi kiểu: thường, chữ dài, **hội thoại** (Messenger/Zalo: tên cuộc trò chuyện + tin cuối, nhóm thì "Người gửi: tin"), **hộp thư** (3 dòng cuối), chữ phụ/chữ chạy; người dùng phải bật cả 3 loại trong "Notification read, reply & control": SMS/tin nhắn/giao tiếp, Notifications, Silent), lướt dọc để xem, vuốt ngang để bỏ (nếu xoá được), **chạm → mở khoá rồi mở luôn app của thông báo** (từ 2.9.1: gửi `contentIntent` của thông báo kèm `ActivityOptions.setPendingIntentBackgroundActivityStartMode` — Android 14+ bắt app gửi phải cho phép rõ ràng, không thì app kia bị chặn mở; thông báo không có/hết hạn lệnh mở → mở app đó từ biểu tượng (`getLaunchIntentForPackage`); thông báo loại tự xoá khi chạm thì xoá; việc "mở sau khi mở khoá" chạy đúng 1 lần dù tín hiệu đến từ hộp mở khoá hay `USER_PRESENT`, tắt màn hình thì huỷ). Chưa bật quyền → nửa dưới ghi rõ cần bật ở đâu (App info › ⋮ › Allow restricted settings nếu bị chặn); đã bật mà máy ngắt kết nối → `requestRebind` mỗi lần bảng hiện. Tôn trọng cài đặt máy: tắt thông báo trên màn hình khoá → ghi "Máy đang tắt hiển thị thông báo trên màn hình khoá"; ẩn nội dung nhạy cảm → bản công khai hoặc "Nội dung bị ẩn"; bỏ thông báo VISIBILITY_SECRET và của chính app. Vuốt lên trên danh sách thông báo cũng mở khoá (xem mục ngay dưới, từ 2.9). Máy cài ngoài (APK) trên Android 13+/HyperOS: nếu công tắc "Truy cập thông báo" bị mờ → Thông tin ứng dụng → ⋮ → Cho phép cài đặt hạn chế.
  - Giao diện chế độ khoá (2.4.1): tiêu đề "GHI NHANH CHI TIÊU" + tên sổ, khung thu chi, **giờ chạy theo thời gian thực** (TextClock) + thứ/ngày tiếng Việt cập nhật theo giờ; **không còn nút "Mở khoá máy"** — **vuốt nhanh lên ở bất kỳ đâu** (≥ 120 dp, ≥ 0,4 dp/ms; kéo chậm vẫn là cuộn) → `requestDismissKeyguard` hiện ô mật khẩu/vân tay của máy. Bản cũ (2.3.1): hình nền máy + lớp tối; trên cùng tiêu đề **"GHI NHANH CHI TIÊU"** (kèm tên sổ); thẻ trắng gọn (Chi/Thu, Danh mục, Số tiền, Ghi chú, Huỷ/Lưu); **giờ + "Thứ Sáu, 04/12/2026" nằm giữa** (ngày luôn tiếng Việt); phần dưới là **ô trống** (thấy hình nền); dưới cùng nút nhỏ "Mở khoá máy ›" (gọi `requestDismissKeyguard`). Không tự bật bàn phím. Lưu xong thì xoá ô và báo "✓ đã ghi…", giữ bảng để ghi tiếp. Huỷ thì ẩn bảng, hiện màn hình khoá thường.
  - **Vuốt lên trên vùng thông báo cũng mở khoá (từ 2.9)**: thông báo ít, vừa khung (hoặc danh sách đã cuộn tới cuối) → vuốt lên trên thông báo mở ô mật khẩu như mọi chỗ khác (≥ 120 dp, ≥ 0,4 dp/ms). Thông báo nhiều, danh sách còn cuộn xuống được → **kéo ngắn/chậm = cuộn xem thông báo**, **vuốt dài và nhanh (≥ 250 dp, ≥ 0,8 dp/ms) = mở khoá** (bắt ở `dispatchTouchEvent`, huỷ phần cuộn rồi `requestDismissKeyguard`).
  - Mở khoá (vân tay/khuôn mặt/mã) → `USER_PRESENT` → bảng tự đóng. Bật màn hình mà máy không khoá → bảng tự đóng.
  - Test máy ảo: cấp quyền bằng `appops`, mở app với `--ez lockOn true`, kiểm tra dịch vụ chạy foreground → Home → tắt rồi bật màn hình → bảng hiện, `KeyguardShowing=true`; `wm dismiss-keyguard` → bảng ẩn.
- **Thông báo ghim** kênh `quick_add_lock`, mức DEFAULT nhưng tắt âm thanh/rung/đèn, hiện công khai trên màn hình khoá. Kênh cũ `quick_add` (mức LOW) bị xoá khi chạy, vì Android 12+ ẩn thông báo "im lặng" trên màn hình khoá.
  - **Từ 2.9.3 chỉ ghi "Sổ chi tiêu" · "Chạm để ghi nhanh"**: không hiện số tiền/khoản vừa ghi, không còn nút ghi một chạm có số tiền cố định ("Ăn sáng 30k"…) và nút "Ghi khoản khác"; mục sửa 2 nút đó trong Cài đặt › Ghi nhanh cũng bỏ. Chạm vào thông báo → **bảng ghi nhanh** (`QuickAddActivity`).
  - **Luôn ghim**: `setOngoing` + là thông báo của dịch vụ `LockService`; Android 14+ vẫn cho vuốt bỏ → `deleteIntent` (`QuickReceiver.ACT_REPOST`) ghim lại ngay (khi bảng khoá đang bật hoặc công tắc "Thông báo ghi nhanh" bật).
- **Bảng ghi nhanh `QuickAddActivity`**: `showWhenLocked` + `turnScreenOn`, hiện đè lên màn hình khoá, máy vẫn khoá. Task riêng (`taskAffinity vn.sochitieu.quickadd`), không hiện trong Gần đây.
  - Chọn **− Khoản chi / + Khoản thu** (bạn tự chọn). Danh sách danh mục đổi theo loại.
  - Ô **Danh mục**: danh mục của sổ đang dùng (`catsOut`/`catsIn` app lưu khi mở sổ; chưa có thì mặc định), **"Khác" luôn ở cuối**. Chọn **"Khác"** → **chính ô danh mục đổi thành ô gõ "Gõ danh mục mới"** (từ 2.9.2: không còn để chữ "Khác"; bàn phím tự bật; nút **▾** bên cạnh để quay lại danh sách và mở luôn danh sách chọn). Gõ tên mới → `QuickAdd.normCat` chuẩn hoá → khoản ghi vào danh mục đó, danh mục được thêm vào sổ (`arrayUnion` lên `books/{bookId}`) và vào máy, lưu xong ô danh mục trở lại danh sách và **chọn sẵn danh mục vừa gõ**; trùng tên có sẵn → dùng cái có sẵn; **để trống → không lưu**, báo "Gõ tên danh mục cụ thể (VD: Tiết kiệm) rồi bấm Lưu.".
  - Ô **Số tiền**: bàn phím số, tự chấm hàng nghìn, nút +10k…+500k, ×1.000, Xoá. Ghi chú không bắt buộc.
  - Chỉ cho THÊM khoản, **không hiện số liệu sổ**.
- `QuickAdd.write` (dùng chung cho bảng và 2 nút): ghi `books/{bookId}/tx/{id}` gồm type, amount, cat, note, who, method, date, month, by, at, updatedAt. Chờ tối đa 6 giây; quá thì báo "Có mạng sẽ tự gửi lên" (Firestore tự gửi sau). Bật đồng bộ Apps Script thì gửi thêm dòng. Chưa đăng nhập/chưa mở sổ thì báo "Mở app và đăng nhập Google trước đã".
- Cài đặt → Ghi nhanh: nút **"Thử bảng ghi nhanh"** và **"Cài đặt hiện trên màn hình khoá"** (mở cài đặt kênh thông báo; máy OPPO/Realme/Xiaomi có thể phải bật "Màn hình khoá" cho app).
- `Parse.java` (hiểu `45k`, `1tr2`, `+15tr lương`…) vẫn giữ cho bộ test, nhưng thông báo không còn ô gõ chữ (RemoteInput), vì nhiều hãng bắt mở khoá khi gõ ở đó.
- Test máy ảo (`smoke.sh`): khoá máy → mở bảng → kiểm tra bảng hiện, `KeyguardShowing=true`, `Occluded=true`, số tự chấm `45.000`, chọn Thu thì đổi sang danh mục thu, chọn "Khác" thì ô danh mục đổi thành ô gõ (danh sách ẩn, có nút ▾), bấm Lưu khi chưa gõ tên thì nhắc gõ và không lưu, gõ được tên, bấm Lưu khi chưa đăng nhập thì báo đúng và không crash. Thông báo ghim chỉ có "Sổ chi tiêu" + "Chạm để ghi nhanh" (không số tiền, không nút), có `deleteIntent`. Vuốt lên ngay trên dòng thông báo → mở khoá; 18 thông báo: kéo ngắn → danh sách cuộn, bảng vẫn còn; vuốt dài nhanh → mở khoá. Chạm thông báo có lệnh mở (app phụ `testnoti` chỉ dùng khi test, đăng thông báo "BamDeMoAppThu") → mở khoá rồi màn hình của app đó hiện lên. Máy ảo Android 14 từ 2.9.1.

## 7. Google Sheet & Excel (Cài đặt → "Google Sheet & Excel")
### 7.1 Google Sheet một chạm (khuyên dùng, không cần link/mã) — giống mẫu QUAN_LY_CHI_TIEU (từ 2.4)
- **Ai tạo được**: sổ **cá nhân** → chính tài khoản đó (mỗi tài khoản 1 file riêng). Sổ **nhóm** → **chỉ chủ sổ** tạo **1 file chung**; thành viên không có nút tạo. Luật Firestore chặn thành viên sổ nhóm gắn/đổi/gỡ `gsheet` (đã xuất bản 04/12/2026).
- Bấm "Tạo Google Sheet cho sổ này" → Android `AuthorizationClient` xin quyền **`drive.file`** (chỉ file do app tạo; non-sensitive; Sheets API đã bật) → tạo file "Sổ chi tiêu – <tên sổ>" (vi_VN, giờ VN) với 5 tab:
  - **DASHBOARD** (giống mẫu): B1 tiêu đề ("QUẢN LÝ CHI TIÊU CÁ NHÂN – <tên>" hoặc "QUẢN LÝ CHI TIÊU – <tên sổ>"); C3 **Xem theo** Ngày/Tuần/Tháng/Năm; C4 **Chọn ngày** (mặc định ngày tạo); C5/C6 từ–đến; D6 "Kiểm tra số liệu: PASS (7/7)"; **C7 "Xem của"** (Tất cả / từng người, danh sách từ DANH_MUC!I) — mọi bảng lọc theo người qua ô ẩn Z7 (`"<>#ALL#"` khi Tất cả); Tổng quan (thu, chi, còn lại, số giao dịch, chi TB/ngày); Chi theo nhóm (15 dòng, dòng cuối gom "Các nhóm khác" nếu > 15 nhóm); theo ngày trong tháng; theo tuần (thứ 2→CN); theo tháng trong năm; 4 biểu đồ (thanh theo nhóm, cột thu–chi theo ngày, **cột thu–chi theo tuần** (từ 2.7), cột theo tháng). File tạo từ 2.4–2.6 (`gsheet.v = 2`) được bổ sung biểu đồ tuần ở lần đồng bộ sau rồi lên `v = 3`.
  - **THEO_NGUOI**: tổng quan theo người (thu, chi, %, số khoản, khoản lớn nhất, chưa ghi tên, tên khác), người × nhóm chi, chi theo tháng của từng người (tối đa 12 người, lấy từ DANH_MUC!G).
  - **CHI_TIEU**: A Ngày (số ngày thật), B Loại (Thu/Chi), C Nhóm, D Nội dung, E Số tiền, F Phương thức, G Ghi chú, H Người, Z Mã dòng app. Ghi chú J1: dữ liệu do app ghi, sửa trực tiếp sẽ bị ghi đè.
  - **DANH_MUC**: A nhóm chi, C nhóm thu, E phương thức, G người, I danh sách "Xem của" (Tất cả + người). Danh mục = của sổ + danh mục có trong dữ liệu (kể cả danh mục mới).
  - **CHECK**: 7 phép kiểm tra tự tính lại bằng SUMPRODUCT (cũng theo "Xem của").
- Công thức dùng **vùng có tên** CT_NGAY, CT_LOAI, CT_NHOM, CT_TIEN, CT_NGUOI (CHI_TIEU dòng 2..19000), viết theo vi_VN (dấu `;`, `0,5`). Mỗi bảng ghi 1 dòng mẫu rồi `copyPaste` (dùng `ROW()`/`COLUMN()`), cả mẫu ~57 KB, gửi 1 lần. Đã chạy thử trên Google Sheet thật (04/12/2026): dữ liệu 3 người + khoản chưa ghi tên + danh mục mới → Tổng thu 15.000.000, chi 627.000, CHECK PASS 7/7; lọc "Bố Tuấn" → thu 15.000.000, chi 200.000, PASS; THEO_NGUOI chia đúng; định dạng, 3 biểu đồ, ô chọn, khoá đều được API nhận.
- **Khoá**: sổ nhóm → cả 5 tab khoá, chỉ email chủ sổ sửa được; DASHBOARD chừa ô C3:C4 và C7 để thành viên đổi kỳ xem và lọc người (lưu ý: file chung nên ô chọn cũng dùng chung). Sổ cá nhân → khoá dạng cảnh báo.
- **Chia sẻ** (sổ nhóm, `gsShare`): máy chủ sổ so danh sách email thành viên với `gsheet.shared`; thiếu thì thêm quyền `writer` qua Drive API (có thư báo), ai bị mời ra thì gỡ quyền. Thành viên thấy: "File Google Sheet chung… đã chia sẻ vào email Google của bạn (<email>)".
- Lưu `books/{b}.gsheet = { id, url, ids{tab: sheetId}, v: 2, formatted, title, ownerUid, ownerName, shared[] }`.
- **Đồng bộ**: máy chủ file theo dõi mọi khoản; có thay đổi → gom 3 giây → `ensureTemplate` (chỉ dựng mẫu 1 lần; file bản cũ CHI_TIET/TONG_HOP được nâng cấp tại chỗ) → xoá rồi ghi lại CHI_TIEU + DANH_MUC (công thức tự tính phần còn lại) → chia sẻ nếu danh sách thành viên đổi. Danh mục / người / thành viên đổi cũng tự cập nhật.
- Token Drive giữ 50 phút; hết hạn thì xin lại im lặng, cần hộp thoại thì báo bấm "Cập nhật ngay". File bị xoá (404) → báo "Ngừng tự cập nhật" rồi tạo lại.
### 7.2 Thư mục "A_QUẢN LÝ CHI TIÊU" và Xuất Excel (từ 2.6)
- Mọi file app xuất ra nằm trong thư mục **A_QUẢN LÝ CHI TIÊU** ở Google Drive của người dùng. Quyền `drive.file` chỉ ghi được vào thư mục **do app tạo**, nên app tự tạo thư mục cùng tên (hoặc dùng lại thư mục app đã tạo trước đó: tìm theo tên, lưu id trong localStorage `gFolder` và `gsheet.folder`). Thư mục cùng tên do người dùng tự tạo trước đó app không thấy được → có thể có 2 thư mục trùng tên; người dùng tự kéo file cũ sang thư mục của app.
- File Google Sheet một chạm: lần đồng bộ đầu (hoặc file tạo trước 2.6) → chuyển vào thư mục (`moveToFolder`: thêm thư mục, bỏ chỗ cũ).
- **Xuất Excel vào Drive** (`xlBtn`): phạm vi tháng đang xem / cả năm / toàn bộ sổ → file `So-chi-tieu_<ten-so>_<phạm vi>.xlsx` (trang "Chi tiết" + "Tổng hợp") tải lên thư mục bằng `uploadType=multipart` (base64). **Gửi file** (`xlShare`): mở bảng chia sẻ Android (FileProvider `vn.sochitieu.giadinh.files`).
### 7.3 Nâng cao: file Google Sheet có sẵn + Apps Script (mục thu gọn)
- Dành cho file QUAN_LY_CHI_TIEU có Apps Script (`Code.gs`): dán link `…/exec` + mã file (ô B2 tab APP_CAI_DAT) → "Lưu và kiểm tra".
- Mỗi khoản ghi/xoá → gửi sang Apps Script (mất mạng thì xếp hàng gửi sau); có "Nhập dữ liệu cũ từ Sheet" và "Đẩy toàn bộ sổ lên Sheet" (lệnh `bulk`). Danh sách người → APP_CAI_DAT!B3 (tab THEO_NGUOI tự theo).
- Code.gs: ghi tab CHI_TIEU cột A–G + H "Người" + Z "Mã dòng"; giữ DASHBOARD/CHECK; setup mở rộng 10.000 dòng, đổi giờ VN, tự dò dấu `,`/`;` cho công thức THEO_NGUOI.

## 8. Cập nhật & phát hành
- Sửa code → `git push` lên `main` → Actions: test Code.gs → build JS → test luật (emulator) → test app 3 người (emulator + Sheets/Apps Script giả) → unit test → build APK (ký `app/release.jks`, cài đè được) → chạy thử Android 14 ảo → nhánh `apk`.
- Sửa Code.gs: dán vào Apps Script → Triển khai → Quản lý bản triển khai → Phiên bản mới (link giữ nguyên).
- Sửa luật: sửa `firestore.rules` → test đạt → dán vào Firebase Console → Firestore → Rules → Publish.

## 8b. Tự cập nhật (từ 2.8) — không cần tải lại APK cho phần lớn thay đổi
- **Giao diện + chức năng** (`index.html`, `fb.js` = mọi màn hình, thống kê, Google Sheet/Excel, đồng bộ…) được phát qua nhánh `apk` của kho code (công khai): `web/manifest.json` + 2 file. CI **chỉ phát khi mọi bài kiểm tra đạt**. `web.version` = số lần build (`github.run_number`), `minNative` = versionCode APK tối thiểu (file `web/MIN_NATIVE`; tăng khi giao diện cần chức năng Android mới).
- App (`Ota.java`): mỗi lần mở (sau 2,5–3 giây) tải manifest; có bản mới hơn bản đang dùng → tải từng file, **kiểm tra SHA-256**, lưu vào bộ nhớ riêng của app (`files/web`), rồi:
  - đang ở màn hình đăng nhập → tự mở lại dùng bản mới; đã vào app → thanh vàng "Đã tải xong bản cập nhật mới… [Dùng ngay]" (không thì lần mở sau tự dùng).
  - WebView vẫn ở địa chỉ `https://appassets.androidplatform.net/assets/…` (giữ nguyên dữ liệu ngoại tuyến, đăng nhập); `/assets/` lấy file từ `files/web` nếu có, không thì từ APK.
  - **An toàn**: giao diện gọi `webOk()` khi mở được; bản tải về mở lỗi 2 lần liền → tự xoá, quay về bản trong APK và đánh dấu bản lỗi để không tải lại. Bản trong APK mới hơn bản đã tải (sau khi cài APK mới) → xoá bản đã tải.
- **Phần Android** (màn hình khoá, thông báo, quyền, dịch vụ nền) vẫn cần APK mới: manifest có `apk.versionCode` lớn hơn bản đang cài → thanh vàng "Có bản cài đặt mới… [Cập nhật]" → app tải `SoChiTieu.apk` (kiểm tra SHA-256) và mở trình cài của Android (lần đầu phải bật "Cho phép cài từ nguồn này"; Android tự kiểm tra cùng chữ ký). Ghi chú bản cài lấy từ `web/APK_NOTES`. Cài đặt › Tài khoản: phiên bản app/giao diện + nút "Kiểm tra cập nhật".
- Nếu sau này bán trên Google Play: phải tắt phần tự tải APK (Play tự cập nhật; chính sách Play cấm app tự cài APK).
- Kiểm tra trên máy ảo: CI đóng thêm `SoChiTieu-old.apk` (đánh dấu giao diện bản 1) → cài, mở → phải thấy log `downloaded web=<bản mới nhất>` và `active=true current=<bản đó>` (chỉ chạy khi nhánh `apk` đã có manifest).

## 9. Giới hạn / việc sau
- Chưa tự kiểm tra được: đăng nhập Google và quyền Drive trên **điện thoại thật** (máy ảo không có tài khoản Google); bảng ghi nhanh trên màn hình khoá của từng hãng máy (đã chạy đúng trên máy ảo Android 14).
- Đăng nhập bằng số điện thoại: cần gói Blaze (gắn thẻ, SMS tính phí) — chưa bật.
- Bán trên Google Play: phí 25 USD một lần; tài khoản cá nhân mới phải thử kín ≥12 người trong 14 ngày; xác minh nhà phát triển cho app cài ngoài sẽ mở rộng toàn cầu từ 2027.

## 10. Nhật ký thay đổi
- **Sau 2.9.3** (05–06/12/2026, tự cập nhật giao diện): Xu hướng thêm khoảng "Tự chọn từ ngày… đến ngày…" và lọc theo người.
- **2.9.3** (05/12/2026): chạm "T12/2026" để chọn nhanh tháng/năm; Sổ ghi và Thống kê (Theo danh mục, Theo người) có ô chọn khoảng thời gian (tháng đang xem — mặc định, toàn bộ lịch sử, hôm nay, tuần này, năm nay, tự chọn từ ngày–đến ngày), sửa được khoản cũ; Tiết kiệm luôn màu xanh lá (chấm, biểu đồ, số tiền trong lịch sử); lịch sử ghi nhận ẩn cây bút và thùng rác, ấn giữ ~1,2 giây mới hiện cả hai cạnh nhau, chạm nhanh không mở sửa; thông báo ghim gọn "Sổ chi tiêu · Chạm để ghi nhanh" (bỏ dòng số tiền vừa ghi và các nút số tiền cố định), lỡ vuốt bỏ thì tự ghim lại.
- **2.9.2** (05/12/2026): chọn "Khác" bắt buộc gõ rõ danh mục (bảng khoá: ô danh mục đổi thành ô gõ, nút ▾ quay lại danh sách, lưu xong chọn sẵn danh mục mới; trong app: để trống thì nhắc, không lưu).
- **2.9.1** (04/12/2026): chạm vào thông báo trên bảng khoá → mở khoá xong mở luôn app của thông báo (sửa lỗi Android 14+ chặn mở); test máy ảo chuyển sang Android 14, thêm bài chạm thông báo mở đúng app.
- **2.9.0** (04/12/2026): chọn "Khác" (trong app và bảng khoá) là hiện ô gõ danh mục mới (VD: Tiết kiệm), tự thêm vào sổ; Thống kê › Xu hướng thêm "Theo nhóm" (cột chồng theo danh mục của nhóm chi/thu, bảng chi tiết từng kỳ) và "Theo danh mục" (đường của 1 danh mục); màu danh mục mới (8 màu cố định); bảng khoá: vuốt lên trên vùng thông báo cũng mở ô mật khẩu.
- **2.8.2** (04/12/2026): thông báo trên bảng khoá đọc được kiểu hội thoại (Messenger, Zalo) và hộp thư (Gmail); test máy ảo đăng 3 kiểu thông báo.
- **2.8.1** (04/12/2026): bảng màn hình khoá báo rõ khi chưa bật "Truy cập thông báo"; tự nối lại phần đọc thông báo; kiểm tra quyền chắc hơn (NotificationManagerCompat). Người dùng giữ tính năng đọc thông báo (không bỏ).
- **2.8** (04/12/2026): tự cập nhật giao diện/chức năng không cần cài lại APK; báo + cài APK mới trong app; thống kê xu hướng theo Ngày (30 ngày).
- **2.7** (04/12/2026): DASHBOARD thêm biểu đồ thu–chi theo tuần; bảng màn hình khoá thêm ô chọn Phương thức; lịch sử ghi nhận có nút cây bút để sửa.
- **2.6** (04/12/2026): giao diện chia trang (thanh công cụ lớn: Ghi chép · Sổ ghi · Thống kê · Cài đặt, có nhánh con); file Google Sheet và Excel lưu vào thư mục A_QUẢN LÝ CHI TIÊU trên Drive; nút Gửi file riêng.
- **2.5** (04/12/2026): màn hình khoá: bỏ tiêu đề, khung thu chi ở nửa trên, giờ ở giữa, thông báo của máy ở nửa dưới (quyền Truy cập thông báo); ấn giữ 1,2 giây mới hiện nút xoá (sửa lỗi: lần chạm đầu vào nút thùng rác sau khi ấn giữ bị nuốt); thêm biểu tượng app trên bảng khoá để mở khoá rồi vào app.
- **2.4.2** (04/12/2026): bỏ nút X trong danh sách; ấn giữ khoản mới hiện nút thùng rác để xoá.
- **2.4.1** (04/12/2026): màn hình khoá bỏ nút "Mở khoá máy", vuốt nhanh lên bất kỳ đâu để mở ô mật khẩu; giữ tiêu đề và đồng hồ chạy thật (test máy ảo đọc giờ 2 lần cách 61 giây).
- **2.4** (04/12/2026): Google Sheet một chạm dựng file giống mẫu QUAN_LY_CHI_TIEU (DASHBOARD + "Xem của" lọc theo người, THEO_NGUOI, CHI_TIEU, DANH_MUC, CHECK, 3 biểu đồ); sổ cá nhân mỗi tài khoản 1 file; sổ nhóm 1 file chung do chủ sổ tạo, tự chia sẻ/gỡ quyền thành viên, khoá chỉ chủ sổ sửa; luật Firestore: chỉ chủ sổ nhóm gắn được file chung.
- **2.3.1** (04/12/2026): bố cục màn hình khoá theo mẫu mới (ngày giờ ở giữa, ô trống phía dưới), ngày tiếng Việt, thử mở lại khi bật màn hình.
- **2.3** (04/12/2026): bảng "GHI NHANH CHI TIÊU" tự hiện trên màn hình khoá mỗi lần bật màn hình (theo mẫu người dùng vẽ: tiêu đề, bảng, ngày giờ); danh sách quyền và nút mở quyền riêng cho Xiaomi; mở khoá thì bảng tự ẩn.
- **2.2** (04/12/2026): bảng ghi nhanh hiện trên màn hình khoá không cần mở khoá (Chi/Thu, Danh mục, Số tiền; "Khác" thêm danh mục mới vào sổ); thông báo đổi kênh để hiện được trên màn hình khoá Android 12+; bỏ ô gõ chữ trong thông báo.
- **2.1** (04/12/2026): Google Sheet một chạm (drive.file), Xuất Excel, giấu đồng bộ Apps Script vào "Nâng cao"; sửa: khoản do chính người giữ file ghi cũng tự cập nhật sang Sheet.
- **2.0.1** (03/12/2026): sửa lỗi đăng nhập lần đầu `auth/duplicate-raw-id`.
- **2.0** (02/12/2026): chuyển sang Firebase: đăng nhập Google, sổ cá nhân/nhóm, mã mời, luật bảo mật; đồng bộ Apps Script tuỳ chọn; mời ra thì tự rời sổ.
- **1.x** (02/12/2026): bản Google Sheet + Apps Script, ghi nhanh màn hình khoá, biểu đồ xu hướng, tab THEO_NGUOI.
