# Sổ chi tiêu gia đình (Android)

App ghi chi tiêu cho cả nhà, dữ liệu lưu chung trong một Google Sheet.

- Ghi nhanh **trên màn hình khoá**: thông báo ghim sẵn với 2 nút ghi nhanh (VD "Ăn sáng 30k") và ô "Nhập khoản khác" (gõ `45k ăn trưa`, `1tr2 tiền điện`, `+15tr lương`).
- Mất mạng vẫn ghi được, có mạng sẽ tự gửi.
- Tổng thu / chi / còn lại theo tháng, ngân sách theo danh mục, chi theo người.

## Cài máy chủ Google Sheet (làm 1 lần)
Dùng file QUẢN LÝ CHI TIÊU (tab CHI_TIEU, DANH_MUC, DASHBOARD). File phải là Google Trang tính: mở .xlsx → Tệp → Lưu dưới dạng Google Trang tính.
1. Trong file đó → Tiện ích mở rộng → Apps Script → dán `apps-script/Code.gs` → Lưu.
2. Chọn hàm `setup` → Chạy → cấp quyền. Mã gia đình nằm ở ô B2 tab `CAI_DAT`.
3. Triển khai → Tùy chọn triển khai mới → Ứng dụng web; Thực thi: **Tôi**; Truy cập: **Bất kỳ ai** → sao chép URL `/exec`.

## Cài app
Tải `SoChiTieu.apk` ở mục **Releases** (hoặc nhánh `apk`), mở file trên điện thoại, cho phép "cài ứng dụng không rõ nguồn gốc". Mở app → dán URL + mã gia đình → chọn tên.

Build tự động bằng GitHub Actions mỗi lần đẩy code lên nhánh `main`.
