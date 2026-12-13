package vn.sochitieu;

import android.content.Context;

import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.FieldValue;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Ghi một khoản từ màn hình khoá (bảng ghi nhanh hoặc nút cố định) thẳng vào Firestore. */
final class QuickAdd {
    static final List<String> DEF_OUT = Arrays.asList("Ăn uống", "Nhà ở", "Điện nước", "Đi lại", "Mua sắm", "Giải trí", "Sức khỏe", "Gia đình", "Du lịch", "Hóa đơn", "Đầu tư", "Khác");
    static final List<String> DEF_IN = Arrays.asList("Lương", "Thưởng", "Trading", "Kinh doanh", "Đầu tư", "Khác");

    private QuickAdd() {}

    static final class Result {
        final boolean ok;
        final String message;
        Result(boolean ok, String message) { this.ok = ok; this.message = message; }
    }

    static long digits(String s) {
        String d = s == null ? "" : s.replaceAll("[^0-9]", "");
        if (d.isEmpty()) return 0;
        if (d.length() > 13) d = d.substring(0, 13);
        return Long.parseLong(d);
    }

    static String dots(long n) { return String.format(Locale.GERMANY, "%,d", n); }

    /** Số tiền có số lẻ (từ 2.9.5): "," là dấu thập phân (tối đa 2 chữ số), "." ngăn nghìn. "1.234,5" → 1234.5 */
    static double parseAmt(String s) {
        if (s == null) return 0;
        int i = s.indexOf(',');
        String ip = (i < 0 ? s : s.substring(0, i)).replaceAll("[^0-9]", "");
        String dp = i < 0 ? "" : s.substring(i + 1).replaceAll("[^0-9]", "");
        if (dp.length() > 2) dp = dp.substring(0, 2);
        if (ip.length() > 13) ip = ip.substring(0, 13);
        try { return Double.parseDouble((ip.isEmpty() ? "0" : ip) + "." + (dp.isEmpty() ? "0" : dp)); } catch (Exception e) { return 0; }
    }

    /** Chữ trong ô đang gõ: chèn "." ngăn nghìn, giữ dấu "," và phần lẻ đang gõ ("12," · "1.234,5"). */
    static String amtText(String s) {
        if (s == null) return "";
        int i = s.indexOf(',');
        String ip = (i < 0 ? s : s.substring(0, i)).replaceAll("[^0-9]", "");
        String dp = i < 0 ? "" : s.substring(i + 1).replaceAll("[^0-9]", "");
        if (dp.length() > 2) dp = dp.substring(0, 2);
        if (ip.length() > 13) ip = ip.substring(0, 13);
        if (ip.isEmpty() && i < 0) return "";
        return dots(ip.isEmpty() ? 0 : Long.parseLong(ip)) + (i >= 0 ? "," + dp : "");
    }

    /** Một cụm số: "45.000"/"45,000" → 45000; "1.234,5"/"1,234.50" → 1234.5; "12.5"/"0,5" → số lẻ. */
    static double numTok(String s) {
        String ip = s, dec = "";
        int dots = s.length() - s.replace(".", "").length(), commas = s.length() - s.replace(",", "").length();
        if (dots > 0 && commas > 0) { int k = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')); ip = s.substring(0, k); dec = s.substring(k + 1); }
        else if (dots + commas == 1) { int k = Math.max(s.indexOf('.'), s.indexOf(',')); String after = s.substring(k + 1); if (after.length() != 3) { ip = s.substring(0, k); dec = after; } }
        ip = ip.replaceAll("[^0-9]", ""); dec = dec.replaceAll("[^0-9]", "");
        if (ip.length() > 13) ip = ip.substring(0, 13);
        if (dec.length() > 6) dec = dec.substring(0, 6);
        try { return Double.parseDouble((ip.isEmpty() ? "0" : ip) + "." + (dec.isEmpty() ? "0" : dec)); } catch (Exception e) { return 0; }
    }

    private static final java.util.regex.Pattern PASTE = java.util.regex.Pattern.compile(
            "(\\d(?:[\\d.,]*\\d)?)\\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k|vnđ|vnd|đ|₫|d(?![a-zA-Zà-ỹ]))?\\s*(\\d{1,3}(?![\\d.,]))?",
            java.util.regex.Pattern.CASE_INSENSITIVE | java.util.regex.Pattern.UNICODE_CASE);

    /**
     * Số tiền dán từ nơi khác (tin nhắn ngân hàng, Zalo, Excel…) — cùng cách hiểu với app (pasteNum trong index.html):
     * 45.000 · 45,000 · 1.234,5 · 1,234.50 · 45000đ · 3.045.228 VND · 45k · 1,5tr · 1tr2. Nhiều số → ưu tiên số có đ/₫/VND/k/tr,
     * rồi số có dấu ngăn nghìn, rồi số đầu tiên. Không có số → 0.
     */
    static double pasteAmt(String t) {
        if (t == null) return 0;
        java.util.regex.Matcher m = PASTE.matcher(t.replace('\u00a0', ' '));
        double first = 0, sep = 0, cur = 0;
        while (m.find()) {
            double v = numTok(m.group(1));
            String u = m.group(2) == null ? "" : m.group(2).toLowerCase(Locale.ROOT);
            if (u.startsWith("tr")) {
                String r = m.group(3);
                v = v * 1e6 + (r == null ? 0 : Double.parseDouble((r + "00").substring(0, 3)) * 1e3);
            } else if (u.startsWith("k") || u.startsWith("ngh") || u.startsWith("ng")) v *= 1e3;
            v = Math.round(v * 100) / 100.0;
            if (v <= 0) continue;
            if (first == 0) first = v;
            if (sep == 0 && (m.group(1).indexOf('.') >= 0 || m.group(1).indexOf(',') >= 0)) sep = v;
            if (cur == 0 && !u.isEmpty()) { cur = v; break; }
        }
        double v = cur > 0 ? cur : sep > 0 ? sep : first;
        return Math.min(v, 9_999_999_999_999d);
    }

    /** 45000 → "45.000"; 12.5 → "12,5"; 1234.05 → "1.234,05". */
    static String money(double v) {
        double r = Math.round(v * 100) / 100.0, a = Math.abs(r);
        long ip = (long) Math.floor(a);
        long d = Math.round((a - ip) * 100);
        String out = (r < 0 ? "-" : "") + dots(ip);
        if (d > 0) { String ds = String.format(Locale.US, "%02d", d); if (ds.endsWith("0")) ds = ds.substring(0, 1); out += "," + ds; }
        return out;
    }

    /** Danh mục của sổ đang dùng (app gửi xuống khi mở sổ); chưa có thì dùng mặc định. */
    static List<String> categories(Context c, boolean thu) {
        List<String> l = Store.list(c, thu ? "catsIn" : "catsOut");
        List<String> out = new ArrayList<>();
        for (String s : (l.isEmpty() ? (thu ? DEF_IN : DEF_OUT) : l)) if (s != null && !s.trim().isEmpty() && !out.contains(s.trim())) out.add(s.trim());
        // "Khác" luôn có và luôn ở cuối (chọn "Khác" là gõ được danh mục mới)
        out.remove("Khác");
        out.add("Khác");
        return out;
    }

    /** Chuẩn hoá tên danh mục người dùng gõ: bỏ khoảng trắng thừa, tối đa 40 ký tự, viết hoa chữ đầu. */
    static String normCat(String s) {
        if (s == null) return "";
        s = s.trim().replaceAll("\\s+", " ");
        if (s.length() > 40) s = s.substring(0, 40).trim();
        if (s.isEmpty()) return s;
        int k = s.offsetByCodePoints(0, 1);
        return s.substring(0, k).toUpperCase(new Locale("vi")) + s.substring(k);
    }

    static String trim(String s, int n) { return s == null ? "" : (s.length() > n ? s.substring(0, n) : s); }

    static final List<String> DEF_METHODS = Arrays.asList("Tiền mặt", "Ngân hàng", "Thẻ tín dụng", "Ví điện tử", "Khác");

    /** Phương thức thanh toán của sổ (app gửi xuống); chưa có thì mặc định. */
    static List<String> methods(Context c) {
        List<String> l = Store.list(c, "methods");
        List<String> out = new ArrayList<>();
        for (String s : (l.isEmpty() ? DEF_METHODS : l)) if (s != null && !s.trim().isEmpty() && !out.contains(s.trim())) out.add(s.trim());
        return out;
    }

    private static void addCat(Context c, boolean thu, String cat, String bookId) {
        List<String> cur = new ArrayList<>(Store.list(c, thu ? "catsIn" : "catsOut"));
        if (!cur.contains(cat)) {
            cur.add(cat);
            Store.put(c, thu ? "catsIn" : "catsOut", new org.json.JSONArray(cur).toString());
        }
        Fb.db(c).collection("books").document(bookId).update(thu ? "catsIn" : "catsOut", FieldValue.arrayUnion(cat));
    }

    static Result write(Context c, boolean thu, double amount, String cat, String note, boolean newCategory) throws Exception {
        return write(c, thu, amount, cat, note, newCategory, null);
    }

    static Result write(Context c, boolean thu, double amount, String cat, String note, boolean newCategory, String method) throws Exception {
        return write(c, thu, amount, cat, note, newCategory, method, null);
    }

    static Result write(Context c, boolean thu, double amount, String cat, String note, boolean newCategory, String method, String pk) throws Exception {
        return write(c, thu, amount, cat, note, newCategory, method, pk, null);
    }

    /** pk = mã sổ tiết kiệm nhận tiền (Chi "Tiết kiệm" #72, từ #78 cả Thu "Tiết kiệm" #77); null / "" = sổ chung.
     *  when = PickTime.when(…) + chữ báo (#78: ngày / giờ chọn trên bảng); null = hôm nay, lúc bấm Lưu (như trước). */
    static Result write(Context c, boolean thu, double amount, String cat, String note, boolean newCategory, String method, String pk, String[] when) throws Exception {
        amount = Math.round(amount * 100) / 100.0;   // số lẻ tối đa 2 chữ số
        if (amount <= 0) return new Result(false, "Số tiền không hợp lệ");
        FirebaseUser u = Fb.auth(c).getCurrentUser();
        String bookId = Store.get(c, "bookId", "");
        if (u == null || bookId.isEmpty()) return new Result(false, "Mở app và đăng nhập Google trước đã (chỉ cần 1 lần).");
        cat = trim(cat == null || cat.trim().isEmpty() ? "Khác" : cat.trim(), 60);
        String id = Store.newId();
        String date = when != null && PickTime.valid(when[0]) ? when[0] : Store.today();
        String whenTxt = when != null && when.length > 3 && when[3] != null ? when[3] : "";
        Object amtObj = amount == Math.floor(amount) ? (Object) (long) amount : (Object) amount;
        String meth = trim(method != null && !method.trim().isEmpty() ? method.trim() : Store.get(c, "method", "Tiền mặt"), 40);
        // #72 hôm nay app đã tự ghi từ tin ngân hàng đúng khoản này (cùng loại, cùng số tiền) mà còn "Chưa phân loại" / app đoán
        //      → ghi danh mục, nội dung vào khoản đó (không thêm dòng trùng). Trả tiền mặt thì không phải giao dịch ngân hàng → ghi như thường.
        if (!BankSms.plain(meth).contains("tien mat")) {
            try {
                com.google.firebase.firestore.QuerySnapshot q = Tasks.await(Fb.db(c).collection("books").document(bookId).collection("tx")
                        .whereEqualTo("date", date).whereEqualTo("amount", amtObj).get(), 4, TimeUnit.SECONDS);
                for (com.google.firebase.firestore.DocumentSnapshot x : q.getDocuments()) {
                    if (!(thu ? "thu" : "chi").equals(x.getString("type")) || x.get("auto") == null) continue;
                    if (!SmsAuto.CAT.equals(x.getString("cat")) && x.get("cg") == null) continue;
                    SimpleDateFormat iso0 = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
                    iso0.setTimeZone(TimeZone.getTimeZone("UTC"));
                    Map<String, Object> up = new HashMap<>();
                    up.put("cat", cat);
                    if (note != null && !note.trim().isEmpty()) up.put("note", trim(note, 300));
                    up.put("who", trim(Store.get(c, "name", ""), 60));
                    up.put("method", meth);
                    up.put("updatedAt", iso0.format(new Date()));
                    up.put("cg", FieldValue.delete());
                    if (pk != null && !pk.isEmpty()) up.put("pk", trim(pk, 40));
                    Task<Void> t2 = x.getReference().update(up);
                    if (newCategory) addCat(c, thu, cat, bookId);
                    if (!Store.get(c, "url", "").isEmpty()) {   // Apps Script (Nâng cao): ghi đè đúng dòng đó
                        JSONObject sr = new JSONObject();
                        Map<String, Object> all = x.getData() == null ? new HashMap<>() : new HashMap<>(x.getData());
                        all.putAll(up);
                        all.remove("cg");
                        for (Map.Entry<String, Object> e : all.entrySet()) sr.put(e.getKey(), e.getValue());
                        sr.put("id", x.getId());
                        Api.flush(c);
                        Api.addRow(c, sr);
                    }
                    String bank = x.getString("bank");
                    String what = (thu ? "+" : "−") + money(amount) + " ₫ · " + cat + whenTxt;
                    try { Tasks.await(t2, 6, TimeUnit.SECONDS); } catch (Exception ignored) {}
                    return new Result(true, "✓ " + Store.hhmm() + " đã ghi vào khoản app tự ghi" + (bank == null || bank.isEmpty() ? "" : " từ " + bank) + ": " + what);
                }
            } catch (Exception ignored) {}   // mất mạng / chậm: ghi như thường
        }
        Map<String, Object> d = new HashMap<>();
        d.put("type", thu ? "thu" : "chi");
        d.put("amount", amtObj);   // số chẵn vẫn lưu kiểu số nguyên như trước
        d.put("cat", cat);
        d.put("note", trim(note == null ? "" : note, 300));
        d.put("who", trim(Store.get(c, "name", ""), 60));
        d.put("method", meth);
        d.put("date", date);
        d.put("month", date.substring(0, 7));
        d.put("by", u.getUid());
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        iso.setTimeZone(TimeZone.getTimeZone("UTC"));
        String now = iso.format(new Date());
        d.put("at", when != null && when.length > 1 && when[1] != null && !when[1].isEmpty() ? when[1] : now);   // #78 chọn giờ → đúng giờ đó
        if (when != null && when.length > 2 && "1".equals(when[2])) d.put("tset", true);
        d.put("updatedAt", now);
        if (pk != null && !pk.isEmpty()) d.put("pk", trim(pk, 40));
        Task<Void> t = Fb.db(c).collection("books").document(bookId).collection("tx").document(id).set(d);

        // Danh mục mới ("Khác…") → thêm vào danh sách của sổ để lần sau chọn được luôn
        if (newCategory) addCat(c, thu, cat, bookId);

        // Đồng bộ sang file Google Sheet có Apps Script (mục Nâng cao) nếu sổ đang bật
        if (!Store.get(c, "url", "").isEmpty()) {
            JSONObject sr = new JSONObject();
            for (Map.Entry<String, Object> e : d.entrySet()) sr.put(e.getKey(), e.getValue());
            sr.put("id", id);
            Api.flush(c);
            Api.addRow(c, sr);
        }

        String what = (thu ? "+" : "−") + money(amount) + " ₫ · " + cat + (note == null || note.isEmpty() ? "" : " (" + note + ")") + whenTxt;
        try {
            Tasks.await(t, 6, TimeUnit.SECONDS);
            return new Result(true, "✓ " + Store.hhmm() + " đã ghi " + what);
        } catch (TimeoutException te) {
            return new Result(true, "✓ " + Store.hhmm() + " đã ghi " + what + ". Có mạng sẽ tự gửi lên.");
        } catch (Exception ex) {
            return new Result(false, "Không ghi được: " + ex.getMessage());
        }
    }
}
