package vn.sochitieu;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Đọc thông báo đang có trên máy để hiện ở nửa dưới bảng ghi nhanh trên màn hình khoá
 * (bảng che màn hình khoá của máy nên phải tự hiện lại). Cần quyền "Truy cập thông báo".
 * Tôn trọng cài đặt màn hình khoá của máy: tắt thông báo trên màn hình khoá → không hiện; ẩn nội dung nhạy cảm → chỉ hiện bản công khai.
 */
public class NotiListener extends NotificationListenerService {
    static volatile NotiListener inst;
    static volatile Runnable onChange;

    @Override public void onListenerConnected() { inst = this; fire(); }
    @Override public void onListenerDisconnected() { inst = null; fire(); }
    @Override public void onNotificationPosted(StatusBarNotification s) { fire(); }
    @Override public void onNotificationRemoved(StatusBarNotification s) { fire(); }

    static void fire() {
        Runnable r = onChange;
        if (r != null) new Handler(Looper.getMainLooper()).post(r);
    }

    static boolean enabled(Context c) {
        if (inst != null) return true;
        try { if (androidx.core.app.NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.getPackageName())) return true; } catch (Exception ignored) {}
        try {
            String s = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
            return s != null && s.contains(new ComponentName(c, NotiListener.class).flattenToString());
        } catch (Exception e) { return false; }
    }

    /** Đã cho quyền mà máy (Xiaomi…) ngắt kết nối → xin nối lại. */
    static void rebindIfNeeded(Context c) {
        if (inst == null && enabled(c)) {
            try { requestRebind(new ComponentName(c, NotiListener.class)); } catch (Exception ignored) {}
        }
    }

    /** 0 = không hiện thông báo trên màn hình khoá; 1 = chỉ bản công khai; 2 = đầy đủ. */
    static int lockMode(Context c) {
        try {
            if (Settings.Secure.getInt(c.getContentResolver(), "lock_screen_show_notifications", 1) == 0) return 0;
            if (Settings.Secure.getInt(c.getContentResolver(), "lock_screen_allow_private_notifications", 1) == 0) return 1;
        } catch (Exception ignored) {}
        return 2;
    }

    static List<StatusBarNotification> list(Context c) {
        NotiListener l = inst;
        if (l == null) return Collections.emptyList();
        StatusBarNotification[] arr;
        try { arr = l.getActiveNotifications(); } catch (Exception e) { return Collections.emptyList(); }
        if (arr == null) return Collections.emptyList();
        Set<String> groupsWithChildren = new HashSet<>();
        for (StatusBarNotification s : arr)
            if ((s.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) == 0 && s.getNotification().getGroup() != null)
                groupsWithChildren.add(s.getPackageName() + "|" + s.getNotification().getGroup());
        List<StatusBarNotification> out = new ArrayList<>();
        for (StatusBarNotification s : arr) {
            Notification n = s.getNotification();
            if (s.getPackageName().equals(c.getPackageName())) continue;           // bỏ thông báo của chính app
            if (n.visibility == Notification.VISIBILITY_SECRET) continue;          // app yêu cầu không hiện trên màn hình khoá
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 && groupsWithChildren.contains(s.getPackageName() + "|" + n.getGroup())) continue;
            CharSequence t = n.extras.getCharSequence(Notification.EXTRA_TITLE), x = n.extras.getCharSequence(Notification.EXTRA_TEXT);
            if ((t == null || t.length() == 0) && (x == null || x.length() == 0)) continue;
            out.add(s);
        }
        Collections.sort(out, (a, b) -> Long.compare(b.getPostTime(), a.getPostTime()));
        return out;
    }

    static void dismiss(String key) {
        NotiListener l = inst;
        if (l != null) try { l.cancelNotification(key); } catch (Exception ignored) {}
    }
}
