package vn.sochitieu;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Hiểu câu nhập nhanh kiểu "45k ăn trưa", "1tr2 tiền điện", "+15tr lương". */
final class Parse {
    private Parse() {}

    private static final Pattern NUM = Pattern.compile(
            "(\\d+(?:[.,]\\d+)*)\\s*(?:(triệu|tr|nghìn|ngàn|k|m|n|đ|d)(?![\\p{L}]))?(\\d{1,3})?",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** Mỗi nhóm: các tên nhóm có thể có trong DANH_MUC | từ khoá. */
    private static final String[][][] OUT = {
            {{"Điện nước", "Nhà, điện nước", "Hóa đơn"}, {"tiền điện", "tiền nước", "điện nước", "internet", "wifi", "mạng", "gas", "bình ga", "rác"}},
            {{"Nhà ở", "Nhà, điện nước"}, {"thuê nhà", "tiền nhà", "chung cư", "sửa nhà", "nội thất"}},
            {{"Hóa đơn"}, {"hoá đơn", "hóa đơn", "điện thoại", "4g", "nạp thẻ", "netflix", "youtube"}},
            {{"Đi lại", "Đi lại, xăng"}, {"xăng", "grab", "taxi", "be ", "xe", "vé", "gửi xe", "sửa xe", "rửa xe"}},
            {{"Gia đình", "Con cái, học"}, {"học", "sách", "vở", "trường", "bỉm", "tã", "sữa bột", "đồ chơi", "con", "biếu", "bố mẹ", "ông bà"}},
            {{"Sức khỏe", "Sức khoẻ"}, {"thuốc", "khám", "bệnh viện", "viện", "bác sĩ", "nha", "vitamin"}},
            {{"Ăn uống", "Đi chợ"}, {"chợ", "siêu thị", "rau", "thịt", "cá", "gạo", "trứng", "bách hoá", "bách hóa", "winmart", "coop"}},
            {{"Hiếu hỉ", "Gia đình", "Khác"}, {"đám", "cưới", "mừng", "sinh nhật", "phúng", "lì xì"}},
            {{"Du lịch"}, {"du lịch", "khách sạn", "vé máy bay", "homestay"}},
            {{"Giải trí"}, {"phim", "karaoke", "chơi", "game"}},
            {{"Mua sắm"}, {"mua", "quần", "áo", "giày", "dép", "shopee", "lazada", "tiktok", "mỹ phẩm"}},
            {{"Đầu tư"}, {"đầu tư", "chứng khoán", "cổ phiếu", "vàng", "gửi tiết kiệm"}},
            {{"Ăn uống"}, {"ăn", "cơm", "phở", "bún", "cà phê", "cafe", "cf", "trà", "nước", "bánh", "sáng", "trưa", "tối", "nhậu"}},
    };
    private static final String[][][] IN = {
            {{"Lương"}, {"lương"}},
            {{"Thưởng"}, {"thưởng"}},
            {{"Trading"}, {"trading", "coin", "chứng khoán", "cổ phiếu"}},
            {{"Kinh doanh"}, {"bán", "kinh doanh", "hàng", "shop"}},
            {{"Đầu tư"}, {"lãi", "cổ tức", "đầu tư"}},
    };

    private static String guess(String low, String[][][] groups, java.util.List<String> cats, String[] fallbacks) {
        for (String[][] g : groups) {
            boolean hit = false;
            for (String k : g[1]) if (low.contains(k)) { hit = true; break; }
            if (!hit) continue;
            for (String name : g[0]) if (cats.isEmpty() || cats.contains(name)) return name;
        }
        for (String f : fallbacks) if (cats.isEmpty() || cats.contains(f)) return f;
        return cats.isEmpty() ? "Khác" : cats.get(cats.size() - 1);
    }

    static JSONObject parse(CharSequence input, java.util.List<String> catsOut, java.util.List<String> catsIn) throws JSONException {
        if (input == null) return null;
        String t = input.toString().trim();
        if (t.isEmpty()) return null;
        Matcher m = NUM.matcher(t);
        if (!m.find()) return null;
        String num = m.group(1);
        String suf = m.group(2) == null ? "" : m.group(2).toLowerCase(new Locale("vi"));
        String tail = m.group(3);
        double v;
        try {
            if (suf.equals("tr") || suf.equals("triệu") || suf.equals("m")) {
                v = Double.parseDouble(num.replace(',', '.')) * 1_000_000;
                if (tail != null) v += Double.parseDouble("0." + tail) * 1_000_000;
            } else if (suf.equals("k") || suf.equals("nghìn") || suf.equals("ngàn") || suf.equals("n")) {
                v = Double.parseDouble(num.replace(',', '.')) * 1000;
            } else {
                String digits = num.replaceAll("[.,]", "") + (tail == null ? "" : tail);
                v = Double.parseDouble(digits);
                if (v < 1000) v *= 1000; // "45 ăn trưa" hiểu là 45.000
            }
        } catch (NumberFormatException e) {
            return null;
        }
        long amount = Math.round(v);
        if (amount <= 0) return null;

        String note = (t.substring(0, m.start()) + " " + t.substring(m.end())).replace("+", " ").replaceAll("\\s+", " ").trim();
        String low = (" " + t.toLowerCase(new Locale("vi")) + " ");
        boolean thu = t.startsWith("+") || low.contains("lương") || low.contains("thưởng") || low.contains(" thu ");

        JSONObject r = new JSONObject();
        r.put("type", thu ? "thu" : "chi");
        r.put("amount", amount);
        r.put("note", note);
        r.put("cat", thu ? guess(low, IN, catsIn, new String[]{"Khác", "Thu khác"})
                : guess(" " + note.toLowerCase(new Locale("vi")) + " ", OUT, catsOut, new String[]{"Khác"}));
        return r;
    }

}
