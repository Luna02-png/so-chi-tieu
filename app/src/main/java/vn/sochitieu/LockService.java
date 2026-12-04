package vn.sochitieu;

import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

/**
 * Chạy nền nhẹ: mỗi lần tắt màn hình thì đặt sẵn bảng "GHI NHANH CHI TIÊU" lên trên màn hình khoá,
 * bật màn hình lên là thấy ngay (giống app khoá màn hình). Cần quyền "Hiển thị trên ứng dụng khác".
 */
public class LockService extends Service {
    static volatile boolean running = false;
    private BroadcastReceiver rx;
    private final Handler h = new Handler(Looper.getMainLooper());

    /** Bật/tắt dịch vụ theo cài đặt + quyền. */
    static void sync(Context c) {
        Context app = c.getApplicationContext();
        Intent it = new Intent(app, LockService.class);
        if (Store.lockOn(app) && Perms.overlay(app)) {
            try {
                if (Build.VERSION.SDK_INT >= 26) app.startForegroundService(it); else app.startService(it);
            } catch (Exception ignored) {}
        } else {
            try { app.stopService(it); } catch (Exception ignored) {}
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(QuickNotify.ID, QuickNotify.build(this, null), 0x40000000 /* ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE */);
            else startForeground(QuickNotify.ID, QuickNotify.build(this, null));
        } catch (Exception e) {
            stopSelf();
            return;
        }
        rx = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                String a = i.getAction();
                if (Intent.ACTION_SCREEN_OFF.equals(a)) show(true);
                else if (Intent.ACTION_SCREEN_ON.equals(a)) h.postDelayed(() -> show(false), 350);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        registerReceiver(rx, f);
    }

    private boolean inCall() {
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (am == null) return false;
        int m = am.getMode();
        return m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION || m == AudioManager.MODE_RINGTONE;
    }

    private void show(boolean screenOff) {
        if (!Store.lockOn(this) || !Perms.overlay(this) || inCall()) return;
        if (!screenOff && (QuickAddActivity.shown || !QuickAddActivity.locked(this))) return;
        try { startActivity(QuickAddActivity.lockIntent(this)); } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!Store.lockOn(this) || !Perms.overlay(this)) { stopSelf(); return START_NOT_STICKY; }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (rx != null) try { unregisterReceiver(rx); } catch (Exception ignored) {}
        h.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
