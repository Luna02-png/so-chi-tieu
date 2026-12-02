package vn.sochitieu;

import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import org.json.JSONArray;
import org.json.JSONObject;

/** Xử lý bấm nút trên thông báo (kể cả khi máy đang khoá). */
public class QuickReceiver extends BroadcastReceiver {
    static final String ACT_PRESET = "vn.sochitieu.PRESET";
    static final String ACT_REPLY = "vn.sochitieu.REPLY";
    static final String KEY_TEXT = "txt";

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
                if (Store.get(c, "url", "").isEmpty()) {
                    QuickNotify.show(c, "Mở app để kết nối Google Sheet trước đã");
                    return;
                }
                row.put("id", Store.newId());
                row.put("date", Store.today());
                row.put("who", Store.get(c, "name", ""));
                if (!row.has("method")) row.put("method", Store.get(c, "method", "Tiền mặt"));

                Api.flush(c);
                JSONObject r = Api.addRow(c, row);
                long amt = row.optLong("amount");
                String sign = "thu".equals(row.optString("type")) ? "+" : "−";
                String msg;
                if (r.optBoolean("queued")) {
                    msg = "Mất mạng: đã giữ " + label + " " + sign + Store.vnd(amt) + ". Có mạng sẽ tự gửi (" + Store.queue(c).length() + " khoản chờ).";
                } else if (r.optBoolean("ok")) {
                    msg = "✓ " + Store.hhmm() + " đã ghi " + label + " " + sign + Store.vnd(amt) + " (" + row.optString("cat") + ")";
                } else {
                    msg = "Lỗi: " + r.optString("error", "không ghi được");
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
