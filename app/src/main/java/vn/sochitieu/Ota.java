package vn.sochitieu;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Iterator;

/**
 * Tự cập nhật không cần cài lại APK:
 *  - Giao diện + chức năng (index.html, fb.js) tải từ nhánh "apk" của kho code (chỉ bản đã qua hết kiểm tra),
 *    kiểm tra SHA-256 rồi mới dùng; mở lỗi 2 lần liền thì tự quay về bản cũ.
 *  - Phần Android (màn hình khoá, quyền…) cần APK mới: báo có bản mới, bấm "Cập nhật" là tải + mở trình cài.
 */
final class Ota {
    static final String BASE = "https://raw.githubusercontent.com/Luna02-png/so-chi-tieu/apk/";
    private Ota() {}

    static File dir(Context c) { return new File(c.getFilesDir(), "web"); }

    static long nativeCode(Context c) {
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) { return 0; }
    }

    static String nativeName(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
    }

    /** Số bản giao diện đóng sẵn trong APK (CI ghi vào assets/web-version.json). */
    static int bundled(Context c) {
        try (InputStream in = c.getAssets().open("web-version.json")) {
            return new JSONObject(new String(readAll(in), "UTF-8")).optInt("web", 0);
        } catch (Exception e) { return 0; }
    }

    static int otaVer(Context c) {
        try { return Integer.parseInt(Store.get(c, "webVer", "0")); } catch (Exception e) { return 0; }
    }

    /** Bản giao diện đang dùng. */
    static int current(Context c) { return active(c) ? otaVer(c) : bundled(c); }

    static boolean active(Context c) {
        return otaVer(c) > bundled(c) && new File(dir(c), "index.html").isFile();
    }

    /** Gọi trước khi mở giao diện: bỏ bản tải về nếu cũ hơn bản trong APK; mở lỗi 2 lần liền thì quay về bản trong APK. */
    static void prepare(Context c) {
        int ov = otaVer(c);
        if (ov <= bundled(c)) { clear(c); return; }
        if (!"1".equals(Store.get(c, "webOk_" + ov, ""))) {
            int tries = 0;
            try { tries = Integer.parseInt(Store.get(c, "webTries", "0")); } catch (Exception ignored) {}
            tries++;
            Store.put(c, "webTries", String.valueOf(tries));
            if (tries > 2) { Store.put(c, "webBad", String.valueOf(ov)); clear(c); }
        }
    }

    /** Giao diện mở được bình thường. */
    static void markOk(Context c) {
        if (active(c)) Store.put(c, "webOk_" + otaVer(c), "1");
        Store.put(c, "webTries", "0");
    }

    static void clear(Context c) {
        deleteDir(dir(c));
        Store.put(c, "webVer", "0");
        Store.put(c, "webTries", "0");
    }

    static void deleteDir(File f) {
        if (f == null || !f.exists()) return;
        File[] ks = f.listFiles();
        if (ks != null) for (File k : ks) deleteDir(k);
        f.delete();
    }

    static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        int n;
        while ((n = in.read(b)) > 0) bo.write(b, 0, n);
        return bo.toByteArray();
    }

    static byte[] get(String url) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(10000);
        h.setReadTimeout(30000);
        h.setUseCaches(false);
        h.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) { return readAll(in); }
        } finally { h.disconnect(); }
    }

    static String sha256(byte[] b) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : d) sb.append(String.format("%02x", x));
        return sb.toString();
    }

    static JSONObject manifest() throws Exception {
        return new JSONObject(new String(get(BASE + "web/manifest.json?t=" + System.currentTimeMillis()), "UTF-8"));
    }

    /**
     * Kiểm tra + tải bản giao diện mới (nếu có). Trả về JSON:
     * { web: "ready"|"none"|"needApk", webVer, apk: {versionCode, versionName, notes} | null }
     */
    static JSONObject check(Context c) throws Exception {
        JSONObject m = manifest(), out = new JSONObject();
        android.util.Log.i("SoChiTieuOta", "manifest web=" + (m.optJSONObject("web") != null ? m.optJSONObject("web").optInt("version") : -1) + " current=" + current(c));
        JSONObject w = m.optJSONObject("web");
        out.put("web", "none");
        if (w != null) {
            int v = w.optInt("version", 0);
            boolean bad = String.valueOf(v).equals(Store.get(c, "webBad", ""));
            if (v > current(c) && !bad) {
                if (w.optLong("minNative", 0) > nativeCode(c)) out.put("web", "needApk");
                else { download(c, w); out.put("web", "ready"); out.put("webVer", v); android.util.Log.i("SoChiTieuOta", "downloaded web=" + v); }
            }
        }
        JSONObject a = m.optJSONObject("apk");
        if (a != null && a.optLong("versionCode", 0) > nativeCode(c)) out.put("apk", a);
        return out;
    }

    static void download(Context c, JSONObject w) throws Exception {
        File tmp = new File(c.getFilesDir(), "web-new");
        deleteDir(tmp);
        if (!tmp.mkdirs()) throw new Exception("Không tạo được thư mục tạm");
        JSONObject files = w.getJSONObject("files");
        for (Iterator<String> it = files.keys(); it.hasNext(); ) {
            String name = it.next();
            if (!name.matches("[A-Za-z0-9._-]+")) throw new Exception("Tên file lạ: " + name);
            byte[] b = get(BASE + "web/" + name + "?v=" + w.optInt("version"));
            if (!sha256(b).equalsIgnoreCase(files.getString(name))) throw new Exception("File " + name + " không khớp mã kiểm tra");
            try (FileOutputStream fo = new FileOutputStream(new File(tmp, name))) { fo.write(b); }
        }
        if (!new File(tmp, "index.html").isFile()) throw new Exception("Thiếu index.html");
        deleteDir(dir(c));
        if (!tmp.renameTo(dir(c))) throw new Exception("Không thay được bản giao diện");
        Store.put(c, "webVer", String.valueOf(w.optInt("version")));
        Store.put(c, "webTries", "0");
    }

    /** Tải APK mới về bộ nhớ đệm (kiểm tra SHA-256). */
    static File downloadApk(Context c, JSONObject a) throws Exception {
        byte[] b = get(BASE + "SoChiTieu.apk?v=" + a.optLong("versionCode"));
        String want = a.optString("sha256", "");
        if (!want.isEmpty() && !sha256(b).equalsIgnoreCase(want)) throw new Exception("File cài đặt không khớp mã kiểm tra");
        File d = new File(c.getCacheDir(), "upd");
        d.mkdirs();
        File f = new File(d, "SoChiTieu.apk");
        try (FileOutputStream fo = new FileOutputStream(f)) { fo.write(b); }
        return f;
    }
}
