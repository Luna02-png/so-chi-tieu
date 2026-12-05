package vn.sochitieu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

/** Thông báo ghim "Sổ chi tiêu · Chạm để ghi nhanh" trên màn hình khoá (chạm → bảng ghi nhanh). */
final class QuickNotify {
    static final String CH = "quick_add_lock";   // kênh mới: mức DEFAULT (không kêu) để hiện trên màn hình khoá
    static final String OLD_CH = "quick_add";
    static final int ID = 7;

    private QuickNotify() {}

    /** status: không còn hiện lên thông báo (từ 2.9.3 thông báo chỉ ghi "Sổ chi tiêu · Chạm để ghi nhanh"), giữ tham số cho chỗ gọi cũ. */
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

        // Chạm vào thông báo → bảng ghi nhanh hiện đè lên màn hình khoá (không cần mở khoá)
        PendingIntent openPi = PendingIntent.getActivity(c, 1, QuickAddActivity.intent(c), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // Android 14+ cho người dùng vuốt bỏ cả thông báo ghim → bị vuốt bỏ thì tự ghim lại (luôn cố định)
        PendingIntent repostPi = PendingIntent.getBroadcast(c, 20, new Intent(c, QuickReceiver.class).setAction(QuickReceiver.ACT_REPOST),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // Gọn: chỉ "Sổ chi tiêu · Chạm để ghi nhanh" — không hiện số tiền vừa ghi, không có nút số tiền cố định
        return new Notification.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(0xFF1240E0)
                .setContentTitle("Sổ chi tiêu")
                .setContentText("Chạm để ghi nhanh")
                .setOngoing(true)
                .setAutoCancel(false)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_STATUS)
                .setContentIntent(openPi)
                .setDeleteIntent(repostPi)
                .build();
    }

    static void cancel(Context c) {
        if (LockService.running) return; // thông báo của dịch vụ màn hình khoá, không gỡ được
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(ID);
    }
}
