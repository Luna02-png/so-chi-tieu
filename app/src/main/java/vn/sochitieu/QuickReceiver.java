package vn.sochitieu;

import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseUser;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Xử lý bấm nút trên thông báo (kể cả khi máy đang khoá). */
public class QuickReceiver extends BroadcastReceiver {
    static final String ACT_PRESET = "vn.sochitieu.PRESET";
    static final String ACT_REPLY = "vn.sochitieu.REPLY";
    static final String KEY_TEXT = "txt";

    private static String trim(String s, int n) { return s == null ? "" : (s.length() > n ? s.substring(0, n) : s); }

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        final String action = intent.getAction();
        final int idx = intent.getIntExtra("i", 0);
        CharSequence typed = null;
        if (ACT_REPLY.equals(action)) {
            Bundle res = RemoteInput.getResultsFromIntent(intent);
            if (res != null) typed = res.getCharSequence(KEY_TEXT);
        }
        final CharSequence text = typed;
        QuickNotify.show(c, "Đang ghi…");
        final PendingResult pr = goAsync();
        new Thread(() -> {
            try {
                JSONObject row;
                String label;
                if (ACT_PRESET.equals(action)) {
                    JSONArray ps = Store.presets(c);
                    JSONObject o = ps.optJSONObject(idx);
                    if (o == null) { QuickNotify.show(c, "Nút ghi nhanh chưa được cài"); return; }
                    row = new JSONObject();
                    row.put("type", "chi");
                    row.put("amount", o.optLong("amount"));
                    row.put("cat", o.optString("cat", "Khác"));
                    row.put("note", o.optString("label", ""));
                    label = o.optString("label", "Khoản chi");
                } else {
                    row = Parse.parse(text, Store.list(c, "catsOut"), Store.list(c, "catsIn"));
                    if (row == null) {
                        QuickNotify.show(c, "Chưa hiểu số tiền trong \"" + (text == null ? "" : text) + "\". Thử lại kiểu: 45k ăn trưa");
                        return;
                    }
                    label = row.optString("note");
                    if (label.isEmpty()) label = row.optString("cat");
                }
                FirebaseUser u = Fb.auth(c).getCurrentUser();
                String bookId = Store.get(c, "bookId", "");
                if (u == null || bookId.isEmpty()) {
                    QuickNotify.show(c, "Mở app và đăng nhập Google trước đã");
                    return;
                }
                String id = Store.newId();
                String date = Store.today();
                Map<String, Object> d = new HashMap<>();
                d.put("type", "thu".equals(row.optString("type")) ? "thu" : "chi");
                d.put("amount", row.optLong("amount"));
                d.put("cat", trim(row.optString("cat", "Khác"), 60));
                d.put("note", trim(row.optString("note", ""), 300));
                d.put("who", trim(Store.get(c, "name", ""), 60));
                d.put("method", trim(Store.get(c, "method", "Tiền mặt"), 40));
                d.put("date", date);
                d.put("month", date.substring(0, 7));
                d.put("by", u.getUid());
                String now = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US) {{ setTimeZone(java.util.TimeZone.getTimeZone("UTC")); }}.format(new java.util.Date());
                d.put("at", now);
                d.put("updatedAt", now);
                Task<Void> t = Fb.db(c).collection("books").document(bookId).collection("tx").document(id).set(d);

                // Đồng bộ thêm sang Google Sheet nếu sổ đang bật (mất mạng thì tự xếp hàng gửi sau)
                if (!Store.get(c, "url", "").isEmpty()) {
                    JSONObject sr = new JSONObject();
                    for (Map.Entry<String, Object> e : d.entrySet()) sr.put(e.getKey(), e.getValue());
                    sr.put("id", id);
                    Api.flush(c);
                    Api.addRow(c, sr);
                }

                long amt = row.optLong("amount");
                String sign = "thu".equals(row.optString("type")) ? "+" : "−";
                String what = label + " " + sign + Store.vnd(amt) + " (" + d.get("cat") + ")";
                String msg;
                try {
                    Tasks.await(t, 8, TimeUnit.SECONDS);
                    msg = "✓ " + Store.hhmm() + " đã ghi " + what;
                } catch (TimeoutException te) {
                    msg = "✓ " + Store.hhmm() + " đã ghi " + what + ". Đang chờ mạng để gửi lên.";
                } catch (Exception ex) {
                    msg = "Không ghi được: " + ex.getMessage();
                }
                QuickNotify.show(c, msg);
            } catch (Exception e) {
                QuickNotify.show(c, "Lỗi: " + e.getMessage());
            } finally {
                pr.finish();
            }
        }).start();
    }
}
