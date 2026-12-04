package vn.sochitieu.testnoti;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

/** Màn hình mở ra khi chạm vào thông báo thử. */
public class Opened extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        TextView t = new TextView(this);
        t.setText("DA_MO_APP_THU");
        t.setTextSize(28);
        setContentView(t);
    }
}
