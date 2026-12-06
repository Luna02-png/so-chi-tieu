package vn.sochitieu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Ghim lại thông báo ghi nhanh + bật lại bảng màn hình khoá sau khi khởi động lại máy hoặc cài bản cập nhật app (không cần mở app). */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        android.util.Log.i("SoChiTieuLock", "boot/cap nhat app: " + a);
        LockService.sync(context);
        QuickNotify.ensure(context);
    }
}
