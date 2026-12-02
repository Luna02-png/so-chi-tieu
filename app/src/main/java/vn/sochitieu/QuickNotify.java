package vn.sochitieu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;

import org.json.JSONArray;
import org.json.JSONObject;

/** Thông báo ghim trên màn hình khoá, có nút ghi nhanh và ô nhập số tiền. */
final class QuickNotify {
    static final String CH = "quick_add";
    static final int ID = 7;
    private static final int FLAG_MUTABLE = 0x02000000; // PendingIntent.FLAG_MUTABLE (Android 12+)

    private QuickNotify() {}

    static void show(Context c, String status) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CH, "Ghi nhanh trên màn hình khoá", NotificationManager.IMPORTANCE_LOW);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);

        if (status == null) status = Store.get(c, "status", "Chạm nút bên dưới để ghi nhanh, không cần mở app");
        else Store.put(c, "status", status);

        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Icon icon = Icon.createWithResource(c, R.drawable.ic_notif);

        Notification.Builder b = new Notification.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(0xFF1240E0)
                .setContentTitle("Sổ chi tiêu · ghi nhanh")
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

        RemoteInput ri = new RemoteInput.Builder(QuickReceiver.KEY_TEXT)
                .setLabel("VD: 45k ăn trưa · 1tr2 tiền điện · +15tr lương")
                .build();
        Intent rIt = new Intent(c, QuickReceiver.class).setAction(QuickReceiver.ACT_REPLY);
        PendingIntent rPi = PendingIntent.getBroadcast(c, 20, rIt, PendingIntent.FLAG_UPDATE_CURRENT | FLAG_MUTABLE);
        b.addAction(new Notification.Action.Builder(icon, "Nhập khoản khác", rPi).addRemoteInput(ri).build());

        try { nm.notify(ID, b.build()); } catch (SecurityException ignored) {}
    }

    static void cancel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(ID);
    }
}
