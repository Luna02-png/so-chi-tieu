package vn.sochitieu;

import android.content.Context;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.firestore.FirebaseFirestore;

/** Firebase phía Android (dùng cho nút ghi nhanh trên màn hình khoá). Cấu hình này công khai theo thiết kế của Firebase;
 *  dữ liệu được bảo vệ bằng luật bảo mật Firestore (chỉ thành viên của sổ mới đọc/ghi). */
final class Fb {
    static final String WEB_CLIENT_ID = "358561627164-6g07evqvb3oervgdari3pcvjb56ju8ru.apps.googleusercontent.com";

    private Fb() {}

    static synchronized FirebaseApp app(Context c) {
        if (!FirebaseApp.getApps(c).isEmpty()) return FirebaseApp.getInstance();
        FirebaseOptions o = new FirebaseOptions.Builder()
                .setApiKey("AIzaSyAfPfpBgCIMwTG3Envbi6YoYxeZYc7CuAg")
                .setApplicationId("1:358561627164:android:f723f4267c85c352bff3d9")
                .setProjectId("so-chi-tieu-eb0c0")
                .setStorageBucket("so-chi-tieu-eb0c0.firebasestorage.app")
                .setGcmSenderId("358561627164")
                .build();
        return FirebaseApp.initializeApp(c.getApplicationContext(), o);
    }

    static FirebaseAuth auth(Context c) { return FirebaseAuth.getInstance(app(c)); }

    static FirebaseFirestore db(Context c) { return FirebaseFirestore.getInstance(app(c)); }
}
