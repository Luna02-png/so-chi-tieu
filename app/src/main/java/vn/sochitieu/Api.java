package vn.sochitieu;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

/** Gọi máy chủ Apps Script trên Google Sheets. */
final class Api {
    private Api() {}

    /** Lỗi mạng: khoản chi sẽ được giữ lại và gửi sau. */
    static final class NetError extends IOException {
        NetError(String m) { super(m); }
    }

    static JSONObject call(Context c, JSONObject p) throws IOException, JSONException {
        String base = p.has("_url") ? String.valueOf(p.remove("_url")) : Store.get(c, "url", "");
        if (!p.has("key")) p.put("key", Store.get(c, "key", ""));
        base = base.trim();
        if (!base.startsWith("https://")) throw new IOException("Chưa có link máy chủ (Apps Script)");
        String url = base + (base.contains("?") ? "&" : "?") + "p=" + URLEncoder.encode(p.toString(), "UTF-8");
        String body;
        try {
            body = get(url);
        } catch (IOException e) {
            throw new NetError("Không có mạng hoặc máy chủ không phản hồi");
        }
        String t = body.trim();
        if (!t.startsWith("{")) {
            throw new IOException("Link chưa đúng, hoặc Apps Script chưa đặt quyền \"Bất kỳ ai\"");
        }
        return new JSONObject(t);
    }

    private static String get(String url) throws IOException {
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(25000);
            h.setInstanceFollowRedirects(false);
            int code = h.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = h.getHeaderField("Location");
                h.disconnect();
                if (loc == null) throw new IOException("Chuyển hướng lỗi");
                url = new URL(new URL(url), loc).toString();
                continue;
            }
            InputStream in = code >= 400 ? h.getErrorStream() : h.getInputStream();
            if (in == null) throw new IOException("HTTP " + code);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            h.disconnect();
            return bo.toString("UTF-8");
        }
        throw new IOException("Quá nhiều lần chuyển hướng");
    }

    /** Ghi một khoản. Mất mạng thì cất vào hàng đợi và trả về {ok:true, queued:true}. */
    static JSONObject addRow(Context c, JSONObject row) throws JSONException {
        JSONObject p = new JSONObject();
        p.put("action", "add");
        p.put("row", row);
        try {
            return call(c, p);
        } catch (NetError e) {
            Store.enqueue(c, row);
            JSONObject r = new JSONObject();
            r.put("ok", true);
            r.put("queued", true);
            r.put("row", row);
            return r;
        } catch (IOException e) {
            JSONObject r = new JSONObject();
            r.put("ok", false);
            r.put("error", e.getMessage());
            return r;
        }
    }

    /** Gửi lại các khoản đang chờ. Trả về số khoản còn lại chưa gửi được. */
    static int flush(Context c) {
        synchronized (Store.LOCK) {
            JSONArray q = Store.queue(c);
            if (q.length() == 0) return 0;
            JSONArray rest = new JSONArray();
            boolean offline = false;
            for (int i = 0; i < q.length(); i++) {
                JSONObject row = q.optJSONObject(i);
                if (row == null) continue;
                if (offline) { rest.put(row); continue; }
                try {
                    JSONObject p = new JSONObject();
                    p.put("action", "add");
                    p.put("row", row);
                    JSONObject r = call(c, p);
                    if (!r.optBoolean("ok")) rest.put(row);
                } catch (NetError e) {
                    offline = true;
                    rest.put(row);
                } catch (Exception e) {
                    rest.put(row);
                }
            }
            Store.setQueue(c, rest);
            return rest.length();
        }
    }
}
