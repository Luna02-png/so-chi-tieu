package vn.sochitieu.testnoti;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Bundle;

/** Đăng 1 thông báo "MoAppThu / BamDeMoAppThu"; chạm vào thông báo thì mở màn hình Opened của app này. */
public class Post extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("thu", "Thu", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent pi = PendingIntent.getActivity(this, 1, new Intent(this, Opened.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, "thu")
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("MoAppThu")
                .setContentText("BamDeMoAppThu")
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .build();
        nm.notify(1, n);
        finish();
    }
}
