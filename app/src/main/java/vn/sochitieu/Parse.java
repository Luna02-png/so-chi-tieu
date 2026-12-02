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

    private static final String[][] OUT = {
            {"Nhà, điện nước", "tiền điện", "tiền nước", "điện nước", "internet", "wifi", "mạng", "thuê nhà", "tiền nhà", "gas", "bình ga", "rác", "chung cư"},
            {"Đi lại, xăng", "xăng", "grab", "taxi", "be ", "xe", "vé", "gửi xe", "sửa xe", "rửa xe"},
            {"Con cái, học", "học", "sách", "vở", "trường", "bỉm", "tã", "sữa bột", "đồ chơi", "con"},
            {"Sức khoẻ", "thuốc", "khám", "bệnh viện", "viện", "bác sĩ", "nha", "vitamin"},
            {"Đi chợ", "chợ", "siêu thị", "rau", "thịt", "cá", "gạo", "trứng", "bách hoá", "bách hóa", "winmart", "coop"},
            {"Hiếu hỉ", "đám", "cưới", "mừng", "biếu", "sinh nhật", "phúng", "lì xì"},
            {"Giải trí", "phim", "du lịch", "karaoke", "chơi", "netflix", "game"},
            {"Mua sắm", "mua", "quần", "áo", "giày", "dép", "shopee", "lazada", "tiktok", "mỹ phẩm"},
            {"Ăn uống", "ăn", "cơm", "phở", "bún", "cà phê", "cafe", "cf", "trà", "nước", "bánh", "sáng", "trưa", "tối", "nhậu"},
    };

    static JSONObject parse(CharSequence input) throws JSONException {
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
        r.put("cat", thu ? guessIn(low) : guessOut(" " + note.toLowerCase(new Locale("vi")) + " "));
        return r;
    }

    private static String guessIn(String low) {
        if (low.contains("lương")) return "Lương";
        if (low.contains("thưởng")) return "Thưởng";
        if (low.contains("bán") || low.contains("kinh doanh") || low.contains("hàng")) return "Kinh doanh";
        return "Thu khác";
    }

    private static String guessOut(String low) {
        for (String[] g : OUT) {
            for (int i = 1; i < g.length; i++) if (low.contains(g[i])) return g[0];
        }
        return "Khác";
    }
}
