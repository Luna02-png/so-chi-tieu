package vn.sochitieu;

import static org.junit.Assert.*;

import org.junit.Test;

import java.util.Arrays;
import java.util.List;

/** Đoán danh mục khoản tự ghi theo nội dung chuyển khoản (#72): chỉ danh mục đang có trong sổ. */
public class CatGuessTest {
    static final List<String> OUT = Arrays.asList("Ăn uống", "Nhà ở", "Điện nước", "Đi lại", "Mua sắm", "Giáo dục", "Sức khoẻ", "Tiết kiệm", "Khác");
    static final List<String> IN = Arrays.asList("Lương", "Thưởng", "Kinh doanh", "Khác");

    @Test public void doanDung() {
        assertEquals("Ăn uống", CatGuess.guess("TT QR Highlands Coffee", false, OUT));
        assertEquals("Ăn uống", CatGuess.guess("GRAB*FOOD 12345", false, OUT));
        assertEquals("Đi lại", CatGuess.guess("Thanh toan GRAB 0912", false, OUT));
        assertEquals("Mua sắm", CatGuess.guess("MUA HANG SHOPEE", false, OUT));
        assertEquals("Điện nước", CatGuess.guess("Ref MBVCB.123456.Thanh toan tien dien", false, OUT));
        assertEquals("Giáo dục", CatGuess.guess("hoc phi thang 12 be Na", false, OUT));
        assertEquals("Sức khoẻ", CatGuess.guess("Nha thuoc Long Chau", false, OUT));
        assertEquals("Lương", CatGuess.guess("Luong thang 12", true, IN));
    }
    @Test public void khongChacThiKhongDoan() {
        assertNull(CatGuess.guess("NGUYEN VAN A chuyen tien", false, OUT));
        assertNull(CatGuess.guess("LUONG THI B chuyen tien", true, IN));       // họ Lương, không phải tiền lương
        assertNull(CatGuess.guess("TRUONG VAN C ck", false, OUT));            // họ Trương
        assertNull(CatGuess.guess("", false, OUT));
        assertNull(CatGuess.guess("cafe sang", false, Arrays.asList("Đi lại", "Khác")));   // sổ không có danh mục ăn uống → không đoán bừa
        assertEquals("Cafe", CatGuess.guess("TT QR cafe", false, Arrays.asList("Cafe", "Khác")));
    }
}
