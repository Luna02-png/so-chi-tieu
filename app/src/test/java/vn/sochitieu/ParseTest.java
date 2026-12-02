package vn.sochitieu;

import static org.junit.Assert.*;

import org.json.JSONObject;
import org.junit.Test;

import java.util.Arrays;
import java.util.List;

public class ParseTest {
    static final List<String> OUT = Arrays.asList("Ăn uống", "Nhà ở", "Điện nước", "Đi lại", "Mua sắm", "Giải trí", "Sức khỏe", "Gia đình", "Du lịch", "Hóa đơn", "Đầu tư", "Khác");
    static final List<String> IN = Arrays.asList("Lương", "Thưởng", "Trading", "Kinh doanh", "Đầu tư", "Khác");

    private JSONObject p(String s) throws Exception { return Parse.parse(s, OUT, IN); }

    private void check(String in, long amount, String type, String cat) throws Exception {
        JSONObject r = p(in);
        assertNotNull(in, r);
        assertEquals(in + " → số tiền", amount, r.getLong("amount"));
        assertEquals(in + " → loại", type, r.getString("type"));
        assertEquals(in + " → nhóm", cat, r.getString("cat"));
    }

    @Test public void soTienKieuK() throws Exception { check("45k ăn trưa", 45_000, "chi", "Ăn uống"); }
    @Test public void soTienTrieuLe() throws Exception { check("1tr2 tiền điện", 1_200_000, "chi", "Điện nước"); }
    @Test public void soNhoHieuLaNghin() throws Exception { check("200 đi chợ", 200_000, "chi", "Ăn uống"); }
    @Test public void chuDKhongBiNhamLaDong() throws Exception { check("50 đổ xăng", 50_000, "chi", "Đi lại"); }
    @Test public void soCoDauCham() throws Exception { check("1.250.000 học phí", 1_250_000, "chi", "Gia đình"); }
    @Test public void soCoChuD() throws Exception { check("350.000đ đổ xăng", 350_000, "chi", "Đi lại"); }
    @Test public void trieuThapPhan() throws Exception { check("2,5tr thuê nhà", 2_500_000, "chi", "Nhà ở"); }
    @Test public void ngan() throws Exception { check("30 ngàn cà phê", 30_000, "chi", "Ăn uống"); }
    @Test public void thuLuong() throws Exception { check("+15tr lương", 15_000_000, "thu", "Lương"); }
    @Test public void thuThuong() throws Exception { check("thưởng tết 5tr", 5_000_000, "thu", "Thưởng"); }
    @Test public void khongRoNhom() throws Exception { check("99k linh tinh", 99_000, "chi", "Khác"); }
    @Test public void noteBoSoTien() throws Exception { assertEquals("ăn trưa", p("45k ăn trưa").getString("note")); }
    @Test public void khongCoSo() throws Exception { assertNull(p("ăn trưa")); assertNull(p("")); assertNull(Parse.parse(null, OUT, IN)); }

    @Test public void nhomKhongCoTrongDanhMucThiChonTenKhac() throws Exception {
        List<String> old = Arrays.asList("Ăn uống", "Nhà, điện nước", "Đi lại, xăng", "Khác");
        assertEquals("Nhà, điện nước", Parse.parse("1tr tiền điện", old, IN).getString("cat"));
        assertEquals("Đi lại, xăng", Parse.parse("50k xăng", old, IN).getString("cat"));
    }
}
