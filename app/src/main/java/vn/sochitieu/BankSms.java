package vn.sochitieu;

import java.text.Normalizer;
import java.util.Calendar;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Đọc tin nhắn / thông báo biến động số dư của ngân hàng → 1 khoản thu hoặc chi (yêu cầu #65).
 * Thuần Java (không dùng Android) để test được: BankSmsTest.
 * VD BIDV: "TK 560xxx8294 tai BIDV -5,862,436VND vao 10:08 12/12/2026. So du:1,234,567VND. ND: Thanh toan QR"
 * → chi 5.862.436, lúc 10:08 12/12/2026, nội dung "Thanh toan QR", số dư sau GD 1.234.567.
 * Không phải tin biến động số dư (OTP, quảng cáo, cuộc gọi…) → null.
 */
final class BankSms {
    private BankSms() {}

    static final class Tx {
        boolean thu;
        double amount;
        long time;          // lúc giao dịch (ms); không đọc được giờ trong tin → lúc nhận tin
        String note = "";   // nội dung chuyển khoản (ND)
        String bank = "";   // tên ngân hàng / người gửi
        double bal = -1;    // số dư sau giao dịch (nếu tin có)
        boolean hasBal;     // tin có số dư
        String acct = "";   // tài khoản (đã che): "…8294" (#72)
    }

    /** Tên ngân hàng / ví hay gặp (người gửi tin, tiêu đề thông báo). */
    static final String[] BANKS = {"BIDV", "Vietcombank", "VCB", "VietinBank", "Agribank", "Techcombank", "TCB", "MBBank", "MB Bank",
            "ACB", "VPBank", "TPBank", "Sacombank", "SHB", "HDBank", "VIB", "OCB", "MSB", "SeABank", "Eximbank", "LPBank", "LienVietPostBank",
            "NamABank", "Nam A Bank", "BacABank", "Bac A Bank", "ABBANK", "PVcomBank", "Kienlongbank", "VietABank", "SCB", "BaoVietBank", "NCB",
            "PGBank", "GPBank", "Saigonbank", "VietBank", "BVBank", "Cake", "Timo", "UOB", "HSBC", "Shinhan", "Woori", "CIMB", "KBank", "MB"};

    /** Bỏ dấu tiếng Việt, chữ thường: "Số dư" → "so du". */
    static String plain(String s) {
        if (s == null) return "";
        String n = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return n.replace('đ', 'd').replace('Đ', 'D').toLowerCase(Locale.ROOT);
    }

    /** Có phải tên ngân hàng không (so cả chữ, không dấu, không phân biệt hoa thường). */
    static String bankIn(String s) {
        if (s == null) return null;
        String p = " " + plain(s).replaceAll("[^a-z0-9]+", " ") + " ";
        for (String b : BANKS) {
            String k = " " + plain(b).replaceAll("[^a-z0-9]+", " ").trim() + " ";
            if (p.contains(k)) return b;
        }
        if (p.contains("bank")) return s.trim();
        return null;
    }

    /** Một cụm số: "5,862,436" / "5.862.436" → 5862436; "1,234.50" / "1.234,5" → 1234.5. */
    static double num(String s) {
        String ip = s, dec = "";
        int dots = s.length() - s.replace(".", "").length(), commas = s.length() - s.replace(",", "").length();
        if (dots > 0 && commas > 0) { int k = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')); ip = s.substring(0, k); dec = s.substring(k + 1); }
        else if (dots + commas == 1) { int k = Math.max(s.indexOf('.'), s.indexOf(',')); String after = s.substring(k + 1); if (after.length() != 3) { ip = s.substring(0, k); dec = after; } }
        ip = ip.replaceAll("[^0-9]", ""); dec = dec.replaceAll("[^0-9]", "");
        if (ip.length() > 13) ip = ip.substring(0, 13);
        if (dec.length() > 2) dec = dec.substring(0, 2);
        try { return Double.parseDouble((ip.isEmpty() ? "0" : ip) + "." + (dec.isEmpty() ? "0" : dec)); } catch (Exception e) { return 0; }
    }

    // số tiền có dấu +/−: "-5,862,436VND", "+ 200.000 đ", "GD: -150,000VND"; số điện thoại "+84…" (không có dấu ngăn nghìn, không có đơn vị) bị loại
    private static final Pattern AMT = Pattern.compile(
            "(?<![\\w+\\-\\u2212])([+\\-\\u2212])\\s?(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d{1,13}(?:[.,]\\d{1,2})?)(?![\\d%])\\s?(vnd|vnđ|đ|₫|d(?![a-z]))?",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern CTX = Pattern.compile("\\b(tk|tai khoan|so du|sd|sdc|gd|ps|so tien|bien dong|giao dich|vnd)\\b");
    private static final Pattern BAL = Pattern.compile(
            "(?:so du(?: kha dung| cuoi| tk| tai khoan)?|sdc|sd(?! tk))\\s*(?:la|:)?\\s*[:]?\\s*([+\\-]?\\s?\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d{1,13})");
    private static final Pattern TIME = Pattern.compile("(?<![\\d.,])(\\d{1,2})[:hH](\\d{2})(?:[:'mp](\\d{2}))?(?![\\d,]|\\.\\d)");
    private static final Pattern DATE = Pattern.compile("(?<![\\d.,])(\\d{1,2})[/\\-.](\\d{1,2})(?:[/\\-.](\\d{4}|\\d{2}))?(?![\\d,]|\\.\\d)");
    private static final Pattern ND = Pattern.compile(
            "(?:\\bnd\\b|\\bn\\.dung\\b|\\bndung\\b|noi dung(?: gd| giao dich| ck)?|\\bmo ta\\b|\\bdescription\\b|\\bremark\\b)\\s*[:\\-]?\\s*(.+)");
    private static final Pattern REF = Pattern.compile("\\bref\\b\\s*[:\\-]?\\s*(.+)");
    private static final Pattern GDTXT = Pattern.compile("\\bgd\\s*:\\s*([a-z][a-z ]{2,}.*)");
    private static final Pattern PAREN = Pattern.compile("\\(([^()]{3,80})\\)");
    // số tài khoản: "TK 560xxx8294", "SD TK 0071000123456", "Tai khoan: 1234xxx5678", "STK 0xxx1234"
    private static final Pattern ACCT = Pattern.compile("\\b(?:so tk|stk|tk|tai khoan)(?: thanh toan| tt)?\\s*(?:so)?\\s*[:.]?\\s*([0-9][0-9x*.]{2,24}|[x*.]{2,}[0-9]{3,8})");

    /** Tài khoản che bớt: chỉ giữ 4 số cuối ("560xxx8294" → "…8294"); không đủ số cuối → giữ nguyên dạng tin ("0601xxx"). */
    static String acctOf(String low) {
        Matcher a = ACCT.matcher(low);
        while (a.find()) {
            String g = a.group(1).replaceAll("[.]+$", "");
            Matcher tail = Pattern.compile("([0-9]{3,})$").matcher(g);
            if (tail.find()) { String d = tail.group(1); return "…" + d.substring(Math.max(0, d.length() - 4)); }
            if (g.replaceAll("[^0-9]", "").length() >= 3) return g.toUpperCase(Locale.ROOT).replace('*', 'X');
        }
        return "";
    }

    /** Tên ngân hàng theo tên gói app (thông báo của app ngân hàng thường không ghi tên ngân hàng trong tiêu đề). */
    static String pkgBank(String pkg) {
        if (pkg == null) return null;
        String[][] map = {{"bidv", "BIDV"}, {"vcb", "Vietcombank"}, {"vietcombank", "Vietcombank"}, {"vietinbank", "VietinBank"},
                {"agribank", "Agribank"}, {"techcombank", "Techcombank"}, {"mbmobile", "MB Bank"}, {"mbbank", "MB Bank"}, {"acb", "ACB"},
                {"vpbank", "VPBank"}, {"tpb", "TPBank"}, {"sacombank", "Sacombank"}, {"shb", "SHB"}, {"hdbank", "HDBank"}, {"vib", "VIB"},
                {"ocb", "OCB"}, {"msb", "MSB"}, {"seabank", "SeABank"}, {"lpbank", "LPBank"}, {"lienviet", "LPBank"}, {"eximbank", "Eximbank"},
                {"cake", "Cake"}, {"timo", "Timo"}, {"namabank", "Nam A Bank"}, {"pvcombank", "PVcomBank"}, {"kienlong", "Kienlongbank"}};
        for (String tok : pkg.toLowerCase(Locale.ROOT).split("[.]"))
            for (String[] m : map) if (tok.equals(m[0]) || (m[0].length() >= 5 && tok.startsWith(m[0]))) return m[1];   // tên ngắn (vib, acb…) phải đúng cả phần: "viber" không phải VIB
        return null;
    }

    /** title = người gửi tin / tiêu đề thông báo; text = nội dung; recv = lúc nhận (ms). */
    static Tx parse(String title, String text, long recv) {
        if (text == null) return null;
        // NFC: mỗi chữ có dấu là 1 ký tự → chữ bỏ dấu (low) cùng độ dài, dùng chung vị trí với t
        String t = Normalizer.normalize(text, Normalizer.Form.NFC).replace(' ', ' ').replaceAll("\\s+", " ").trim();
        String low = plain(t);
        if (low.contains("otp") || low.contains("ma xac thuc") || low.contains("ma xac nhan")) {
            if (!low.contains("so du") && !low.contains("sd")) return null;
        }
        if (!CTX.matcher(low).find()) return null;
        Matcher m = AMT.matcher(t);
        double amt = 0; boolean thu = false; int at = -1, end = -1;
        while (m.find()) {
            String digits = m.group(2), unit = m.group(3);
            boolean sep = digits.matches("\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?");
            if (!sep && unit == null) continue;                       // "+84263999…", "-5" → không phải số tiền
            String before = plain(t.substring(Math.max(0, m.start() - 14), m.start()));
            if (before.matches(".*(so du|sd|sdc|du kha dung|du cuoi)\\s*[:]?\\s*$")) continue;   // số dư, không phải tiền giao dịch
            double v = num(digits);
            if (v <= 0 || v >= 1e13) continue;
            amt = v; thu = m.group(1).equals("+"); at = m.start(); end = m.end();
            break;
        }
        if (amt <= 0) return null;
        Tx x = new Tx();
        x.thu = thu;
        x.amount = Math.round(amt * 100) / 100.0;
        x.time = timeOf(t, recv);
        String b = bankIn(title);
        if (b == null) b = bankIn(t.substring(0, Math.min(t.length(), Math.max(0, at) + 40)));
        if (b == null) b = title == null ? "" : title.trim();
        x.bank = b.length() > 40 ? b.substring(0, 40) : b;
        // số dư sau giao dịch
        Matcher sb = BAL.matcher(low);
        while (sb.find()) {
            if (sb.start(1) >= at && sb.start(1) < end) continue;
            String g = sb.group(1).replaceAll("\\s", "");
            double v = num(g.replaceAll("^[+\\-]", ""));
            if (v > 0) { x.bal = g.startsWith("-") ? -v : v; x.hasBal = true; break; }
        }
        // nội dung chuyển khoản
        Matcher nd = ND.matcher(low);
        String note = "";
        if (nd.find()) note = t.substring(nd.start(1));
        else {
            Matcher gd = GDTXT.matcher(low), pr = PAREN.matcher(t), rf = REF.matcher(low);
            if (gd.find()) note = t.substring(gd.start(1));                        // "GD: MUA HANG SHOPEE"
            else if (pr.find(Math.max(0, end))) note = pr.group(1);                 // "-50,000VND (RUT TIEN ATM)"
            else if (rf.find()) note = "Ref " + t.substring(rf.start(1));
        }
        note = note.replaceAll("\\s*\\|.*$", "").replaceAll("[\\s.;,]+$", "").trim();
        if (note.length() > 200) note = note.substring(0, 200).trim();
        x.note = note;
        x.acct = acctOf(low);
        return x;
    }

    /** Giờ giao dịch trong tin ("10:08 12/12/2026", "06-12-2026 16:30:12", "10h08p 12/12"); lệch quá 3 ngày so với lúc nhận → lấy lúc nhận. */
    static long timeOf(String t, long recv) {
        Calendar r = Calendar.getInstance();
        r.setTimeInMillis(recv);
        int h = -1, mi = 0, se = 0, d = -1, mo = -1, y = -1;
        Matcher tm = TIME.matcher(t);
        while (tm.find()) {
            int hh = Integer.parseInt(tm.group(1)), mm = Integer.parseInt(tm.group(2));
            if (hh <= 23 && mm <= 59) { h = hh; mi = mm; se = tm.group(3) == null ? 0 : Math.min(59, Integer.parseInt(tm.group(3))); break; }
        }
        Matcher dm = DATE.matcher(t);
        while (dm.find()) {
            int dd = Integer.parseInt(dm.group(1)), mm = Integer.parseInt(dm.group(2));
            if (dd < 1 || dd > 31 || mm < 1 || mm > 12) continue;
            if (dm.group(0).contains(".") && dm.group(3) == null) continue;   // "1.234" không phải ngày
            d = dd; mo = mm;
            if (dm.group(3) != null) { y = Integer.parseInt(dm.group(3)); if (y < 100) y += 2000; }
            break;
        }
        if (h < 0 && d < 0) return recv;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(recv);
        c.set(Calendar.MILLISECOND, 0);
        if (d > 0) {
            c.set(Calendar.YEAR, y > 0 ? y : r.get(Calendar.YEAR));
            c.set(Calendar.MONTH, mo - 1);
            c.set(Calendar.DAY_OF_MONTH, d);
            if (y < 0 && c.getTimeInMillis() > recv + 2 * 86400000L) c.add(Calendar.YEAR, -1);   // tin tháng 12 nhận đầu tháng 1
        }
        if (h >= 0) { c.set(Calendar.HOUR_OF_DAY, h); c.set(Calendar.MINUTE, mi); c.set(Calendar.SECOND, se); }
        else { c.set(Calendar.HOUR_OF_DAY, r.get(Calendar.HOUR_OF_DAY)); c.set(Calendar.MINUTE, r.get(Calendar.MINUTE)); c.set(Calendar.SECOND, 0); }
        long v = c.getTimeInMillis();
        if (d < 0 && v > recv + 3600000L) v -= 86400000L;                    // chỉ có giờ, giờ đó chưa tới → hôm qua
        if (Math.abs(v - recv) > 3 * 86400000L) return recv;
        return Math.min(v, recv + 600000L);
    }

    /** Mã cố định cho 1 giao dịch → cùng tin báo nhiều lần (thông báo cập nhật, SMS + thông báo app) chỉ ghi 1 lần. */
    static String id(Tx x) {
        String key = plain(x.bank) + "|" + (x.thu ? "+" : "-") + Math.round(x.amount * 100) + "|" + (x.time / 60000L) + "|" + Math.round(x.bal * 100);
        long h = 0xcbf29ce484222325L;
        for (int i = 0; i < key.length(); i++) { h ^= key.charAt(i); h *= 0x100000001b3L; }
        return "sms" + Long.toString(h & Long.MAX_VALUE, 36);
    }
}
