package vn.sochitieu;

import android.app.Activity;
import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;

import org.json.JSONObject;

/** Các quyền cần cho bảng ghi nhanh trên màn hình khoá (có xử lý riêng cho Xiaomi/Redmi/POCO). */
final class Perms {
    private Perms() {}
    // Quyền riêng của MIUI/HyperOS (AppOps nội bộ của Xiaomi)
    static final int MIUI_SHOW_WHEN_LOCKED = 10020;
    static final int MIUI_BG_START_ACTIVITY = 10021;

    static boolean overlay(Context c) { return Settings.canDrawOverlays(c); }

    static boolean xiaomi() {
        String m = (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase();
        return m.contains("xiaomi") || m.contains("redmi") || m.contains("poco");
    }

    /** 1 = đã cho phép, 0 = chưa, -1 = không đọc được. */
    static int miuiOp(Context c, int op) {
        if (!xiaomi()) return -1;
        try {
            AppOpsManager ao = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
            Object r = AppOpsManager.class.getMethod("checkOpNoThrow", int.class, int.class, String.class)
                    .invoke(ao, op, Process.myUid(), c.getPackageName());
            return ((Integer) r) == AppOpsManager.MODE_ALLOWED ? 1 : 0;
        } catch (Throwable t) {
            return -1;
        }
    }

    static JSONObject status(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("on", Store.lockOn(c));
            o.put("overlay", overlay(c));
            o.put("xiaomi", xiaomi());
            o.put("lockShow", miuiOp(c, MIUI_SHOW_WHEN_LOCKED));
            o.put("bgStart", miuiOp(c, MIUI_BG_START_ACTIVITY));
            o.put("running", LockService.running);
            o.put("noti", NotiListener.enabled(c));
            o.put("brand", Build.BRAND);
            // Thông báo ghim "Sổ chi tiêu · Chạm để ghi nhanh"
            android.app.NotificationManager nm = c.getSystemService(android.app.NotificationManager.class);
            boolean post = nm != null && nm.areNotificationsEnabled();
            android.app.NotificationChannel ch = nm == null ? null : nm.getNotificationChannel(QuickNotify.CH);
            o.put("pinOn", Store.notifyOn(c));
            o.put("pinPost", post);                                                         // quyền Thông báo của app
            o.put("pinChan", ch == null || ch.getImportance() != android.app.NotificationManager.IMPORTANCE_NONE); // kênh "Ghi nhanh…" không bị tắt
            o.put("pinShown", QuickNotify.active(c));                                     // đang nằm trên thanh thông báo
        } catch (Exception ignored) {}
        return o;
    }

    private static boolean tryStart(Activity a, Intent it) {
        try { a.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (Exception e) { return false; }
    }

    static void open(Activity a, String which) {
        String pkg = a.getPackageName();
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
        switch (which) {
            case "overlay":
                if (!tryStart(a, new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + pkg)))) tryStart(a, details);
                break;
            case "miui": // "Hiển thị trên màn hình khoá" + "Mở cửa sổ mới khi chạy nền"
                if (tryStart(a, new Intent("miui.intent.action.APP_PERM_EDITOR")
                        .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
                        .putExtra("extra_pkgname", pkg))) break;
                if (tryStart(a, new Intent("miui.intent.action.APP_PERM_EDITOR")
                        .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.AppPermissionsEditorActivity")
                        .putExtra("extra_pkgname", pkg))) break;
                tryStart(a, details);
                break;
            case "noti": // Truy cập thông báo (để hiện thông báo ở nửa dưới bảng ghi nhanh)
                if (Build.VERSION.SDK_INT >= 30 && tryStart(a, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new android.content.ComponentName(a, NotiListener.class).flattenToString()))) break;
                if (tryStart(a, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))) break;
                tryStart(a, details);
                break;
            case "notif": // quyền Thông báo của app (để hiện thông báo ghim)
                if (tryStart(a, new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg))) break;
                tryStart(a, details);
                break;
            case "details":
                tryStart(a, details);
                break;
            case "autostart":
                if (tryStart(a, new Intent().setClassName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"))) break;
                tryStart(a, details);
                break;
            default: // pin, thông tin app
                tryStart(a, details);
        }
    }
}
