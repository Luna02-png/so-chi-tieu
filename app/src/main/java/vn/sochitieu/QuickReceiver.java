package vn.sochitieu;

import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import com.google.android.gms.tasks.Task;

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
    static final String ACT_REPOST = "vn.sochitieu.REPOST";   // thông báo ghim bị vuốt bỏ → ghim lại
    static final String KEY_TEXT = "txt";

    private static String trim(String s, int n) { return s == null ? "" : (s.length() > n ? s.substring(0, n) : s); }

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        final String action = intent.getAction();
        if (ACT_REPOST.equals(action)) {
            // Bị vuốt bỏ → ghim lại ngay; vài máy (HyperOS) bỏ qua lần ghim ngay lúc đang chạy hiệu ứng vuốt → thử lại sau 1,5 s và 5 s
            if (!QuickNotify.wanted(c)) return;
            android.util.Log.i("SoChiTieuLock", "thong bao ghim bi vuot bo -> ghim lai");
            QuickNotify.show(c, null);
            final PendingResult pr = goAsync();
            new Thread(() -> {
                try {
                    Thread.sleep(1500);
                    QuickNotify.ensure(c);
                    Thread.sleep(3500);
                    QuickNotify.ensure(c);
                } catch (Exception ignored) {
                } finally { pr.finish(); }
            }).start();
            return;
        }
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
                QuickAdd.Result r = QuickAdd.write(c, "thu".equals(row.optString("type")), row.optLong("amount"), row.optString("cat", "Khác"), row.optString("note", ""), false);
                String msg = r.message;
                QuickNotify.show(c, msg);
            } catch (Exception e) {
                QuickNotify.show(c, "Lỗi: " + e.getMessage());
            } finally {
                pr.finish();
            }
        }).start();
    }
}
