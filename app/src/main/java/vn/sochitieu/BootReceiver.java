package vn.sochitieu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Bật lại thông báo ghi nhanh sau khi khởi động lại điện thoại. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        if (Store.notifyOn(context)) QuickNotify.show(context.getApplicationContext(), null);
        LockService.sync(context);
    }
}
