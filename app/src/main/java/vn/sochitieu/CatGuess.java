package vn.sochitieu;

import java.util.List;

/**
 * Đoán danh mục cho khoản app tự ghi từ tin nhắn ngân hàng theo nội dung chuyển khoản (#72).
 * Chỉ trả về danh mục ĐANG CÓ trong sổ (so tên không dấu); không chắc → null (để "Chưa phân loại").
 * Thuần Java để test được: CatGuessTest.
 */
final class CatGuess {
    private CatGuess() {}

    /** {tên danh mục có thể có trong sổ (không dấu, "|" ngăn cách), từ khoá trong nội dung (không dấu)}. Thứ tự quan trọng: "grab food" xét trước "grab". */
    static final String[][] OUT = {
            {"an uong|an ngoai|do an|an vat|cafe|ca phe",
                    "grabfood|grab food|shopeefood|shopee food|baemin|gofood|go food|befood|be food|highlands|phuc long|starbucks|katinat|cong caphe|the coffee house|cafe|coffee|ca phe|cf|tra sua|mixue|gong cha|kfc|lotteria|jollibee|mcdonald|pizza|nha hang|quan an|com tam|pho bo|bun bo|banh mi|an trua|an sang|an toi|an com"},
            {"di lai|xang xe|xe co|di chuyen|xe",
                    "grab|xanh sm|xanhsm|gojek|be group|taxi|xang|do xang|petrolimex|pvoil|gui xe|ve xe|vetc|epass|vdtc|phi duong bo|vietjet|vietnam airlines|bamboo airways|vexere"},
            {"dien nuoc|hoa don|tien dien nuoc|internet|dien thoai|vien thong",
                    "evn|evnhcmc|evnhanoi|tien dien|dien luc|tien nuoc|cap nuoc|nuoc sach|viettel|vnpt|mobifone|vinaphone|fpt telecom|internet|cuoc dien thoai|nap tien dien thoai|nap dt|topup|truyen hinh"},
            {"nha o|tien nha|thue nha", "tien nha|tien phong|thue nha|tien thue"},
            {"mua sam|sieu thi|cho|tap hoa|do dung",
                    "shopee|lazada|tiki|tiktok shop|sendo|winmart|vinmart|coopmart|co op mart|bach hoa xanh|aeon|lotte mart|go mart|mm mega|big c|circle k|circlek|family mart|familymart|gs25|ministop|7 eleven|uniqlo|dien may xanh|the gioi di dong|fpt shop|cellphones"},
            {"giao duc|hoc tap|hoc phi|con cai|hoc", "hoc phi|tien hoc|fahasa|nha sach|khoa hoc"},
            {"suc khoe|y te|thuoc|kham benh", "benh vien|nha thuoc|pharmacity|long chau|an khang|phong kham|nha khoa|kham benh"},
            {"giai tri|du lich|xem phim", "cgv|lotte cinema|galaxy cinema|bhd star|netflix|spotify|youtube premium|google play|apple com bill|steam|agoda|traveloka|vinpearl"},
    };
    static final String[][] IN = {
            {"luong", "tien luong|luong thang|tra luong|chi luong|salary|payroll"},   // không dùng chữ "luong" trơn: trùng họ Lương
            {"thuong", "thuong tet|tien thuong|bonus"},
            {"lai|lai tiet kiem|lai ngan hang", "tra lai|tien lai|lai tien gui|lai tiet kiem|interest"},
    };

    private static String words(String s) { return " " + BankSms.plain(s).replaceAll("[^a-z0-9]+", " ").trim() + " "; }

    /** note = nội dung chuyển khoản; cats = danh mục của sổ (Thu hoặc Chi). */
    static String guess(String note, boolean thu, List<String> cats) {
        if (note == null || cats == null || cats.isEmpty()) return null;
        String n = words(note);
        if (n.trim().isEmpty()) return null;
        for (String[] g : thu ? IN : OUT) {
            boolean hit = false;
            for (String k : g[1].split("\\|")) if (n.contains(" " + k + " ")) { hit = true; break; }
            if (!hit) continue;
            for (String alt : g[0].split("\\|"))
                for (String c : cats) {
                    if (c == null || BankSms.plain(c).equals("khac")) continue;
                    String pc = words(c).trim();
                    if (pc.equals(alt) || pc.startsWith(alt + " ")) return c;
                }
            return null;   // nhận ra nhóm nhưng sổ không có danh mục hợp → để người dùng chọn
        }
        return null;
    }
}
