package vn.sochitieu;

import android.app.Activity;
import android.content.ClipData;
import android.net.Uri;
import android.util.Base64;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;

import java.io.File;
import java.io.FileOutputStream;
import java.util.Collections;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.firebase.auth.GoogleAuthProvider;

import java.util.concurrent.Executor;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;

import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final int REQ_AUTH = 42;
    private static final String DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
    private WebView web;
    private String pendingAuthCb;
    private volatile org.json.JSONObject pendingApk;

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getBooleanExtra("quick", false)) startActivity(QuickAddActivity.intent(this));
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Kiểm tra tự động: bật bảng màn hình khoá (chỉ có tác dụng khi app đã được cấp quyền hiển thị)
        if (getIntent() != null && getIntent().hasExtra("lockOn")) {
            Store.put(this, "lockOn", getIntent().getBooleanExtra("lockOn", true) ? "1" : "0");
            LockService.sync(this);
        }
        // Mở thẳng bảng ghi nhanh (dùng khi kiểm tra tự động: am start ... --ez quick true)
        if (getIntent() != null && getIntent().getBooleanExtra("quick", false)) {
            startActivity(QuickAddActivity.intent(this));
            finish();
            return;
        }
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        // Giữ giao diện cũ (#70: chủ app thấy bản cũ dễ nhìn hơn): thanh trạng thái xanh cobalt như dải xanh trên cùng, chữ/biểu tượng trắng
        getWindow().setStatusBarColor(0xFF1240E0);
        getWindow().setNavigationBarColor(dark ? 0xFF0A0D18 : 0xFFFFFFFF);
        android.view.View dv = getWindow().getDecorView();
        dv.setSystemUiVisibility(dv.getSystemUiVisibility() & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        web = new WebView(this);
        web.setBackgroundColor(dark ? 0xFF0A0D18 : 0xFFFFFFFF);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        // Phục vụ giao diện qua https://appassets.androidplatform.net để Firebase (đăng nhập, lưu ngoại tuyến) chạy đúng
        // Giao diện: bản đã tải về (tự cập nhật) nếu mới hơn bản trong APK, không thì bản trong APK
        Ota.prepare(this);
        android.util.Log.i("SoChiTieuOta", "start bundled=" + Ota.bundled(this) + " active=" + Ota.active(this) + " current=" + Ota.current(this));
        final WebViewAssetLoader.PathHandler inApk = new WebViewAssetLoader.AssetsPathHandler(this);
        final java.io.File otaDir = Ota.dir(this);
        final WebViewAssetLoader.PathHandler fromOta = Ota.active(this) ? new WebViewAssetLoader.InternalStoragePathHandler(this, otaDir) : null;
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", path -> {
                    if (fromOta != null && new java.io.File(otaDir, path).isFile()) {
                        WebResourceResponse r = fromOta.handle(path);
                        if (r != null) return r;
                    }
                    return inApk.handle(path);
                }).build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        Fb.app(this);
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        LockService.sync(this);
        QuickNotify.ensure(this);
        askNotiPermOnce();
        if (web != null) web.evaluateJavascript("window.onResumeApp&&window.onResumeApp()", null);
    }

    @Override
    public void onBackPressed() {
        if (web != null) {
            web.evaluateJavascript("window.onBack?window.onBack():false", v -> {
                if (!"true".equals(v)) MainActivity.super.onBackPressed();
            });
        } else super.onBackPressed();
    }

    private void reply(String cb, String json) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.__cb(" + JSONObject.quote(cb) + "," + JSONObject.quote(json) + ")", null);
        });
    }

    private static String err(Exception e) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", false);
            o.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
            return o.toString();
        } catch (Exception x) {
            return "{\"ok\":false,\"error\":\"Lỗi\"}";
        }
    }

    final class Bridge {
        @JavascriptInterface
        public String getConfig() { return Store.config(MainActivity.this); }

        @JavascriptInterface
        public void setConfig(String json) {
            try {
                JSONObject o = new JSONObject(json);
                if (o.has("url")) Store.put(MainActivity.this, "url", o.optString("url").trim());
                if (o.has("key")) Store.put(MainActivity.this, "key", o.optString("key").trim());
                if (o.has("name")) Store.put(MainActivity.this, "name", o.optString("name").trim());
                if (o.has("method")) Store.put(MainActivity.this, "method", o.optString("method").trim());
                if (o.has("bookId")) Store.put(MainActivity.this, "bookId", o.optString("bookId").trim());
                if (o.has("bookName")) Store.put(MainActivity.this, "bookName", o.optString("bookName").trim());
                if (o.optJSONArray("catsOut") != null) Store.put(MainActivity.this, "catsOut", o.optJSONArray("catsOut").toString());
                if (o.optJSONArray("catsIn") != null) Store.put(MainActivity.this, "catsIn", o.optJSONArray("catsIn").toString());
                if (o.optJSONArray("methods") != null) Store.put(MainActivity.this, "methods", o.optJSONArray("methods").toString());
                if (o.optJSONArray("pockets") != null) Store.put(MainActivity.this, "pockets", o.optJSONArray("pockets").toString());   // #72 sổ tiết kiệm cho bảng ghi nhanh
                if (o.has("presets")) {
                    JSONArray ps = o.optJSONArray("presets");
                    if (ps != null) Store.put(MainActivity.this, "presets", ps.toString());
                }
                if (Store.notifyOn(MainActivity.this)) QuickNotify.show(getApplicationContext(), null);
            } catch (Exception ignored) {}
        }

        /** #65 bật/tắt tự ghi khoản từ tin nhắn ngân hàng; trả trạng thái (cần quyền Truy cập thông báo). */
        @JavascriptInterface
        public String setSmsAuto(boolean on) {
            SmsAuto.set(MainActivity.this, on);
            if (on) NotiListener.rebindIfNeeded(MainActivity.this);
            return Store.config(MainActivity.this);
        }

        /** #72 quét tin nhắn ngân hàng cũ (7 hoặc 30 ngày): chưa có quyền đọc tin nhắn → hỏi quyền rồi quét. */
        @JavascriptInterface
        public String scanSms(int days) {
            Store.put(MainActivity.this, "scanDays", String.valueOf(days));
            if (SmsAuto.canReadSms(MainActivity.this)) SmsAuto.scan(MainActivity.this, days);
            else {
                Store.put(MainActivity.this, "smsScan", "Cho phép app đọc tin nhắn (Allow) để quét…");
                runOnUiThread(() -> requestPermissions(new String[]{"android.permission.READ_SMS"}, 5));
            }
            return Store.config(MainActivity.this);
        }

        @JavascriptInterface
        public void setNotify(boolean on) {
            Store.put(MainActivity.this, "notify", on ? "1" : "0");
            runOnUiThread(() -> {
                if (on) {
                    if (Build.VERSION.SDK_INT >= 33
                            && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
                    }
                    QuickNotify.show(getApplicationContext(), null);
                } else {
                    QuickNotify.cancel(getApplicationContext());
                }
            });
        }

        /** Đăng nhập Google (Credential Manager) → trả idToken cho phần giao diện; đồng thời đăng nhập Firebase phía Android. */
        @JavascriptInterface
        public void googleSignIn(String ignored, String cb) {
            runOnUiThread(() -> {
                Executor main = r -> new Handler(Looper.getMainLooper()).post(r);
                GetSignInWithGoogleOption opt = new GetSignInWithGoogleOption.Builder(Fb.WEB_CLIENT_ID).build();
                GetCredentialRequest req = new GetCredentialRequest.Builder().addCredentialOption(opt).build();
                CredentialManager.create(MainActivity.this).getCredentialAsync(MainActivity.this, req, new CancellationSignal(), main,
                        new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                            @Override
                            public void onResult(GetCredentialResponse res) {
                                try {
                                    Credential c = res.getCredential();
                                    if (c instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                                        GoogleIdTokenCredential g = GoogleIdTokenCredential.createFrom(c.getData());
                                        String idToken = g.getIdToken();
                                        // Không đăng nhập Firebase phía Android ở đây: nếu chạy song song với phần giao diện,
                                        // lần đăng nhập ĐẦU TIÊN sẽ bị Firebase báo trùng (auth/duplicate-raw-id). Xem nativeSignIn().
                                        JSONObject o = new JSONObject();
                                        o.put("ok", true);
                                        o.put("idToken", idToken);
                                        reply(cb, o.toString());
                                    } else {
                                        reply(cb, err(new Exception("Không nhận được tài khoản Google")));
                                    }
                                } catch (Exception e) {
                                    reply(cb, err(e));
                                }
                            }

                            @Override
                            public void onError(GetCredentialException e) {
                                String m = e instanceof GetCredentialCancellationException ? "Bạn đã huỷ đăng nhập"
                                        : e instanceof NoCredentialException ? "Máy chưa có tài khoản Google. Vào Cài đặt điện thoại → Tài khoản để thêm, rồi thử lại."
                                        : "Chưa đăng nhập được: " + e.getMessage();
                                reply(cb, err(new Exception(m)));
                            }
                        });
            });
        }

        /** Gọi SAU khi phần giao diện đã đăng nhập xong: đăng nhập Firebase phía Android cho nút ghi nhanh trên màn hình khoá. */
        @JavascriptInterface
        public void nativeSignIn(String idToken, String cb) {
            runOnUiThread(() -> Fb.auth(MainActivity.this)
                    .signInWithCredential(GoogleAuthProvider.getCredential(idToken, null))
                    .addOnCompleteListener(t -> reply(cb, t.isSuccessful() ? "{\"ok\":true}"
                            : err(new Exception(t.getException() == null ? "Lỗi" : t.getException().getMessage())))));
        }

        @JavascriptInterface
        public void signOut(String ignored, String cb) {
            runOnUiThread(() -> {
                Fb.auth(MainActivity.this).signOut();
                Executor main = r -> new Handler(Looper.getMainLooper()).post(r);
                CredentialManager.create(MainActivity.this).clearCredentialStateAsync(new ClearCredentialStateRequest(), new CancellationSignal(), main,
                        new CredentialManagerCallback<Void, ClearCredentialException>() {
                            @Override public void onResult(Void v) { reply(cb, "{\"ok\":true}"); }
                            @Override public void onError(ClearCredentialException e) { reply(cb, "{\"ok\":true}"); }
                        });
                Store.put(MainActivity.this, "bookId", "");
                QuickNotify.cancel(getApplicationContext());
            });
        }

        /** Gửi một file (VD: Excel) qua bảng chia sẻ của Android: Zalo, Drive, Gmail… */
        @JavascriptInterface
        public void shareFile(String json, String cb) {
            try {
                JSONObject o = new JSONObject(json);
                String name = o.optString("name", "file").replaceAll("[^A-Za-z0-9._-]", "_");
                byte[] data = Base64.decode(o.getString("b64"), Base64.DEFAULT);
                File dir = new File(getCacheDir(), "exports");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Không tạo được thư mục tạm");
                File f = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(f)) { out.write(data); }
                Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent it = new Intent(Intent.ACTION_SEND).setType(o.optString("mime", "application/octet-stream"))
                        .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_SUBJECT, name)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                it.setClipData(ClipData.newRawUri(name, uri));
                runOnUiThread(() -> startActivity(Intent.createChooser(it, o.optString("title", "Gửi file"))));
                reply(cb, "{\"ok\":true}");
            } catch (Exception e) {
                reply(cb, err(e));
            }
        }

        /** Mở cài đặt thông báo ghi nhanh (để bật "hiện trên màn hình khoá" ở máy OPPO, Xiaomi, Samsung…). */
        @JavascriptInterface
        public void openNotifSettings() {
            runOnUiThread(() -> {
                try {
                    Intent it = new Intent(android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())
                            .putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, QuickNotify.CH);
                    startActivity(it);
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
                    } catch (Exception ignored) {}
                }
            });
        }

        /** Trạng thái bảng ghi nhanh màn hình khoá + các quyền (JSON). */
        @JavascriptInterface
        public String lockStatus() { return Perms.status(MainActivity.this).toString(); }

        /** Bật/tắt bảng ghi nhanh mỗi khi khoá máy. */
        @JavascriptInterface
        public String setLock(boolean on) {
            Store.put(MainActivity.this, "lockOn", on ? "1" : "0");
            LockService.sync(MainActivity.this);
            return Perms.status(MainActivity.this).toString();
        }

        /** Mở trang cấp quyền: overlay | miui | autostart | battery. */
        @JavascriptInterface
        public void openPerm(String which) { runOnUiThread(() -> Perms.open(MainActivity.this, which == null ? "" : which)); }

        /** Phiên bản app (Android) và giao diện. */
        @JavascriptInterface
        public String otaInfo() {
            try {
                return new org.json.JSONObject().put("native", Ota.nativeCode(MainActivity.this)).put("nativeName", Ota.nativeName(MainActivity.this))
                        .put("web", Ota.current(MainActivity.this)).put("ota", Ota.active(MainActivity.this)).toString();
            } catch (Exception e) { return "{}"; }
        }

        /** Giao diện đã mở được bình thường (để tự quay về bản cũ nếu bản mới lỗi). */
        @JavascriptInterface
        public void webOk() { Ota.markOk(MainActivity.this); }

        /** Kiểm tra + tải bản cập nhật giao diện; báo có APK mới. */
        @JavascriptInterface
        public void otaCheck(String arg, String cb) {
            new Thread(() -> {
                String res;
                try {
                    org.json.JSONObject r = Ota.check(MainActivity.this);
                    r.put("ok", true);
                    if (r.has("apk")) pendingApk = r.getJSONObject("apk");
                    res = r.toString();
                } catch (Exception e) {
                    res = "{\"ok\":false,\"error\":" + org.json.JSONObject.quote(String.valueOf(e.getMessage())) + "}";
                }
                reply(cb, res);
            }).start();
        }

        /** Mở lại giao diện để dùng bản vừa tải. */
        @JavascriptInterface
        public void reloadApp() { runOnUiThread(MainActivity.this::recreate); }

        /** Tải APK mới rồi mở trình cài đặt của Android. */
        @JavascriptInterface
        public void installApk(String arg, String cb) {
            new Thread(() -> {
                String res;
                try {
                    if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                        runOnUiThread(() -> {
                            try {
                                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                        android.net.Uri.parse("package:" + getPackageName())));
                            } catch (Exception ignored) {}
                        });
                        reply(cb, "{\"ok\":false,\"needPermission\":true}");
                        return;
                    }
                    org.json.JSONObject a = pendingApk != null ? pendingApk : Ota.manifest().optJSONObject("apk");
                    if (a == null || a.optLong("versionCode") <= Ota.nativeCode(MainActivity.this)) { reply(cb, "{\"ok\":false,\"error\":\"Đang dùng bản mới nhất\"}"); return; }
                    java.io.File f = Ota.downloadApk(MainActivity.this, a);
                    android.net.Uri u = androidx.core.content.FileProvider.getUriForFile(MainActivity.this, "vn.sochitieu.giadinh.files", f);
                    Intent it = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    runOnUiThread(() -> startActivity(it));
                    res = "{\"ok\":true}";
                } catch (Exception e) {
                    res = "{\"ok\":false,\"error\":" + org.json.JSONObject.quote(String.valueOf(e.getMessage())) + "}";
                }
                reply(cb, res);
            }).start();
        }

        /** Thử mở bảng ghi nhanh ngay trong app. */
        @JavascriptInterface
        public void openQuickAdd() { runOnUiThread(() -> startActivity(QuickAddActivity.intent(MainActivity.this))); }

        /** Mở link (VD: file Google Sheet) bằng app Google Sheets hoặc trình duyệt. */
        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null || !url.startsWith("https://")) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
            });
        }

        /** Xin quyền drive.file (chỉ các file do app tạo). mode = "silent": không hiện hộp thoại, báo needUi nếu cần. */
        @JavascriptInterface
        public void googleAuthorize(String mode, String cb) {
            runOnUiThread(() -> {
                AuthorizationRequest req = AuthorizationRequest.builder()
                        .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_FILE))).build();
                Identity.getAuthorizationClient(MainActivity.this).authorize(req)
                        .addOnSuccessListener(res -> {
                            if (res.hasResolution()) {
                                if ("silent".equals(mode) || res.getPendingIntent() == null) {
                                    reply(cb, "{\"ok\":false,\"needUi\":true}");
                                    return;
                                }
                                try {
                                    pendingAuthCb = cb;
                                    startIntentSenderForResult(res.getPendingIntent().getIntentSender(), REQ_AUTH, null, 0, 0, 0);
                                } catch (Exception e) {
                                    pendingAuthCb = null;
                                    reply(cb, err(e));
                                }
                            } else {
                                replyToken(cb, res);
                            }
                        })
                        .addOnFailureListener(e -> reply(cb, err(new Exception("Chưa xin được quyền Google Drive: " + e.getMessage()))));
            });
        }

        /** Đọc chữ trong bộ nhớ tạm (tin nhắn cài đặt sao chép từ Zalo). */
        @JavascriptInterface
        public String readClipboard() {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                ClipData cd = cm == null ? null : cm.getPrimaryClip();
                if (cd == null || cd.getItemCount() == 0) return "";
                CharSequence t = cd.getItemAt(0).coerceToText(MainActivity.this);
                return t == null ? "" : t.toString();
            } catch (Exception e) {
                return "";
            }
        }

        /** Mở bảng chia sẻ của Android (Zalo, Messenger, SMS…). */
        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> {
                Intent it = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(it, "Gửi cài đặt cho người nhà"));
            });
        }

        @JavascriptInterface
        public void call(String payload, String cb) {
            new Thread(() -> {
                try { reply(cb, Api.call(getApplicationContext(), new JSONObject(payload)).toString()); }
                catch (Exception e) { reply(cb, err(e)); }
            }).start();
        }

        @JavascriptInterface
        public void add(String rowJson, String cb) {
            new Thread(() -> {
                try { reply(cb, Api.addRow(getApplicationContext(), new JSONObject(rowJson)).toString()); }
                catch (Exception e) { reply(cb, err(e)); }
            }).start();
        }

        @JavascriptInterface
        public void flush(String cb) {
            new Thread(() -> {
                int left = Api.flush(getApplicationContext());
                reply(cb, "{\"ok\":true,\"left\":" + left + "}");
            }).start();
        }
    }

    private void replyToken(String cb, AuthorizationResult res) {
        try {
            String tok = res.getAccessToken();
            if (tok == null || tok.isEmpty()) { reply(cb, err(new Exception("Google không trả quyền truy cập"))); return; }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("accessToken", tok);
            reply(cb, o.toString());
        } catch (Exception e) {
            reply(cb, err(e));
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_AUTH || pendingAuthCb == null) return;
        String cb = pendingAuthCb;
        pendingAuthCb = null;
        if (resultCode != RESULT_OK) { reply(cb, err(new Exception("Bạn chưa cho phép app tạo file trong Google Drive"))); return; }
        try {
            replyToken(cb, Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data));
        } catch (Exception e) {
            reply(cb, err(new Exception("Chưa xin được quyền Google Drive: " + e.getMessage())));
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 5) {   // #72 quyền đọc tin nhắn để quét tin ngân hàng cũ
            int days = 30;
            try { days = Integer.parseInt(Store.get(this, "scanDays", "30")); } catch (Exception ignored) {}
            if (SmsAuto.canReadSms(this)) SmsAuto.scan(this, days);
            else Store.put(this, "smsScan", "Chưa cho phép đọc tin nhắn nên chưa quét được. Bấm Quét lại và chọn Allow.");
            if (web != null) web.evaluateJavascript("window.onResumeApp&&window.onResumeApp()", null);
            return;
        }
        if (Store.notifyOn(this)) QuickNotify.show(getApplicationContext(), null);
    }

    /** Thông báo ghim cần quyền "Thông báo" (Android 13+): chưa có thì hỏi một lần; từ chối thì Cài đặt › Ghi nhanh có nút bật lại. */
    private void askNotiPermOnce() {
        if (Build.VERSION.SDK_INT < 33 || !QuickNotify.wanted(this)) return;
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED) return;
        if ("1".equals(Store.get(this, "askedNoti", "0"))) return;
        Store.put(this, "askedNoti", "1");
        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 2);
    }
}
