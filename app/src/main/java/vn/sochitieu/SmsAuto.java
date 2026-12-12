package vn.sochitieu;

import android.app.Notification;
import android.content.Context;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.StatusBarNotification;

import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.CollectionReference;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.QuerySnapshot;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Tự ghi khoản thu/chi từ tin nhắn / thông báo biến động số dư của ngân hàng (yêu cầu #65).
 * Đọc qua quyền "Truy cập thông báo" (NotiListener, đã dùng cho bảng màn hình khoá) — không cần quyền đọc SMS.
 * Khoản tự ghi: đúng giờ giao dịch trong tin, phương thức "Ngân hàng", danh mục "Chưa phân loại" (người dùng tự chọn sau),
 * nội dung = ND trong tin, auto = "sms", bank = tên ngân hàng. Cùng 1 giao dịch báo nhiều lần chỉ ghi 1 lần (mã cố định);
 * đã tự ghi tay khoản cùng loại, cùng số tiền trong vòng 3 giờ → không ghi nữa.
 */
final class SmsAuto {
    private SmsAuto() {}

    static final String CAT = "Chưa phân loại";
    /** App tin nhắn hay gặp (Google Messages, Xiaomi, Samsung, AOSP). */
    static final Set<String> SMS_PKGS = new HashSet<>(Arrays.asList(
            "com.google.android.apps.messaging", "com.android.mms", "com.android.messaging", "com.samsung.android.messaging",
            "com.miui.smsextra", "com.oneplus.mms", "com.coloros.mms", "com.oppo.mms", "com.vivo.message", "com.huawei.message"));
    private static final ExecutorService EX = Executors.newSingleThreadExecutor();

    /** Mặc định BẬT; chỉ tắt khi người dùng tắt trong Cài đặt › Ghi nhanh. */
    static boolean on(Context c) { return "1".equals(Store.get(c, "smsAuto", "1")); }

    static void set(Context c, boolean v) {
        Store.put(c, "smsAuto", v ? "1" : "0");
        if (v) Store.put(c, "smsSince", String.valueOf(System.currentTimeMillis() - 86400000L));   // bật lại: lấy cả tin trong 24 giờ qua còn trên thanh thông báo
    }

    /** Chỉ đọc tin nhận sau lúc bắt đầu dùng chức năng (lần đầu: 24 giờ trước) — không ghi lại tin cũ. */
    static long since(Context c) {
        String s = Store.get(c, "smsSince", "");
        if (s.isEmpty()) { long v = System.currentTimeMillis() - 86400000L; Store.put(c, "smsSince", String.valueOf(v)); return v; }
        try { return Long.parseLong(s); } catch (Exception e) { return 0; }
    }

    static void onPosted(Context c, StatusBarNotification s) {
        try {
            if (s == null || !on(c) || c.getPackageName().equals(s.getPackageName())) return;
            Notification n = s.getNotification();
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            String pkg = s.getPackageName();
            boolean sms = SMS_PKGS.contains(pkg);
            String title = str(n.extras.getCharSequence(Notification.EXTRA_TITLE));
            if (title.isEmpty()) title = str(n.extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
            // app khác tin nhắn: chỉ nhận app ngân hàng (tên gói / tiêu đề có tên ngân hàng)
            if (!sms && BankSms.bankIn(title) == null && !pkg.toLowerCase(Locale.ROOT).contains("bank") && !pkg.contains("bidv") && !pkg.contains("vcb")) return;
            final List<String[]> msgs = new ArrayList<>();   // {người gửi, nội dung, lúc nhận}
            Parcelable[] ms = null;
            try { ms = n.extras.getParcelableArray(Notification.EXTRA_MESSAGES); } catch (Exception ignored) {}
            if (ms != null && ms.length > 0) {
                for (Parcelable p : ms) if (p instanceof Bundle) {
                    Bundle b = (Bundle) p;
                    String who = str(b.getCharSequence("sender"));
                    msgs.add(new String[]{who.isEmpty() ? title : who, str(b.getCharSequence("text")), String.valueOf(b.getLong("time", s.getPostTime()))});
                }
            } else {
                String t = str(n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
                if (t.isEmpty()) t = str(n.extras.getCharSequence(Notification.EXTRA_TEXT));
                msgs.add(new String[]{title, t, String.valueOf(s.getPostTime())});
            }
            final Context app = c.getApplicationContext();
            final long since = since(app);
            EX.execute(() -> {
                for (String[] m : msgs) {
                    try {
                        long t = Long.parseLong(m[2]);
                        if (t < since) continue;
                        BankSms.Tx x = BankSms.parse(m[0], m[1], t);
                        if (x == null) continue;
                        android.util.Log.i("SoChiTieuSms", "doc duoc " + (x.thu ? "thu " : "chi ") + QuickAdd.money(x.amount) + " " + x.bank + " | " + x.note);
                        write(app, x);
                    } catch (Exception e) { android.util.Log.w("SoChiTieuSms", "loi " + e); }
                }
            });
        } catch (Exception e) { android.util.Log.w("SoChiTieuSms", "loi " + e); }
    }

    static String str(CharSequence c) { return c == null ? "" : c.toString().trim(); }

    static String iso(long t) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(t));
    }

    static long parseIso(Object v) {
        if (!(v instanceof String)) return -1;
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            return f.parse(((String) v).substring(0, 19)).getTime();
        } catch (Exception e) { return -1; }
    }

    private static boolean seen(Context c, String id) {
        return Store.list(c, "smsSeen").contains(id);
    }

    private static void markSeen(Context c, String id) {
        synchronized (Store.LOCK) {
            List<String> l = new ArrayList<>(Store.list(c, "smsSeen"));
            if (l.contains(id)) return;
            l.add(id);
            while (l.size() > 400) l.remove(0);
            Store.put(c, "smsSeen", new JSONArray(l).toString());
        }
    }

    static void write(Context c, BankSms.Tx x) throws Exception {
        String id = BankSms.id(x);
        if (seen(c, id)) return;
        FirebaseUser u = Fb.auth(c).getCurrentUser();
        String bookId = Store.get(c, "bookId", "");
        if (u == null || bookId.isEmpty()) { android.util.Log.i("SoChiTieuSms", "chua dang nhap, de lan sau"); return; }   // chưa đăng nhập / chưa mở sổ: để lần sau (tin còn trên thanh thông báo)
        CollectionReference col = Fb.db(c).collection("books").document(bookId).collection("tx");
        DocumentReference ref = col.document(id);
        try {   // đã ghi rồi (máy khác, hoặc bộ nhớ app bị xoá) → không ghi đè chỗ người dùng đã sửa
            DocumentSnapshot d = Tasks.await(ref.get(), 8, TimeUnit.SECONDS);
            if (d.exists()) { markSeen(c, id); return; }
        } catch (Exception ignored) {}
        String date = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(x.time));
        Object amount = x.amount == Math.floor(x.amount) ? (Object) (long) x.amount : (Object) x.amount;
        try {   // đã có khoản cùng loại, cùng số tiền gần giờ đó (tự ghi tay ≤ 3 giờ, tự ghi từ tin khác ≤ 15 phút) → bỏ qua
            QuerySnapshot q = Tasks.await(col.whereEqualTo("date", date).whereEqualTo("amount", amount).get(), 8, TimeUnit.SECONDS);
            for (DocumentSnapshot d : q.getDocuments()) {
                if (!(x.thu ? "thu" : "chi").equals(d.getString("type"))) continue;
                long at = parseIso(d.get("at"));
                boolean auto = d.get("auto") != null;
                if (at > 0 && Math.abs(at - x.time) <= (auto ? 15 * 60000L : 3 * 3600000L)) { markSeen(c, id); return; }
            }
        } catch (Exception ignored) {}
        String method = "Ngân hàng";
        for (String m : QuickAdd.methods(c)) if (BankSms.plain(m).contains("ngan hang")) { method = m; break; }
        Map<String, Object> d = new HashMap<>();
        d.put("type", x.thu ? "thu" : "chi");
        d.put("amount", amount);
        d.put("cat", CAT);
        d.put("note", QuickAdd.trim(x.note, 300));
        d.put("who", QuickAdd.trim(Store.get(c, "name", ""), 60));
        d.put("method", QuickAdd.trim(method, 40));
        d.put("date", date);
        d.put("month", date.substring(0, 7));
        d.put("by", u.getUid());
        d.put("at", iso(x.time));
        d.put("updatedAt", iso(System.currentTimeMillis()));
        d.put("auto", "sms");
        d.put("bank", QuickAdd.trim(x.bank, 40));
        com.google.android.gms.tasks.Task<Void> t = ref.set(d);
        markSeen(c, id);
        String what = (x.thu ? "+" : "−") + QuickAdd.money(x.amount) + " ₫ · " + x.bank + " · " + new SimpleDateFormat("HH:mm dd/MM", Locale.US).format(new Date(x.time));
        Store.put(c, "smsLast", what);
        android.util.Log.i("SoChiTieuSms", "tu ghi " + what);
        if (!Store.get(c, "url", "").isEmpty()) {   // đồng bộ Apps Script (mục Nâng cao) như khoản ghi nhanh
            JSONObject sr = new JSONObject();
            for (Map.Entry<String, Object> e : d.entrySet()) sr.put(e.getKey(), e.getValue());
            sr.put("id", id);
            Api.flush(c);
            Api.addRow(c, sr);
        }
        try { Tasks.await(t, 6, TimeUnit.SECONDS); } catch (Exception ignored) {}   // mất mạng: Firestore tự gửi sau
    }

    /** Lúc kết nối lại: đọc các thông báo ngân hàng còn trên máy (lỡ khi app bị tắt). */
    static void catchUp(Context c, StatusBarNotification[] arr) {
        if (arr == null || !on(c)) return;
        for (StatusBarNotification s : arr) onPosted(c, s);
    }
}
