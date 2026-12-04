package vn.sochitieu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;

import org.json.JSONArray;
import org.json.JSONObject;

/** Thông báo ghim trên màn hình khoá, có nút ghi nhanh và ô nhập số tiền. */
final class QuickNotify {
    static final String CH = "quick_add_lock";   // kênh mới: mức DEFAULT (không kêu) để hiện trên màn hình khoá
    static final String OLD_CH = "quick_add";
    static final int ID = 7;

    private QuickNotify() {}

    static void show(Context c, String status) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        try { nm.notify(ID, build(c, status)); } catch (SecurityException ignored) {}
    }

    static Notification build(Context c, String status) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        // Android 12+ ẩn thông báo "im lặng" (IMPORTANCE_LOW) trên màn hình khoá → dùng DEFAULT nhưng tắt âm thanh, rung
        try { nm.deleteNotificationChannel(OLD_CH); } catch (Exception ignored) {}
        NotificationChannel ch = new NotificationChannel(CH, "Ghi nhanh trên màn hình khoá", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setShowBadge(false);
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.enableLights(false);
        nm.createNotificationChannel(ch);

        if (status == null) status = Store.get(c, "status", "Chạm vào đây để ghi (không cần mở khoá), hoặc bấm nút ghi nhanh bên dưới");
        else Store.put(c, "status", status);

        // Chạm vào thông báo → bảng ghi nhanh hiện đè lên màn hình khoá (không cần mở khoá)
        PendingIntent openPi = PendingIntent.getActivity(c, 1, QuickAddActivity.intent(c), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Icon icon = Icon.createWithResource(c, R.drawable.ic_notif);

        Notification.Builder b = new Notification.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(0xFF1240E0)
                .setContentTitle("Sổ chi tiêu · chạm để ghi nhanh")
                .setContentText(status)
                .setStyle(new Notification.BigTextStyle().bigText(status))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_STATUS)
                .setContentIntent(openPi);

        JSONArray ps = Store.presets(c);
        for (int i = 0; i < Math.min(2, ps.length()); i++) {
            JSONObject o = ps.optJSONObject(i);
            if (o == null || o.optLong("amount") <= 0) continue;
            String label = o.optString("label", "Khoản chi") + " " + Store.shortMoney(o.optLong("amount"));
            Intent it = new Intent(c, QuickReceiver.class).setAction(QuickReceiver.ACT_PRESET).putExtra("i", i);
            PendingIntent pi = PendingIntent.getBroadcast(c, 10 + i, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.addAction(new Notification.Action.Builder(icon, label, pi).build());
        }

        b.addAction(new Notification.Action.Builder(icon, "Ghi khoản khác", openPi).build());

        return b.build();
    }

    static void cancel(Context c) {
        if (LockService.running) return; // thông báo của dịch vụ màn hình khoá, không gỡ được
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(ID);
    }
}
