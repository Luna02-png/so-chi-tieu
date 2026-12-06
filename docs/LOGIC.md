# Sổ chi tiêu — toàn bộ chức năng, yêu cầu và logic của app

> **Chỉ cần đọc file này.** Đây là nguồn duy nhất mô tả app: (A) quy tắc làm việc chủ app đã đặt, (B) danh sách đầy đủ chức năng đang có,
> (C) nhật ký **mọi yêu cầu** của chủ app (đã làm / đã huỷ), (1–9) logic chi tiết từng phần, (10) nhật ký phiên bản.
> Mỗi lần sửa app phải cập nhật **đủ** (B), (C), phần logic liên quan và (10) trong cùng lần sửa; bản giống hệt nằm trong Project Claude
> `claude/so-chi-tieu-v2-tong-quan.md`; tóm tắt lưu thêm vào bộ nhớ (memory) của Project.
> Phiên bản hiện tại: **2.9.6** (versionCode 31) — cập nhật 06/12/2026. Giao diện (web) tự cập nhật theo số lần build CI.

## A. Quy tắc làm việc (chủ app yêu cầu, luôn áp dụng)
- **Miễn phí hết**: Firebase gói Spark, không dùng dịch vụ trả phí (không SMS, không Blaze).
- **Làm và test ổn rồi mới giao**: chỉ báo xong khi CI đạt hết (Code.gs, luật Firestore, app 3 người, máy ảo Android 14).
- **Giữ nguyên logic đang chạy ổn**: yêu cầu mới là **thêm vào**, không tự thiết kế lại phần cũ (VD: xem theo tháng vẫn là mặc định).
- **Không tự gỡ/bỏ** chức năng nào đang có (cái giúp app tối ưu thì giữ); chỉ gỡ khi chủ app nói rõ "bỏ / gỡ" cái đó.
- Chức năng phần **giao diện** chỉ lên điện thoại sau khi CI đạt hết (tự cập nhật, bấm "Dùng ngay" ở thanh vàng); phần **Android** (bảng màn hình khoá, thông báo ghim) phải cài APK mới (thanh vàng "Cập nhật"). Báo chủ app rõ cái nào cần cài APK.
- **Mỗi thay đổi**: cập nhật file này (đủ chức năng + yêu cầu), đẩy lên Project doc, lưu bộ nhớ.
- Trả lời bằng tiếng Việt, ngắn gọn, dễ hiểu (chủ app không phải dân kỹ thuật). Máy chủ app: **Xiaomi, HyperOS, giao diện máy tiếng Anh**; cả nhà (chồng, con) dùng Android.
- **Không** đưa link/mã của file Sheet gia đình (link Apps Script `…/exec`, mã file) vào code, repo hay APK.
- Kho code `Luna02-png/so-chi-tieu`: chủ app muốn để **riêng tư**, nhưng hiện phải để **công khai** vì app tự cập nhật tải từ nhánh `apk` (đã báo; muốn riêng tư thì cần nơi phát bản cập nhật khác).
- Claude **không tự nhập** khoá API / token / mật khẩu vào bất kỳ ô nào (GitHub Secrets, khoá service account…): chủ app tự dán.
- Không tải file xuống máy của chủ app khi chưa được cho phép.
- Có thể **bán app** sau này (xem mục 9 về Google Play).

## B. Danh sách chức năng hiện có (2.9.6)
**Tài khoản & sổ**
- Đăng nhập Google; tự có sổ cá nhân; tạo sổ nhóm, mời bằng mã 8 ký tự, đổi mã, mời ra, tự rời, xoá sổ (chủ sổ); nhiều sổ, chọn sổ đang dùng.
- Ghi ngoại tuyến (mất mạng vẫn ghi, có mạng tự gửi); dữ liệu chung realtime cho cả nhóm.
- "Ai chi" = thành viên + người thêm tay (con nhỏ không dùng app).

**Ghi chép** (trang đầu)
- Chi/Thu, số tiền (tự chấm nghìn, **có số lẻ tối đa 2 chữ số, dấu "," — gõ "." cũng được**, VD 1.234,5; nút +10k…+500k, ×1.000, Xoá), danh mục dạng chip, người, ngày, phương thức, ghi chú; "Còn lại tháng này" (đã nhập Số dư → **bằng Tiền chi tiêu**, dòng nhỏ ghi Thu − Chi trong tháng).
- **Khác** = gõ danh mục mới (bắt buộc gõ tên cụ thể), tự thêm vào sổ cho mọi người; trùng tên thì dùng cái có sẵn; "Khác" luôn ở cuối.
- **Chọn nhiều danh mục** (chia 1 khoản cho nhiều danh mục): bấm **"☑ Chọn nhiều danh mục"** ngay cạnh chữ "Danh mục" → **chạm nhiều chip** (chip chọn có dấu ✓, chạm lại để bỏ; "Khác" = thêm danh mục mới) rồi nhập số tiền từng phần (VD mua vàng 10tr: Tích lũy vàng 6tr + Quà tặng 4tr) — phần 1 tự lấy số còn lại; mỗi phần cũng đổi được bằng ô chọn (có "＋ Danh mục mới…"). **Sửa khoản cũ** cũng chọn nhiều được (VD khoản đã ghi 1 danh mục → chia ra 2). Lưu thành từng khoản riêng, Sổ ghi ghi "Chia 1/2 của 10.000.000 ₫". **Chia chưa đủ vẫn lưu**: phần thiếu thành 1 khoản **"⚠ Chưa chia"** (cùng nhóm, tổng chi vẫn đúng) — sau vào Sổ ghi lọc **"Chưa chia đủ"**, ấn giữ phần đó → chọn danh mục hoặc chia tiếp.
- Màu danh mục cố định (8 màu); **Tiết kiệm luôn xanh lá**.

**Số dư** (thêm sau 2.9.5, giao diện tự cập nhật): 2 quỹ **Tiền chi tiêu** và **Tiết kiệm**. Nhập số tiền thật 1 lần (Cài đặt › Số dư) → từ đó tự tính: **Thu cộng vào Tiền chi tiêu**, **Chi trừ Tiền chi tiêu**, **Chi "Tiết kiệm" chuyển từ Tiền chi tiêu sang Tiết kiệm**; Tiết kiệm chỉ tăng khi chủ app bỏ tiền vào. **Chuyển quỹ** (VD rút tiết kiệm ra tiêu, không tính thu/chi), **Chỉnh số dư** (nhập lại số thật khi lệch, không ảnh hưởng thống kê). Số dư hiện ở đầu Ghi chép và Sổ ghi kèm "mỗi ngày tiêu tối đa khoảng X ₫" đến hết tháng; dùng chung cả sổ.

**Dán số tiền** (sao chép từ tin nhắn ngân hàng, Zalo, Excel…): ấn giữ ô số tiền → **Dán**, hoặc nút **Dán** cạnh Xoá (trang Ghi chép và bảng màn hình khoá). Hiểu 45.000 · 45,000 · 1.234,5 · 1,234.50 · 3.045.228 VND · 45k · 1,5tr · 1tr2; tin nhắn có nhiều số thì lấy số tiền (bỏ số tài khoản, ngày giờ). Dán được cả vào ô Số dư, Chuyển quỹ, Ngân sách.

**Sao chép số tiền**: **chạm vào số tiền** bất kỳ (khoản trong Sổ ghi, Còn lại / Tổng thu / Tổng chi, Thống kê theo danh mục / theo người, ô Thu · Chi · Chênh lệch của Xu hướng) → sao chép số đó (chỉ chữ số, VD `45000`; số lẻ `12,5`), báo "Đã sao chép số tiền: 45000".

**Sổ ghi** (lịch sử)
- Mặc định xem **tháng đang xem**; ô **Khoảng thời gian**: Toàn bộ lịch sử, Hôm nay, Tuần này, Năm nay, Tự chọn từ ngày–đến ngày; tìm chữ, lọc người, lọc thu/chi, lọc **Chưa chia đủ** (hiện cả nhóm của khoản chia chưa đủ; có nút "⚠ N khoản chưa chia đủ · Xem" khi khoảng đang xem có khoản như vậy); dòng tóm tắt; "Xem thêm".
- Cây bút và thùng rác **ẩn**; **ấn giữ ~1,2 giây** mới hiện **bút · thùng rác · Huỷ**: bút = sửa nhỏ, thùng rác = xoá (có Hoàn tác; số liệu cập nhật ngay), **Huỷ** = đổi ý, ẩn ngay (không phải chờ 6 giây). Chạm nhanh không làm gì. Sửa được khoản cũ.
- **Chọn nhanh tháng/năm**: chạm "T12/2026" → bảng 12 tháng, ‹ › đổi năm, chạm "Năm …" → bảng 12 năm, "Về tháng này".

**Thống kê**
- **Xu hướng**: chạm 1 kỳ (ngày/tuần/tháng…) → bảng **"Các khoản"** liệt kê từng khoản của kỳ đó (nhớ lại đã tiêu gì), có "Mở trong Sổ ghi ›" để sửa/xoá. Kỳ Ngày (30) / Tuần / Tháng / Quý / Năm; 3 kiểu xem **Tổng thu chi**, **Theo nhóm** (cột chồng theo danh mục, chi tiết từng kỳ), **Theo danh mục** (đường 1 danh mục); khoảng **Gần nhất** hoặc **Tự chọn từ ngày… đến ngày…**; **lọc theo người**.
- **Theo danh mục** và **Theo người**: theo khoảng thời gian (mặc định tháng đang xem), ngân sách còn/vượt khi xem theo tháng.
- Ngân sách theo nhóm chi, dùng chung cả sổ, vượt thì đỏ.

**Cài đặt**: Ghi nhanh (bảng màn hình khoá + danh sách quyền, **thông báo ghim + trạng thái quyền**), Sổ đang dùng (tên, người thêm tay, danh mục, phương thức, ngân sách, mã mời, thành viên), Các sổ, Google Sheet & Excel (+ Nâng cao), Tài khoản (phiên bản, kiểm tra cập nhật, đăng xuất).

**Bảng ghi nhanh trên màn hình khoá** (Android)
- Tự hiện mỗi lần tắt/bật màn hình, máy vẫn khoá. Nửa trên: Chi/Thu, Danh mục (Khác → ô danh mục đổi thành ô gõ), Phương thức, Số tiền (có số lẻ từ 2.9.5; dán số + nút "Dán" từ 2.9.6), Ghi chú, Huỷ/Lưu, biểu tượng app (mở khoá → vào app). Giữa: giờ + thứ/ngày chạy thật. Nửa dưới: **thông báo của máy** (lướt xem, vuốt ngang bỏ, **chạm → mở khoá rồi mở luôn app đó**).
- **Vuốt nhanh lên bất kỳ đâu** (kể cả trên thông báo) → ô mật khẩu; nhiều thông báo thì kéo ngắn = cuộn, vuốt dài nhanh = mở khoá. Mở khoá xong bảng tự ẩn.
- Chỉ cho thêm khoản, không hiện số liệu sổ.

**Thông báo ghim** "Sổ chi tiêu · Chạm để ghi nhanh"
- Luôn ghim trên màn hình khoá và thanh thông báo, không hiện số tiền, không nút; chạm → bảng ghi nhanh.
- **Luôn còn** (từ 2.9.4): bị vuốt bỏ, máy tự gỡ sau khi chạm (HyperOS), cập nhật app, khởi động lại máy, dịch vụ bị tắt → tự ghim lại. Mặc định bật; Cài đặt › Ghi nhanh hiện trạng thái quyền Thông báo + nút Bật.

**Google Sheet & Excel**
- Google Sheet một chạm giống mẫu QUAN_LY_CHI_TIEU (DASHBOARD lọc "Xem của", 4 biểu đồ gồm tuần, THEO_NGUOI, CHI_TIEU, DANH_MUC, CHECK), tự đồng bộ; sổ cá nhân 1 file/tài khoản; sổ nhóm 1 file chung do chủ sổ tạo, tự chia sẻ/gỡ quyền, khoá chỉ chủ sổ sửa.
- Xuất Excel (tháng / năm / toàn bộ) vào thư mục Drive **A_QUẢN LÝ CHI TIÊU**; Gửi file qua Zalo/Drive/Gmail.
- Nâng cao: đồng bộ file Sheet có sẵn qua Apps Script (nhập dữ liệu cũ, đẩy toàn bộ sổ).

**Tự cập nhật**: giao diện tự tải bản mới (chỉ khi CI đạt, kiểm tra SHA-256, tự quay về bản cũ nếu lỗi); phần Android cần APK mới thì app báo và cài trong app.

**Bảo mật**: luật Firestore chỉ thành viên đọc/ghi sổ; dữ liệu khoản được kiểm tra hợp lệ; chỉ chủ sổ nhóm gắn file Sheet chung.

## C. Nhật ký yêu cầu của chủ app
Ghi theo thứ tự. Lời yêu cầu được rút gọn sát ý chủ app. Cột cuối là bản đã làm.
| # | Ngày | Yêu cầu | Kết quả | Bản |
|---|---|---|---|---|
| 1 | 02/12 | Làm app quản lý chi tiêu cá nhân và gia đình, sau này mình, chồng, con đều dùng được | Làm app | 1.x |
| 2 | 02/12 | Ghi chi tiêu ngay ngoài màn hình khoá, không phải mở khoá | Ghi nhanh màn hình khoá | 1.x → 2.2 |
| 3 | 02/12 | Cả nhà dùng Android: app tải về (APK), dữ liệu ở Google Sheet | APK + Google Sheet | 1.x |
| 4 | 02/12 | Ghi vào file QUAN_LY_CHI_TIEU có sẵn (DASHBOARD, CHI_TIEU, DANH_MUC, CHECK): giữ cái có, thêm cái thiếu | Apps Script Code.gs | 1.x |
| 5 | 02/12 | Xem xu hướng thu chi (biểu đồ đường theo tuần, tháng, quý, năm); thêm tab theo người | Xu hướng, THEO_NGUOI | 1.x |
| 6 | 02/12 | Chuyển sang 1 máy chủ chung cho mọi người: đăng nhập Google (số điện thoại để sau), cá nhân chỉ cần đăng nhập, nhóm/gia đình vào bằng mã mời; **làm free hết** | Firebase Spark | 2.0 |
| 7 | 02/12 | Đưa dữ liệu Sheet gia đình cũ vào app mới, vẫn xuất ra Google Sheet | Nhập dữ liệu cũ, đồng bộ | 2.0 |
| 8 | 02–03/12 | Làm và test ổn rồi mới trả code | Quy tắc (mục A) | — |
| 9 | 02–03/12 | Ghi **toàn bộ logic** vào 1 file MD, sửa gì cũng cập nhật; lưu cả vào bộ nhớ | File này | — |
| 10 | 02–03/12 | Để kho code riêng tư | Chưa làm được vì app tự cập nhật cần nhánh công khai (đã báo) | — |
| 11 | 04/12 | Ẩn đồng bộ Apps Script vào "Nâng cao", thêm nút Xuất Excel, Google Sheet một chạm (khách không phải dán link/mã) | Làm | 2.1 |
| 12 | 04/12 | Bảng ghi nhanh hiện trên màn hình khoá không cần mở khoá; "Khác" để thêm danh mục mới | Làm | 2.2 |
| 13 | 04/12 | Máy Xiaomi: bảng tự hiện mỗi lần bật màn hình (theo mẫu vẽ: tiêu đề, bảng, ngày giờ) | LockService | 2.3–2.3.1 |
| 14 | 04/12 | Google Sheet của mỗi người giống mẫu QUAN_LY_CHI_TIEU; sổ cá nhân mỗi tài khoản 1 file; sổ nhóm 1 file chung, người tạo sổ giữ quyền chính, thành viên lọc xem theo người | Làm | 2.4 |
| 15 | 04/12 | Bỏ nút "Mở khoá máy": vuốt nhanh lên chỗ nào cũng mở (hay đi đường, không bấm chính xác được); đồng hồ chạy thật | Làm | 2.4.1 |
| 16 | 04/12 | Lịch sử: bỏ nút X, ấn giữ mới hiện thùng rác | Làm | 2.4.2 |
| 17 | 04/12 | Màn hình khoá: bỏ tiêu đề, khung thu chi nửa trên, giờ ở giữa, thông báo của máy ở nửa dưới (lướt xem được); biểu tượng app để mở khoá rồi vào app | Làm | 2.5 |
| 18 | 04/12 | Giao diện chia trang bằng thanh công cụ lớn có nhánh con, không cuộn dài; lịch sử có cây bút để sửa | Làm | 2.6–2.7 |
| 19 | 04/12 | File xuất (Sheet, Excel) vào thư mục Drive "A_QUẢN LÝ CHI TIÊU"; DASHBOARD thêm biểu đồ tuần | Làm | 2.6–2.7 |
| 20 | 04/12 | Bảng khoá có ô Phương thức | Làm | 2.7 |
| 21 | 04/12 | Thống kê thêm theo Ngày | Làm | 2.8 |
| 22 | 04/12 | Sửa app xong tự lên điện thoại, không phải cài lại APK | Tự cập nhật giao diện; phần Android báo + cài trong app | 2.8 |
| 23 | 04/12 | Giữ phần đọc thông báo trên bảng khoá (không bỏ); đọc được tin nhắn Messenger/Zalo, Gmail | Làm | 2.8.1–2.8.2 |
| 24 | 04/12 | Chọn "Khác" thì hiện ô gõ danh mục mới (VD "Tiết kiệm"); Thống kê thêm xu hướng theo nhóm và theo danh mục | Làm | 2.9.0 |
| 25 | 04/12 | Vuốt lên trên vùng thông báo cũng mở màn hình mật khẩu | Làm | 2.9.0 |
| 26 | 04/12 | Chạm thông báo thì mở luôn ứng dụng đó | Làm | 2.9.1 |
| 27 | 05/12 | Bảng khoá: chọn Khác thì có chỗ điền cụ thể, không để chữ "Khác" ("Khác là khác cái gì") | Ô danh mục đổi thành ô gõ, bắt buộc gõ | 2.9.2 |
| 28 | 05/12 | Thông báo ghim luôn cố định nhưng không hiện số tiền, chỉ "Sổ chi tiêu · Chạm để ghi nhanh" | Làm | 2.9.3 |
| 29 | 05/12 | Lịch sử: cây bút và thùng rác ẩn, ấn giữ vài giây mới hiện; thùng rác để xoá, bút để sửa nhỏ | Làm | 2.9.3 |
| 30 | 05/12 | Bảng thống kê riêng cho Tiết kiệm (ngày/tuần/tháng/năm/quý) | **Chủ app huỷ** ("À thôi ko cần"), đã hoàn tác | — |
| 31 | 05/12 | Tiết kiệm hiển thị màu xanh | Làm (xanh lá) | web |
| 32 | 05/12 | Sổ ghi xem được toàn bộ lịch sử + chọn khoảng thời gian để lọc, sửa được khoản cũ; Thống kê tương tự | Làm, **mặc định vẫn xem theo tháng** | web |
| 33 | 05/12 | Giữ nguyên toàn bộ logic đang ổn định, chỉ cập nhật thêm | Quy tắc (mục A) | — |
| 34 | 05/12 | Đổi tháng nhanh, không phải bấm từng tháng; chạm "T12/2026" ra bảng 12 tháng, ‹ › đổi năm, "Về tháng này", chọn năm | Làm | web |
| 35 | 05/12 | Xu hướng thêm "Tự chọn từ ngày… đến ngày…" | Làm | web |
| 36 | 05/12 | Biểu đồ xu hướng thêm lọc theo người | Làm | web |
| 37 | 06/12 | **Luôn cập nhật đủ chức năng và mọi yêu cầu vào file MD, sau này chỉ cần đọc file đó** | Mục A, B, C của file này | — |
| 38 | 06/12 | Phần ghim cố định của cửa sổ ghi nhanh bị mất → giữ luôn ghim | Tự ghim lại ở mọi trường hợp, mặc định bật, Cài đặt hiện trạng thái quyền | 2.9.4 |
| 39 | 06/12 | Nhấn vào số tiền thì copy được số tiền (nhớ ghi vào MD) | Chạm số tiền → sao chép chữ số | web |
| 40 | 06/12 | "Xoá giao dịch mà không cập nhật lại số, vẫn cộng thêm?" | Đã kiểm tra: xoá thì Tổng chi giảm, Sổ ghi/Thống kê/Xu hướng cập nhật; **Còn lại tăng** là đúng (bớt 1 khoản chi). Thêm bài test xoá trên Firebase giả lập (số về đúng, khoản không quay lại). Câu báo dài khi xoá đã bỏ theo yêu cầu #44 | web |
| 41 | 06/12 | Cho điền số thập phân | Số lẻ tối đa 2 chữ số trong app và bảng màn hình khoá | web + 2.9.5 |
| 42 | 06/12 | Ấn giữ rồi đổi ý: thêm nút **Huỷ** cạnh thùng rác, khỏi chờ 6 giây | Làm | web |
| 43 | 06/12 | Hỏi số thập phân và nút Huỷ đâu rồi; cập nhật đủ chức năng; cái nào tối ưu thì giữ, **chỉ gỡ khi chủ app bảo** | Quy tắc (mục A); 2 chức năng lên máy sau khi test đạt | — |
| 44 | 06/12 | Không cần câu báo "tổng chi giảm, còn lại tăng theo" khi xoá, chỉ cần số cập nhật đúng | Bỏ câu đó, giữ "Đã xoá X ₫" + Hoàn tác như cũ | web |
| 45 | 06/12 | Hỏi nên điều chỉnh thu chi thế nào khi tiết kiệm còn 22.467.764 ₫ và 3.045.228 ₫ để chi tiêu; ghi vào app thế nào cho **khớp số liệu** (2 số này là số dư thật, đã gồm mọi khoản đã ghi, kể cả khoản Tiết kiệm 1 triệu) | Thêm mục **Số dư** (không ghi thành Thu/Chi để khỏi sai thống kê) | web |
| 46 | 06/12 | Tiết kiệm là tiền để dành: **thu nhập không tự cộng vào Tiết kiệm**, chỉ khi chủ app quyết định tiết kiệm mới cộng; 3.045.228 ₫ để chi tiêu nằm ở ngân hàng | Thu/Chi vào Tiền chi tiêu; Chi "Tiết kiệm" chuyển sang Tiết kiệm; Chuyển quỹ; Chỉnh số dư | web |
| 47 | 06/12 | Làm thêm mục **Quỹ (số dư)**, số copy/paste được; copy số ở nơi khác rồi dán vào app. Đặt ở **cả hai chỗ** | Số dư do yêu cầu #45–46 làm (hiện ở Ghi chép + Sổ ghi, chỉnh ở Cài đặt › Số dư; chạm số = sao chép); thêm **dán số** | web + 2.9.6 |
| 48 | 06/12 | Có 1 session khác đang làm Số dư: kiểm tra xem hợp lý chưa, thêm chức năng paste số | Đã rà Số dư (ghi chú ở mục 5); thêm dán số trong app + bảng màn hình khoá | web + 2.9.6 |
| 49 | 06/12 | "Còn lại tháng này" (6.384.590) sai — tiền chi tiêu chỉ còn 3.045.228, cập nhật cho khớp | Đã nhập Số dư + xem tháng hiện tại → "Còn lại tháng này" = Tiền chi tiêu; vẫn giữ Thu − Chi trong tháng ở dòng nhỏ; tháng khác như cũ | web |
| 50 | 06/12 | Đến giờ chỉ còn Tiết kiệm 22.467.764 và chi tiêu 3.045.228 (sau mọi khoản đã ghi) — nên ghi thu chi thế nào cho chính xác? | Hướng dẫn cách ghi (mục 5 › Số dư › "Cách ghi cho khớp"); không cần sửa dữ liệu cũ | — |
| 51 | 06/12 | Chọn được nhiều danh mục cho 1 khoản — VD 1 khoản mua vàng chung: 1 phần vàng cho bản thân, 1 phần làm quà | "Chia cho nhiều danh mục" ở trang Ghi chép, lưu thành từng khoản riêng | web |
| 52 | 06/12 | Xu hướng: chạm vào kỳ nào thì hiện bảng các khoản của kỳ đó (nhiều khi chi tiêu trong ngày trước không nhớ hết) | Bảng "Các khoản" dưới ô Thu/Chi/Chênh lệch + "Mở trong Sổ ghi ›" | web |
| 53 | 06/12 | Chia chưa đủ thì ghi chú chưa đủ và vẫn lưu; thêm bộ lọc "chưa đủ" để sau kiểm tra lại | Phần thiếu lưu thành khoản "⚠ Chưa chia" cùng nhóm; Sổ ghi có lọc "Chưa chia đủ" + nút ⚠; sửa phần đó → chọn danh mục hoặc chia tiếp | web |
| 54 | 07/12 | "Sao mục chọn danh mục (các chip) chọn 2 mục không được?" | Nút **"☑ Chọn nhiều danh mục"** cạnh chữ Danh mục (trước là link "Chia cho nhiều danh mục ›" dưới các chip, dễ bị sót, và bị ẩn khi sửa khoản); bật lên thì **chạm nhiều chip** để chọn/bỏ; **sửa khoản cũ cũng chọn nhiều được** | web |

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
| Test | `tests/` | `test.js` (Code.gs, 55 bài), `rules.test.mjs` (45), `app-e2e.mjs` (175), `ParseTest` + `MoneyTest` (unit), `smoke.sh` (Android ảo) |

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
books/{b}.funds        { since: ISO lúc chốt, spend, save, by,
                         moves: [{ id, from: 'save'|'spend', amount, note, at }] }   — Số dư (không bắt buộc)
```
- `at` = lúc **tạo** khoản (chuỗi ISO UTC, cả app lẫn bảng màn hình khoá). Từ bản thêm Số dư, **sửa khoản giữ nguyên `at`** (trước đây sửa thì `at` thành lúc sửa).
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
- **Ghi khoản**: ghi ngay vào máy (Firestore offline) → tự gửi lên. **Lịch sử ghi nhận (từ 2.9.3)**: mỗi khoản chỉ hiện chấm màu, danh mục, người · ghi chú · phương thức và số tiền — **cây bút và thùng rác ẩn**. **Ấn giữ ~1,2 giây** vào khoản → khoản tô đỏ nhạt, hiện **cây bút + thùng rác cạnh nhau** (rung nhẹ, tự ẩn sau 6 giây hoặc khi chạm chỗ khác). Cây bút = sửa (mở trang Ghi chép với khoản đó, ghi đè cùng id; dùng cho sửa nhỏ). Thùng rác = xoá ngay khoản đó, có "Hoàn tác". **Chạm nhanh vào khoản không làm gì** (trước 2.9.3 chạm = mở sửa và cây bút hiện sẵn). Không có nút X để tránh lỡ tay. **Nút "Huỷ"** (thêm sau 2.9.4, `data-cancel`) nằm cạnh thùng rác: bấm → ẩn ngay bút + thùng rác, không sửa, không xoá (không phải chờ 6 giây tự ẩn).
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
- **Số dư** (thêm sau 2.9.5, giao diện tự cập nhật; yêu cầu #45–46): chủ app có tiền thật ở 2 chỗ — **Tiết kiệm** (tiền để dành, chỉ tăng khi chủ app quyết định bỏ vào) và **Tiền chi tiêu** (tài khoản ngân hàng nhận thu, trả chi). App cũ chỉ có Thu/Chi theo kỳ, không biết tiền có sẵn → không khớp số dư thật; **không** nhập số dư thành khoản Thu/Chi (làm sai thống kê).
  - **Cài đặt › Số dư** (`data-sub="sd"`, nhánh thứ 2 sau Ghi nhanh): 2 ô Tiền chi tiêu, Tiết kiệm (tự chấm nghìn, có số lẻ ",") → **Lưu số dư** = `DB.setFunds` chốt `books/{b}.funds = {since: lúc bấm, spend, save, moves: []}`. Các khoản ghi trước lúc chốt coi như đã nằm trong số đó.
  - **Cách tính** (`fb.js fundBalances`, thuần): chỉ các khoản có `at` > `since` (khoản **tạo** sau lúc chốt, kể cả ghi lùi ngày cũ; sửa không đổi `at`): **Thu → + Tiền chi tiêu**; **Chi → − Tiền chi tiêu**; **Chi danh mục có chữ "tiết kiệm"** (`isSaveCat`, không phân biệt dấu/hoa thường) → − Tiền chi tiêu, **+ Tiết kiệm**. Cộng thêm `moves` (Chuyển quỹ). Sửa/xoá khoản ghi sau lúc chốt → tự tính lại; sửa/xoá khoản ghi **trước** lúc chốt không đổi số dư (đã chốt).
  - Dữ liệu: `DB.watchSince(sổ, since)` (truy vấn `at > since`) theo dõi trực tiếp, chỉ bật khi sổ có `funds`; khoản vừa ghi trên máy (chưa lên máy chủ, mất mạng) cũng tính ngay. Khoản nhập từ Sheet cũ (Nâng cao) có `at` = mã dòng, không phải giờ ISO → không tính vào số dư. Đổi sổ / chốt lại thì đổi truy vấn.
  - **Chuyển quỹ** (`DB.moveFunds`, `arrayUnion` vào `funds.moves`): Tiết kiệm → Tiền chi tiêu (rút ra tiêu) hoặc ngược lại; không tạo khoản thu/chi. Hiện 10 lần chuyển gần nhất.
  - **Chỉnh số dư**: sửa 2 ô (đã điền sẵn số hiện tại) → chốt lại (`since` mới, `moves` rỗng). Dùng khi số trên app lệch số thật (quên ghi, phí ngân hàng…). Không ảnh hưởng Tổng thu/chi, thống kê.
  - **Hiện ở đâu**: đầu trang **Ghi chép** (trên "Còn lại tháng này") và đầu **Sổ ghi**: "Số dư hiện có" — Tiền chi tiêu, Tiết kiệm (xanh lá), "Còn N ngày đến hết tháng · mỗi ngày tiêu tối đa khoảng X ₫" (= Tiền chi tiêu ÷ số ngày còn lại kể cả hôm nay; âm/hết thì nhắc). Chạm số = sao chép. "Chuyển · Chỉnh ›" mở Cài đặt › Số dư. Chưa nhập: Ghi chép có ô "Nhập số dư ›", Sổ ghi không hiện.
  - **"Còn lại tháng này" khớp Số dư** (yêu cầu #49): trước đây = Tổng thu − Tổng chi của tháng (VD 8.412.490 − 2.027.900 = 6.384.590), không phải tiền thật còn lại. Nay `drawBal()`: đã nhập Số dư **và** đang xem tháng hiện tại → số lớn = **Tiền chi tiêu** (VD 3.045.228), dòng nhỏ `#balNet` "Khớp Tiền chi tiêu ở Số dư · Thu − Chi trong tháng: 6.384.590 ₫" (giữ số cũ, không bỏ); chưa nhập Số dư hoặc xem tháng khác → như cũ (Thu − Chi của tháng đó). Gọi lại mỗi khi khoản trong tháng hay số dư đổi. Chạm số = sao chép.
  - **Cách ghi cho khớp** (hướng dẫn chủ app, yêu cầu #50): số dư đã chốt đúng số thật thì **không sửa/xoá khoản cũ** và không thêm khoản Thu/Chi giả để cân số (khoản cũ chỉ để xem thống kê). Từ lúc chốt: tiêu gì ghi **Chi**, nhận tiền ghi **Thu** (vào Tiền chi tiêu); bỏ tiền vào tiết kiệm = **Chi "Tiết kiệm"** (tính vào Tổng chi) hoặc **Chuyển quỹ Tiền chi tiêu → Tiết kiệm** (không tính chi) — chọn 1 cách dùng đều; rút tiết kiệm ra tiêu = **Chuyển quỹ Tiết kiệm → Tiền chi tiêu** (không ghi Thu); chuyển giữa tiền mặt và ngân hàng không cần ghi. Quên ghi một khoản **xảy ra trước lúc chốt** mà ghi bù bây giờ thì app vẫn trừ vào số dư (vì tính theo lúc tạo khoản) → ghi xong bấm **Chỉnh số dư** nhập lại số thật. Định kỳ so Tiền chi tiêu với tiền thật (ngân hàng + tiền mặt), lệch thì Chỉnh số dư.
  - Dùng chung cả sổ (sổ nhóm: cả nhà thấy cùng số dư). Thống kê thu chi giữ nguyên như cũ (khoản Tiết kiệm vẫn tính là Chi trong thống kê).
  - **Rà soát (06/12, yêu cầu #48)** — cách làm hợp lý: không biến số dư thành khoản Thu/Chi (thống kê giữ đúng); chỉ đọc khoản ghi sau lúc chốt (`at > since`, ít lượt đọc); sửa khoản giữ `at` nên không bị tính lại; xoá khoản ghi sau lúc chốt thì số dư tự trả lại. Lưu ý khi dùng: (1) khoản **Thu** danh mục "Tiết kiệm" (rút tiết kiệm ra) chỉ cộng vào Tiền chi tiêu, **không trừ Tiết kiệm** → rút tiết kiệm thì dùng **Chuyển quỹ**; (2) lúc chốt và lúc tạo khoản lấy theo giờ của từng điện thoại — máy chạy sai giờ nhiều thì khoản ghi sát lúc chốt có thể tính lệch, khi đó bấm Chỉnh số dư; (3) Tiền chi tiêu gộp mọi phương thức (tiền mặt, ngân hàng…), không tách theo từng nơi.
- **Chia 1 khoản cho nhiều danh mục** (yêu cầu #51, giao diện tự cập nhật): nút **"☑ Chọn nhiều danh mục"** (`#spOn`) nằm cùng hàng chữ "Danh mục", bên phải (từ #54; trước đó là link "Chia cho nhiều danh mục ›" dưới các chip, ẩn khi sửa khoản). Bật → hiện khung `#spBox`: mỗi phần = ô chọn danh mục (danh mục của sổ theo Chi/Thu + "＋ Danh mục mới…" hiện ô gõ tên) + ô số tiền (chấm nghìn, số lẻ, dán số); "+ Thêm danh mục", ✕ bỏ phần (khi > 2 phần); "Bỏ chia, về 1 danh mục".
  - **Chạm nhiều chip** (yêu cầu #54): lúc bật, các chip **vẫn hiện** (trước #54 bị ẩn) và thành chọn nhiều (`#cats.multi`): chip có trong các phần thì sáng + dấu ✓ (`spChips`). Chạm chip chưa chọn → điền vào phần trống đầu tiên (không có thì thêm phần mới) rồi nhảy vào ô số tiền của phần đó (`spPick`); chạm lại chip đã chọn → bỏ phần đó (còn 1 phần thì chỉ xoá danh mục); chạm **Khác** → thêm phần "＋ Danh mục mới…" và nhảy vào ô gõ tên. Đổi danh mục bằng ô chọn cũng cập nhật chip sáng. Lúc tắt, chip chọn 1 như cũ.
  - **Sửa khoản cũ rồi chọn nhiều** (yêu cầu #54): khi sửa bất kỳ khoản nào cũng có nút này (`S.editRow`). Lưu: phần đầu ghi đè đúng khoản đang sửa (giữ mã + lúc tạo `at`), các phần sau là khoản mới **cùng lúc tạo** (Số dư không đổi), cùng nhóm mới "Chia i/N của <tổng>"; chia chưa đủ thì thêm phần "Chưa chia". Khoản đang sửa vốn là 1 phần của khoản đã chia (kể cả phần "Chưa chia") → các phần mới nối vào nhóm cũ (N tăng, tổng nhóm cộng thêm phần chênh nếu sửa số tiền), các phần khác của nhóm đang có trên máy được sửa lại "Chia i/N". Chỉ còn 1 phần → sửa thường. Báo "Đã chia xong: …".
  - Ô Số tiền ở trên = **tổng**. Phần 1 lấy sẵn danh mục đang chọn và **tự = tổng − các phần khác** (`auto`) cho tới khi tự sửa phần 1. Dòng `#spLeft`: "✓ Đã chia đủ X ₫" / "Còn X ₫ chưa chia · vẫn lưu được" (đỏ) / "Chia dư X ₫"; chưa nhập tổng thì tổng = cộng các phần.
  - Lưu (`saveSplit`): dòng trống (chưa chọn danh mục, chưa nhập tiền) bỏ qua; dòng có tiền mà chưa chọn danh mục tính là chưa chia; có danh mục mà thiếu tiền / thiếu tên mới → nhắc; không phần nào có danh mục → nhắc; cộng các phần **nhiều hơn** tổng → nhắc, không lưu. Mỗi phần thành **1 khoản riêng** (cùng loại, ngày, người, phương thức, nội dung) có `grp` (mã nhóm), `grpI`/`grpN` (phần thứ mấy / mấy phần), `grpTotal` (tổng) — `fb.js cleanTx` giữ 4 trường này. Danh mục mới thêm vào sổ như "Khác". Báo "Đã lưu 10.000.000 ₫ chia 2 danh mục: …". Chỉ còn 1 phần, đủ tiền → lưu như khoản thường (không ghi nhóm).
  - **Chia chưa đủ** (yêu cầu #53): tổng − các phần có danh mục > 0 → vẫn lưu, phần thiếu thành 1 khoản danh mục **`LEFT` = "Chưa chia"** là phần cuối của nhóm (VD 500.000: Ăn uống 300.000 · Quà tặng 100.000 · Chưa chia 100.000 = "Chia 3/3"), nên Tổng chi / Số dư / Thống kê vẫn đúng đủ số tiền. "Chưa chia" không thêm vào danh sách danh mục; `isLeft(r)` = có `grp` và danh mục "Chưa chia". Báo ngắn "Đã lưu 500.000 ₫ · còn 100.000 ₫ chưa chia đủ". `#spLeft` ghi "Còn X ₫ chưa chia · vẫn lưu được".
  - Sổ ghi hiện "⚠ Chưa chia" (chữ vàng cam), dòng nhỏ "… · chưa chọn danh mục". Ô lọc loại có **"Chưa chia đủ"** (`__left`): hiện **cả nhóm** (các phần đã chia + phần "Chưa chia"); nút **"⚠ N khoản chưa chia đủ · Xem"** (`#hLeft`, N = số nhóm) hiện khi khoảng đang xem có nhóm chưa đủ, bấm = bật lọc. Lọc mà khoảng đang xem không có → "Không còn khoản nào chưa chia đủ trong khoảng này (chọn 'Toàn bộ lịch sử' để xem mọi tháng)".
  - **Chia tiếp**: ấn giữ phần "Chưa chia" → bút → mở sửa (báo "Chọn danh mục cho X ₫ chưa chia, hoặc bấm 'Chọn nhiều danh mục'"). (a) Chọn 1 danh mục → Lưu = sửa thường, giữ nhóm. (b) "☑ Chọn nhiều danh mục" → chia số tiền đó như mục "Sửa khoản cũ rồi chọn nhiều" ở trên: khoản Chưa chia thành phần đầu (giữ mã + lúc tạo), phần còn thiếu nữa thành "Chưa chia" mới, các phần nối vào cùng nhóm, N tăng.
  - Sổ ghi và bảng "Các khoản" ghi "Chia 1/2 của 10.000.000 ₫" ở dòng nhỏ (`txSmall`). Mỗi phần sửa/xoá riêng như khoản thường; sửa 1 phần vẫn giữ thông tin nhóm (`S.editGrp`). Thống kê, Số dư, Google Sheet/Excel coi mỗi phần là 1 khoản bình thường. Bảng ghi nhanh màn hình khoá chưa có chia (vẫn 1 danh mục).
- **Xu hướng — bảng "Các khoản" của kỳ đang chọn** (yêu cầu #52, giao diện tự cập nhật): dưới ô Thu/Chi/Chênh lệch (`#trTx`, `trTxShow`). Chạm kỳ nào trên biểu đồ → "Các khoản · Ngày 05/12/2026": số khoản · thu · chi, chia theo ngày (kỳ nhiều ngày), mỗi khoản: danh mục, người · nội dung · phương thức, số tiền (chạm = sao chép); nhiều khoản → 100 khoản đầu + "Xem thêm". Theo đúng bộ lọc: người đang chọn; **Theo nhóm** chỉ khoản của nhóm chi/thu đó; **Theo danh mục** chỉ khoản của danh mục đó. Dữ liệu: kỳ nằm trong tháng đang xem → lấy luôn khoản của tháng (không tốn lượt đọc); kỳ khác → `DB.rangeTx` đọc 1 lần, nhớ trong `TX.cache` tới khi Xu hướng tải lại (có khoản thay đổi). "**Mở trong Sổ ghi ›**" → Sổ ghi chuyển sang "Tự chọn từ ngày–đến ngày" đúng kỳ đó để ấn giữ sửa/xoá.
- **Số tiền có số lẻ** (thêm sau 2.9.4; bảng màn hình khoá cần APK 2.9.5): dạng Việt Nam — "." ngăn nghìn (tự chèn), **"," là dấu thập phân**, tối đa 2 chữ số lẻ. Ô số tiền `inputmode="decimal"`; gõ "." (bàn phím máy tiếng Anh) hoặc "," đều thành dấu thập phân (so với chữ trước đó `amtPrev` để biết ký tự vừa gõ); đã có phần lẻ thì dấu gõ thêm bị bỏ; xoá lùi bình thường ("1.234,57" → "1.234,5" → "1.234," → "1.234" → "123"). `amtParse` / `amtVal` đọc số, `fmt` hiện tối đa 2 chữ số lẻ (12,5 · 1.234,05; số chẵn như cũ 45.000). `fb.js cleanTx` làm tròn 2 chữ số (trước làm tròn số nguyên). Nút +10k, ×1.000 cộng/nhân trên số lẻ. Excel xuất số lẻ dạng `#,##0.##`. **Lưu ý**: file Google Sheet một chạm vẫn định dạng `#,##0` nên ô hiện số làm tròn nhưng giá trị và tổng vẫn đúng số lẻ; đồng bộ Apps Script (mục Nâng cao, `Code.gs`) làm tròn về số nguyên.
- **Xoá khoản**: xoá ngay trên máy (danh sách, Tổng thu/chi, Còn lại, Thống kê, Sổ ghi theo khoảng) rồi xoá trên máy chủ; Xu hướng tải lại sau 0,7 giây. Báo gọn "Đã xoá X ₫" kèm "Hoàn tác" (chủ app không muốn câu giải thích dài, chỉ cần số cập nhật đúng). Xoá khoản chi thì **Còn lại tăng** là đúng.
- **Dán số tiền** (thêm 06/12, yêu cầu #47–48; bảng màn hình khoá cần APK 2.9.6): `pasteNum(text)` trong `index.html` (cùng cách hiểu với `QuickAdd.pasteAmt` bên Android, test `MoneyTest`):
  - Tách từng cụm số `\d[\d.,]*\d` kèm đơn vị phía sau (đ, ₫, vnđ, vnd, d, k, nghìn/ngàn, tr/triệu). Một cụm: có cả "." và "," → dấu đứng sau cùng là dấu thập phân (1,234.50 · 1.234,5); chỉ 1 dấu và sau nó đúng 3 chữ số → ngăn nghìn (45,000 · 45.000), còn lại là số lẻ (12.5 · 0,5); nhiều dấu cùng loại → ngăn nghìn (22,467,764). k/nghìn ×1.000; tr/triệu ×1.000.000, "1tr2" = 1.200.000, "1tr25" = 1.250.000. Làm tròn 2 chữ số lẻ, bỏ dấu âm.
  - Nhiều số (tin nhắn ngân hàng "TK 0123456789 GD: -150,000VND 06/12/26 16:30 SD: 3,045,228VND") → lấy số **có đơn vị tiền** đầu tiên (150.000); không có thì số có dấu ngăn nghìn đầu tiên; không có nữa thì số đầu tiên. Không có số → báo "Chỗ vừa sao chép không có số tiền", giữ nguyên ô.
  - **Ấn giữ → Dán** vào ô `#amt`, `#fdSpend`, `#fdSave`, `#mvAmt`, ô ngân sách `[data-b]` (ngân sách làm tròn số nguyên): bắt sự kiện `paste` ở pha bắt trên `document`, thay cả ô bằng số đã hiểu rồi phát lại `input` (các ô tự định dạng như cũ). Dán chữ không có số thì để trình duyệt dán bình thường.
  - Nút **Dán** (cuối hàng +10k…×1.000·Xoá ở Ghi chép): đọc chỗ vừa sao chép qua `Android.readClipboard()` (có sẵn trong APK), không có thì `navigator.clipboard.readText()` → báo "Đã dán số tiền X ₫".
  - Bảng màn hình khoá (2.9.6): ô số tiền nhận dán (ấn giữ → Paste; `TextWatcher` thấy chèn > 1 ký tự → `QuickAdd.pasteAmt` → thay cả ô) và nút **Dán** cuối hàng nút nhanh (đọc `ClipboardManager`). `setAmt` đánh dấu `formatting` để việc tự đặt số không bị coi là dán.
- **Chạm vào số tiền để sao chép** (thêm sau 2.9.4, giao diện tự cập nhật): mọi số tiền có `data-amt` = số tiền (có thể có số lẻ) (khoản trong Sổ ghi `.tx .a`; `#bal`, `#sIn`, `#sOut` ở Ghi chép; cột số tiền `.v` ở Thống kê › Theo danh mục / Theo người; ô Thu/Chi/Chênh lệch của Xu hướng — chỉ khi ô đang hiện tiền ₫, không phải %). Một bộ nghe `click` ở pha bắt (capture) trên `document` → sao chép **chỉ chữ số** (`45000`, số âm lấy giá trị tuyệt đối; số lẻ thì `12,5`) → khung số lóe viền xanh + báo "Đã sao chép số tiền: 45000". Cách sao chép: `Android.copyText` nếu APK có (chưa có ở 2.9.4) → không thì `textarea` ẩn + `document.execCommand('copy')` (chạy được trong WebView) → không được thì `navigator.clipboard.writeText`; không được hết thì báo "Chưa sao chép được số tiền". Trong Sổ ghi: **chạm nhanh** vào số tiền = sao chép (không hiện nút, không mở sửa); **ấn giữ** (kể cả lên số tiền) vẫn là hiện cây bút + thùng rác, không sao chép (`lp.fired`). Số tiền có `user-select:none` để ấn giữ không bôi đen chữ.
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
  - Điều kiện chạy: công tắc **"Bảng ghi nhanh trên màn hình khoá"** (`lockOn`, mặc định bật) **và** quyền **"Hiển thị trên ứng dụng khác"** (`SYSTEM_ALERT_WINDOW`, để được mở màn hình từ nền). `LockService.sync()` chạy khi mở app, khi đổi công tắc, khi khởi động máy và (từ 2.9.4) khi vừa cài bản cập nhật app.
  - **Xiaomi/Redmi/POCO** (MIUI/HyperOS): còn phải bật trong Quyền khác: **"Hiển thị trên màn hình khoá"** (AppOps 10020) + **"Mở cửa sổ mới khi đang chạy nền"** (10021), cộng thêm Tự khởi động và Pin "Không hạn chế". `Perms.java` đọc trạng thái 10020/10021 và mở thẳng trang quyền của Xiaomi (`com.miui.securitycenter`). Cài đặt hiện danh sách ✓ / ! / • kèm nút "Mở".
  - **Bố cục từ 2.5** (theo yêu cầu): không còn chữ "GHI NHANH CHI TIÊU"; **khung thu chi ở nửa trên** (hàng Danh mục + **Phương thức** (Tiền mặt, Ngân hàng…; mặc định phương thức đã chọn trong app; danh sách từ sổ, gửi xuống qua `setConfig.methods`); bên phải nút Chi/Thu có **biểu tượng app**: chạm → nhập mật khẩu/vân tay → mở thẳng app; nhãn chuyển thành chữ gợi ý trong ô cho gọn: Chi/Thu, Danh mục, Số tiền, nút +10k…, Ghi chú, Huỷ/Lưu); **giờ + thứ/ngày ở giữa** (chạy thật); **nửa dưới là thông báo của máy**: `NotiListener` (NotificationListenerService, quyền "Truy cập thông báo") → danh sách thẻ (biểu tượng + tên app · giờ, tiêu đề, nội dung 3 dòng; đọc được mọi kiểu: thường, chữ dài, **hội thoại** (Messenger/Zalo: tên cuộc trò chuyện + tin cuối, nhóm thì "Người gửi: tin"), **hộp thư** (3 dòng cuối), chữ phụ/chữ chạy; người dùng phải bật cả 3 loại trong "Notification read, reply & control": SMS/tin nhắn/giao tiếp, Notifications, Silent), lướt dọc để xem, vuốt ngang để bỏ (nếu xoá được), **chạm → mở khoá rồi mở luôn app của thông báo** (từ 2.9.1: gửi `contentIntent` của thông báo kèm `ActivityOptions.setPendingIntentBackgroundActivityStartMode` — Android 14+ bắt app gửi phải cho phép rõ ràng, không thì app kia bị chặn mở; thông báo không có/hết hạn lệnh mở → mở app đó từ biểu tượng (`getLaunchIntentForPackage`); thông báo loại tự xoá khi chạm thì xoá; việc "mở sau khi mở khoá" chạy đúng 1 lần dù tín hiệu đến từ hộp mở khoá hay `USER_PRESENT`, tắt màn hình thì huỷ). Chưa bật quyền → nửa dưới ghi rõ cần bật ở đâu (App info › ⋮ › Allow restricted settings nếu bị chặn); đã bật mà máy ngắt kết nối → `requestRebind` mỗi lần bảng hiện. Tôn trọng cài đặt máy: tắt thông báo trên màn hình khoá → ghi "Máy đang tắt hiển thị thông báo trên màn hình khoá"; ẩn nội dung nhạy cảm → bản công khai hoặc "Nội dung bị ẩn"; bỏ thông báo VISIBILITY_SECRET và của chính app. Vuốt lên trên danh sách thông báo cũng mở khoá (xem mục ngay dưới, từ 2.9). Máy cài ngoài (APK) trên Android 13+/HyperOS: nếu công tắc "Truy cập thông báo" bị mờ → Thông tin ứng dụng → ⋮ → Cho phép cài đặt hạn chế.
  - Giao diện chế độ khoá (2.4.1): tiêu đề "GHI NHANH CHI TIÊU" + tên sổ, khung thu chi, **giờ chạy theo thời gian thực** (TextClock) + thứ/ngày tiếng Việt cập nhật theo giờ; **không còn nút "Mở khoá máy"** — **vuốt nhanh lên ở bất kỳ đâu** (≥ 120 dp, ≥ 0,4 dp/ms; kéo chậm vẫn là cuộn) → `requestDismissKeyguard` hiện ô mật khẩu/vân tay của máy. Bản cũ (2.3.1): hình nền máy + lớp tối; trên cùng tiêu đề **"GHI NHANH CHI TIÊU"** (kèm tên sổ); thẻ trắng gọn (Chi/Thu, Danh mục, Số tiền, Ghi chú, Huỷ/Lưu); **giờ + "Thứ Sáu, 04/12/2026" nằm giữa** (ngày luôn tiếng Việt); phần dưới là **ô trống** (thấy hình nền); dưới cùng nút nhỏ "Mở khoá máy ›" (gọi `requestDismissKeyguard`). Không tự bật bàn phím. Lưu xong thì xoá ô và báo "✓ đã ghi…", giữ bảng để ghi tiếp. Huỷ thì ẩn bảng, hiện màn hình khoá thường.
  - **Vuốt lên trên vùng thông báo cũng mở khoá (từ 2.9)**: thông báo ít, vừa khung (hoặc danh sách đã cuộn tới cuối) → vuốt lên trên thông báo mở ô mật khẩu như mọi chỗ khác (≥ 120 dp, ≥ 0,4 dp/ms). Thông báo nhiều, danh sách còn cuộn xuống được → **kéo ngắn/chậm = cuộn xem thông báo**, **vuốt dài và nhanh (≥ 250 dp, ≥ 0,8 dp/ms) = mở khoá** (bắt ở `dispatchTouchEvent`, huỷ phần cuộn rồi `requestDismissKeyguard`).
  - Mở khoá (vân tay/khuôn mặt/mã) → `USER_PRESENT` → bảng tự đóng. Bật màn hình mà máy không khoá → bảng tự đóng.
  - Test máy ảo: cấp quyền bằng `appops`, mở app với `--ez lockOn true`, kiểm tra dịch vụ chạy foreground → Home → tắt rồi bật màn hình → bảng hiện, `KeyguardShowing=true`; `wm dismiss-keyguard` → bảng ẩn.
- **Thông báo ghim** kênh `quick_add_lock`, mức DEFAULT nhưng tắt âm thanh/rung/đèn, hiện công khai trên màn hình khoá. Kênh cũ `quick_add` (mức LOW) bị xoá khi chạy, vì Android 12+ ẩn thông báo "im lặng" trên màn hình khoá.
  - **Từ 2.9.3 chỉ ghi "Sổ chi tiêu" · "Chạm để ghi nhanh"**: không hiện số tiền/khoản vừa ghi, không còn nút ghi một chạm có số tiền cố định ("Ăn sáng 30k"…) và nút "Ghi khoản khác"; mục sửa 2 nút đó trong Cài đặt › Ghi nhanh cũng bỏ. Chạm vào thông báo → **bảng ghi nhanh** (`QuickAddActivity`).
  - **Luôn ghim**: `setOngoing` + là thông báo của dịch vụ `LockService`; Android 14+ vẫn cho vuốt bỏ → `deleteIntent` (`QuickReceiver.ACT_REPOST`) ghim lại ngay, rồi kiểm tra lại sau 1,5 giây và 5 giây (HyperOS có khi bỏ qua lần ghim ngay lúc đang chạy hiệu ứng vuốt).
  - **Luôn còn (từ 2.9.4)** — sửa lỗi "phần ghim cố định bị mất": 2.9.3 bỏ việc đăng lại thông báo sau mỗi lần lưu, nên khi máy tự gỡ thông báo (HyperOS gỡ sau khi chạm; cập nhật app hay dịch vụ bị máy tắt cũng gỡ) thì không còn gì ghim lại. Nay có `QuickNotify.ensure()`: cần ghim (`wanted()` = công tắc "Thông báo ghi nhanh" bật **hoặc** bảng màn hình khoá đang bật/đủ quyền) mà thông báo ID 7 không còn trong `getActiveNotifications()` → đăng lại (log `ghim lai thong bao`), bảng khoá bật mà dịch vụ chưa chạy → bật lại dịch vụ. Gọi ở: bảng ghi nhanh mở/ẩn/đóng (`onResume`, `onPause`, `onDestroy`), sau mỗi lần lưu, mỗi lần tắt/bật màn hình và mở khoá (`SCREEN_OFF`/`SCREEN_ON`/`USER_PRESENT` trong `LockService`), dịch vụ khởi động, mở app, **khởi động lại máy** và **cài bản cập nhật app** (`BootReceiver` nghe thêm `MY_PACKAGE_REPLACED` → bật lại bảng khoá + ghim lại, không cần mở app).
  - Công tắc **"Thông báo ghi nhanh"** (`notify`) **mặc định bật** từ 2.9.4 (trước là tắt; ai đã tự tắt thì giữ tắt). Tắt công tắc mà bảng màn hình khoá vẫn bật thì thông báo vẫn còn (Android bắt dịch vụ nền phải có thông báo) — app báo rõ khi tắt.
  - Quyền: Android 13+ cần quyền **Thông báo**; mở app mà chưa có thì hỏi **1 lần** (`askedNoti`). Cài đặt › Ghi nhanh có khung trạng thái (`drawPin`, số liệu từ `Perms.status`: `pinOn`, `pinPost` = quyền Thông báo, `pinChan` = kênh "Ghi nhanh trên màn hình khoá" không bị tắt, `pinShown` = đang hiện): ✓/! **Cho phép thông báo**, ✓/! **Kênh … đang bật**, nút **Bật** mở trang Thông báo của app (`openPerm('notif')`), dòng "Thông báo ghim đang hiện…" hoặc "Bật 2 mục trên…", máy Xiaomi nhắc bật thêm "Màn hình khoá" trong cài đặt thông báo của app. APK cũ (chưa có số liệu) thì không hiện khung này.
- **Bảng ghi nhanh `QuickAddActivity`**: `showWhenLocked` + `turnScreenOn`, hiện đè lên màn hình khoá, máy vẫn khoá. Task riêng (`taskAffinity vn.sochitieu.quickadd`), không hiện trong Gần đây.
  - Chọn **− Khoản chi / + Khoản thu** (bạn tự chọn). Danh sách danh mục đổi theo loại.
  - Ô **Danh mục**: danh mục của sổ đang dùng (`catsOut`/`catsIn` app lưu khi mở sổ; chưa có thì mặc định), **"Khác" luôn ở cuối**. Chọn **"Khác"** → **chính ô danh mục đổi thành ô gõ "Gõ danh mục mới"** (từ 2.9.2: không còn để chữ "Khác"; bàn phím tự bật; nút **▾** bên cạnh để quay lại danh sách và mở luôn danh sách chọn). Gõ tên mới → `QuickAdd.normCat` chuẩn hoá → khoản ghi vào danh mục đó, danh mục được thêm vào sổ (`arrayUnion` lên `books/{bookId}`) và vào máy, lưu xong ô danh mục trở lại danh sách và **chọn sẵn danh mục vừa gõ**; trùng tên có sẵn → dùng cái có sẵn; **để trống → không lưu**, báo "Gõ tên danh mục cụ thể (VD: Tiết kiệm) rồi bấm Lưu.".
  - Ô **Số tiền**: bàn phím số, tự chấm hàng nghìn, nút +10k…+500k, ×1.000, Xoá, **Dán** (từ 2.9.6; ấn giữ ô → Paste cũng được). Ghi chú không bắt buộc. **Từ 2.9.5 có số lẻ**: bàn phím số có dấu thập phân (`TYPE_NUMBER_FLAG_DECIMAL`, nhận "." và ","), gõ "." hay "," đều thành ","; tối đa 2 chữ số lẻ (`QuickAdd.parseAmt`, `amtText`, `money`; unit test `MoneyTest`). Ghi lên sổ: số chẵn vẫn lưu kiểu số nguyên như trước, số lẻ lưu số thực.
  - Chỉ cho THÊM khoản, **không hiện số liệu sổ**.
- `QuickAdd.write` (dùng chung cho bảng và 2 nút): ghi `books/{bookId}/tx/{id}` gồm type, amount, cat, note, who, method, date, month, by, at, updatedAt. Chờ tối đa 6 giây; quá thì báo "Có mạng sẽ tự gửi lên" (Firestore tự gửi sau). Bật đồng bộ Apps Script thì gửi thêm dòng. Chưa đăng nhập/chưa mở sổ thì báo "Mở app và đăng nhập Google trước đã".
- Cài đặt → Ghi nhanh: nút **"Thử bảng ghi nhanh"** và **"Cài đặt hiện trên màn hình khoá"** (mở cài đặt kênh thông báo; máy OPPO/Realme/Xiaomi có thể phải bật "Màn hình khoá" cho app).
- `Parse.java` (hiểu `45k`, `1tr2`, `+15tr lương`…) vẫn giữ cho bộ test, nhưng thông báo không còn ô gõ chữ (RemoteInput), vì nhiều hãng bắt mở khoá khi gõ ở đó.
- Test máy ảo (`smoke.sh`): khoá máy → mở bảng → kiểm tra bảng hiện, `KeyguardShowing=true`, `Occluded=true`, số tự chấm `45.000`, chọn Thu thì đổi sang danh mục thu, chọn "Khác" thì ô danh mục đổi thành ô gõ (danh sách ẩn, có nút ▾), bấm Lưu khi chưa gõ tên thì nhắc gõ và không lưu, gõ được tên, bấm Lưu khi chưa đăng nhập thì báo đúng và không crash. Thông báo ghim chỉ có "Sổ chi tiêu" + "Chạm để ghi nhanh" (không số tiền, không nút), có `deleteIntent`. Từ 2.9.5: xoá ô số tiền bằng phím xoá rồi gõ "1234.5" → ô hiện "1.234,5" (đã đạt trên máy ảo). Từ 2.9.4: sau khi mở/đóng bảng nhiều lần thông báo vẫn còn; kéo thanh thông báo xuống, **vuốt ngang bỏ** thông báo ghim → tự ghim lại; **cài đè bản cập nhật** (`adb install -r`) → không mở app mà thông báo tự ghim lại, dịch vụ bảng khoá chạy lại, khoá máy thì bảng vẫn tự hiện (kiểm tra bằng `cmd notification list`, thông báo số 7 của app). Lần vuốt có lúc máy ảo không nhận (log `MAY_KHONG_CHO_VUOT_BO_THONG_BAO_GHIM`, khi đó bài chỉ xác nhận thông báo vẫn còn); khi nhận (log `DA_VUOT_BO_THONG_BAO_GHIM`, đạt ở bản 2.9.5) thì thông báo phải tự ghim lại. Trường hợp máy tự gỡ rồi app ghim lại còn được kiểm tra qua bài cài bản cập nhật (log `ghim lai thong bao`). Vuốt lên ngay trên dòng thông báo → mở khoá; 18 thông báo: kéo ngắn → danh sách cuộn, bảng vẫn còn; vuốt dài nhanh → mở khoá. Chạm thông báo có lệnh mở (app phụ `testnoti` chỉ dùng khi test, đăng thông báo "BamDeMoAppThu") → mở khoá rồi màn hình của app đó hiện lên. Máy ảo Android 14 từ 2.9.1.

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
- Lần build bị lỗi test: nhánh `apk` chỉ thay ảnh chụp/kết quả test, **giữ nguyên manifest + APK của bản đạt gần nhất** (từ 06/12/2026; trước đó bản lỗi làm mất manifest tới lần build đạt sau, app không tìm thấy bản cập nhật trong lúc đó).
- Nếu sau này bán trên Google Play: phải tắt phần tự tải APK (Play tự cập nhật; chính sách Play cấm app tự cài APK).
- Kiểm tra trên máy ảo: CI đóng thêm `SoChiTieu-old.apk` (đánh dấu giao diện bản 1) → cài, mở → phải thấy log `downloaded web=<bản mới nhất>` và `active=true current=<bản đó>` (chỉ chạy khi nhánh `apk` đã có manifest).

## 9. Giới hạn / việc sau
- Chưa tự kiểm tra được: đăng nhập Google và quyền Drive trên **điện thoại thật** (máy ảo không có tài khoản Google); bảng ghi nhanh trên màn hình khoá của từng hãng máy (đã chạy đúng trên máy ảo Android 14).
- Đăng nhập bằng số điện thoại: cần gói Blaze (gắn thẻ, SMS tính phí) — chưa bật.
- Bán trên Google Play: phí 25 USD một lần; tài khoản cá nhân mới phải thử kín ≥12 người trong 14 ngày; xác minh nhà phát triển cho app cài ngoài sẽ mở rộng toàn cầu từ 2027.

## 10. Nhật ký thay đổi
- **Sau 2.9.6** (07/12/2026, tự cập nhật giao diện): nút "☑ Chọn nhiều danh mục" cạnh chữ Danh mục, bật lên thì chạm nhiều chip để chọn/bỏ; sửa khoản cũ cũng chọn nhiều danh mục được.
- **Sau 2.9.6** (06/12/2026 khuya, tự cập nhật giao diện): chia chưa đủ vẫn lưu (phần thiếu = "⚠ Chưa chia"), Sổ ghi lọc "Chưa chia đủ" + nút ⚠, sửa phần Chưa chia → chọn danh mục hoặc chia tiếp.
- **Sau 2.9.6** (06/12/2026 tối, tự cập nhật giao diện): chia 1 khoản cho nhiều danh mục; Xu hướng chạm kỳ → bảng các khoản của kỳ đó + mở trong Sổ ghi.
- **Sau 2.9.6** (06/12/2026, tự cập nhật giao diện): "Còn lại tháng này" = Tiền chi tiêu khi đã nhập Số dư (tháng hiện tại), dòng nhỏ vẫn ghi Thu − Chi trong tháng.
- **2.9.6** (06/12/2026): dán số tiền sao chép từ nơi khác — trong app (ấn giữ → Dán vào ô số tiền, Số dư, Chuyển quỹ, Ngân sách; nút "Dán" cạnh Xoá) và trên bảng màn hình khoá (ấn giữ → Paste, nút "Dán"); hiểu 45,000 · 1.234,5 · 45k · 1tr2 · tin nhắn ngân hàng.
- **Sau 2.9.5** (06/12/2026, tự cập nhật giao diện): thêm **Số dư** (Tiền chi tiêu + Tiết kiệm): nhập 1 lần, tự cộng trừ theo khoản ghi sau đó, Chi "Tiết kiệm" chuyển sang Tiết kiệm, Chuyển quỹ, Chỉnh số dư, mức tiêu mỗi ngày đến hết tháng; sửa khoản giữ nguyên lúc tạo (`at`).
- **2.9.5** (06/12/2026): bảng màn hình khoá gõ được số tiền có số lẻ. Giao diện (tự cập nhật): số tiền có số lẻ trong app; nút **Huỷ** cạnh thùng rác khi ấn giữ; thêm bài test xoá cập nhật đúng số.
- **Sau 2.9.4** (06/12/2026, tự cập nhật giao diện): chạm vào số tiền để sao chép (chỉ chữ số; số lẻ thì kèm ",").
- **2.9.4** (06/12/2026): thông báo ghim "Sổ chi tiêu · Chạm để ghi nhanh" **luôn còn**: tự ghim lại khi bị vuốt bỏ, khi máy tự gỡ sau khi chạm, sau khi lưu, khi tắt/bật màn hình, khi cài bản cập nhật app hoặc khởi động lại máy (không cần mở app); công tắc "Thông báo ghi nhanh" mặc định bật; hỏi quyền Thông báo 1 lần; Cài đặt › Ghi nhanh hiện trạng thái quyền + nút Bật. File MD thêm quy tắc làm việc, danh sách chức năng và nhật ký mọi yêu cầu.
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
