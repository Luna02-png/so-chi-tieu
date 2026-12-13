package vn.sochitieu;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * #78 Ngày + giờ chọn trên bảng ghi nhanh màn hình khoá — giống ô Ngày + ô Giờ ở trang Ghi chép (#75).
 * Không chọn ngày = hôm nay (tính lúc bấm Lưu, qua nửa đêm vẫn đúng); không chọn giờ = lúc bấm Lưu;
 * chọn giờ = ngày đã chọn + giờ đó (giờ điện thoại), đánh dấu tset. Java thuần, test PickTimeTest.
 */
final class PickTime {
    private PickTime() { }

    private static final String[] THU = {"CN", "T2", "T3", "T4", "T5", "T6", "T7"};

    static boolean valid(String day) { return day != null && day.matches("\\d{4}-\\d{2}-\\d{2}"); }

    private static SimpleDateFormat fmt(String p, TimeZone tz) {
        SimpleDateFormat f = new SimpleDateFormat(p, Locale.US);
        f.setTimeZone(tz);
        return f;
    }

    private static Calendar cal(String day, TimeZone tz) {
        Calendar c = Calendar.getInstance(tz, Locale.US);
        c.clear();
        c.set(Integer.parseInt(day.substring(0, 4)), Integer.parseInt(day.substring(5, 7)) - 1, Integer.parseInt(day.substring(8, 10)), 0, 0, 0);
        return c;
    }

    static String dayOf(long ms, TimeZone tz) { return fmt("yyyy-MM-dd", tz).format(new Date(ms)); }

    /** Ngày trước / sau day n ngày (theo lịch, không theo 24 giờ). */
    static String addDays(String day, int n, TimeZone tz) {
        Calendar c = cal(day, tz);
        c.add(Calendar.DAY_OF_MONTH, n);
        return fmt("yyyy-MM-dd", tz).format(c.getTime());
    }

    /**
     * day = "yyyy-MM-dd" (null / sai = hôm nay), min = phút trong ngày (-1 = không chọn giờ).
     * Trả {date, at (ISO UTC như app), "1" nếu đã chọn giờ (tset) hoặc ""}.
     */
    static String[] when(String day, int min, long now, TimeZone tz) {
        SimpleDateFormat iso = fmt("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", TimeZone.getTimeZone("UTC"));
        String date = valid(day) ? day : dayOf(now, tz);
        if (min < 0 || min >= 1440) return new String[]{date, iso.format(new Date(now)), ""};
        Calendar c = cal(date, tz);
        c.set(Calendar.HOUR_OF_DAY, min / 60);
        c.set(Calendar.MINUTE, min % 60);
        return new String[]{date, iso.format(c.getTime()), "1"};
    }

    /** Chữ trên nút Ngày: "Hôm nay 13/12", "Hôm qua 12/12", "T5 10/12", năm khác "10/12/2025". */
    static String dayLabel(String day, long now, TimeZone tz) {
        String today = dayOf(now, tz), d = valid(day) ? day : today;
        String dm = d.substring(8, 10) + "/" + d.substring(5, 7);
        if (d.equals(today)) return "Hôm nay " + dm;
        if (d.equals(addDays(today, -1, tz))) return "Hôm qua " + dm;
        if (!d.substring(0, 4).equals(today.substring(0, 4))) return dm + "/" + d.substring(0, 4);
        return THU[cal(d, tz).get(Calendar.DAY_OF_WEEK) - 1] + " " + dm;
    }

    /** Chữ trên nút Giờ. */
    static String timeLabel(int min) {
        return min < 0 ? "Giờ: lúc bấm Lưu" : String.format(Locale.US, "Giờ: %02d:%02d", min / 60, min % 60);
    }

    /** Ngày / giờ đã chọn có ở sau lúc này không (giờ chưa tới). */
    static boolean future(String day, int min, long now, TimeZone tz) {
        if (min < 0) return valid(day) && day.compareTo(dayOf(now, tz)) > 0;
        Calendar c = cal(valid(day) ? day : dayOf(now, tz), tz);
        c.set(Calendar.HOUR_OF_DAY, min / 60);
        c.set(Calendar.MINUTE, min % 60);
        return c.getTimeInMillis() > now + 60000;
    }

    /** Đoạn thêm vào câu báo đã ghi: "" (hôm nay, lúc bấm), " · ngày 12/12", " · lúc 00:19", " · ngày 12/12 lúc 00:19". */
    static String note(String day, int min, long now, TimeZone tz) {
        String today = dayOf(now, tz);
        String s = valid(day) && !day.equals(today) ? " · ngày " + day.substring(8, 10) + "/" + day.substring(5, 7) : "";
        if (min >= 0) s += (s.isEmpty() ? " · " : " ") + String.format(Locale.US, "lúc %02d:%02d", min / 60, min % 60);
        return s;
    }
}
