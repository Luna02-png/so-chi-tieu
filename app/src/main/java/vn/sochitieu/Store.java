package vn.sochitieu;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Lưu cấu hình và hàng đợi các khoản chưa gửi được (khi mất mạng). */
final class Store {
    static final Object LOCK = new Object();
    static final String DEFAULT_PRESETS =
            "[{\"label\":\"Ăn sáng\",\"amount\":30000,\"cat\":\"Ăn uống\"},{\"label\":\"Đổ xăng\",\"amount\":50000,\"cat\":\"Đi lại\"}]";

    private Store() {}

    static SharedPreferences sp(Context c) {
        return c.getSharedPreferences("so_chi_tieu", Context.MODE_PRIVATE);
    }

    static String get(Context c, String k, String d) { return sp(c).getString(k, d); }

    static void put(Context c, String k, String v) { sp(c).edit().putString(k, v).commit(); }

    /** Bảng ghi nhanh tự hiện mỗi khi khoá máy (mặc định bật, chỉ chạy khi đã có quyền). */
    static boolean lockOn(Context c) { return "1".equals(get(c, "lockOn", "1")); }
    /** Thông báo ghim "Sổ chi tiêu · Chạm để ghi nhanh": mặc định BẬT (luôn ghim), chỉ tắt khi người dùng tự tắt trong Cài đặt. */
    static boolean notifyOn(Context c) { return "1".equals(get(c, "notify", "1")); }

    static JSONArray presets(Context c) {
        try { return new JSONArray(get(c, "presets", DEFAULT_PRESETS)); }
        catch (JSONException e) {
            try { return new JSONArray(DEFAULT_PRESETS); } catch (JSONException x) { return new JSONArray(); }
        }
    }

    static java.util.List<String> list(Context c, String k) {
        java.util.List<String> out = new java.util.ArrayList<>();
        try {
            JSONArray a = new JSONArray(get(c, k, "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.optString(i));
        } catch (JSONException ignored) {}
        return out;
    }

    static JSONArray queue(Context c) {
        synchronized (LOCK) {
            try { return new JSONArray(get(c, "queue", "[]")); } catch (JSONException e) { return new JSONArray(); }
        }
    }

    static void enqueue(Context c, JSONObject row) {
        synchronized (LOCK) {
            JSONArray q = queue(c);
            q.put(row);
            put(c, "queue", q.toString());
        }
    }

    static void setQueue(Context c, JSONArray q) {
        synchronized (LOCK) { put(c, "queue", q.toString()); }
    }

    static String config(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("url", get(c, "url", ""));
            o.put("key", get(c, "key", ""));
            o.put("name", get(c, "name", ""));
            o.put("method", get(c, "method", "Tiền mặt"));
            o.put("notify", notifyOn(c));
            o.put("presets", presets(c));
            o.put("queue", queue(c).length());
            o.put("smsAuto", SmsAuto.on(c));                     // #65 tự ghi từ tin nhắn ngân hàng
            o.put("smsLast", get(c, "smsLast", ""));
            o.put("noti", NotiListener.enabled(c));
            o.put("smsScan", get(c, "smsScan", ""));             // #72 kết quả quét tin nhắn cũ
            o.put("smsPerm", SmsAuto.canReadSms(c));
            o.put("scan", true);
        } catch (JSONException ignored) {}
        return o.toString();
    }

    static String today() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()); }

    static String hhmm() { return new SimpleDateFormat("HH:mm", Locale.US).format(new Date()); }

    static String newId() {
        return "t" + Long.toString(System.currentTimeMillis(), 36) + Integer.toString((int) (Math.random() * 1679616), 36);
    }

    static String vnd(long n) {
        return String.format(Locale.GERMANY, "%,d", n) + " ₫";
    }

    static String shortMoney(long n) {
        if (n >= 1_000_000) {
            double v = n / 1_000_000.0;
            String s = (v == Math.floor(v)) ? String.valueOf((long) v) : String.format(Locale.US, "%.1f", v).replace('.', ',');
            return s + "tr";
        }
        if (n >= 1000) return (n / 1000) + "k";
        return String.valueOf(n);
    }
}
