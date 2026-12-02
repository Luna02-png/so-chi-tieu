package vn.sochitieu;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        getWindow().setStatusBarColor(0xFF1240E0);
        getWindow().setNavigationBarColor(dark ? 0xFF0A0D18 : 0xFFFFFFFF);
        web = new WebView(this);
        web.setBackgroundColor(dark ? 0xFF0A0D18 : 0xFFFFFFFF);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (Store.notifyOn(this)) QuickNotify.show(getApplicationContext(), null);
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
                if (o.optJSONArray("catsOut") != null) Store.put(MainActivity.this, "catsOut", o.optJSONArray("catsOut").toString());
                if (o.optJSONArray("catsIn") != null) Store.put(MainActivity.this, "catsIn", o.optJSONArray("catsIn").toString());
                if (o.has("presets")) {
                    JSONArray ps = o.optJSONArray("presets");
                    if (ps != null) Store.put(MainActivity.this, "presets", ps.toString());
                }
                if (Store.notifyOn(MainActivity.this)) QuickNotify.show(getApplicationContext(), null);
            } catch (Exception ignored) {}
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

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (Store.notifyOn(this)) QuickNotify.show(getApplicationContext(), null);
    }
}
