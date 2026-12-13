package vn.sochitieu;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.TimeZone;
import org.junit.Test;

public class PickTimeTest {
    private static final TimeZone VN = TimeZone.getTimeZone("Asia/Ho_Chi_Minh");
    // 13/12/2026 15:11 giờ Việt Nam = 08:11 UTC
    private static final long NOW = 1797149460000L;

    @Test
    public void khongChonGi_laHomNayLucBamLuu() {
        assertArrayEquals(new String[]{"2026-12-13", "2026-12-13T08:11:00.000Z", ""}, PickTime.when(null, -1, NOW, VN));
        assertEquals("Hôm nay 13/12", PickTime.dayLabel(null, NOW, VN));
        assertEquals("Giờ: lúc bấm Lưu", PickTime.timeLabel(-1));
        assertEquals("", PickTime.note(null, -1, NOW, VN));
    }

    @Test
    public void chonGio_0019_homNay() {
        assertArrayEquals(new String[]{"2026-12-13", "2026-12-12T17:19:00.000Z", "1"}, PickTime.when(null, 19, NOW, VN));
        assertEquals("Giờ: 00:19", PickTime.timeLabel(19));
        assertEquals(" · lúc 00:19", PickTime.note(null, 19, NOW, VN));
        assertFalse(PickTime.future(null, 19, NOW, VN));
        assertTrue(PickTime.future(null, 23 * 60, NOW, VN));
    }

    @Test
    public void chonNgayKhac_coHoacKhongCoGio() {
        assertArrayEquals(new String[]{"2026-12-12", "2026-12-13T08:11:00.000Z", ""}, PickTime.when("2026-12-12", -1, NOW, VN));
        assertArrayEquals(new String[]{"2026-12-10", "2026-12-10T13:30:00.000Z", "1"}, PickTime.when("2026-12-10", 20 * 60 + 30, NOW, VN));
        assertEquals("Hôm qua 12/12", PickTime.dayLabel("2026-12-12", NOW, VN));
        assertEquals("T5 10/12", PickTime.dayLabel("2026-12-10", NOW, VN));
        assertEquals("31/12/2025", PickTime.dayLabel("2025-12-31", NOW, VN));
        assertEquals(" · ngày 12/12 lúc 08:05", PickTime.note("2026-12-12", 8 * 60 + 5, NOW, VN));
        assertEquals(" · ngày 10/12", PickTime.note("2026-12-10", -1, NOW, VN));
        assertEquals("2026-12-31", PickTime.addDays("2027-01-01", -1, VN));
        assertEquals("Hôm nay 13/12", PickTime.dayLabel("sai", NOW, VN));
    }
}
