package vn.sochitieu;

import static org.junit.Assert.*;

import org.junit.Test;

/** Số tiền có số lẻ trên bảng ghi nhanh màn hình khoá: "," là dấu thập phân, "." ngăn nghìn. */
public class MoneyTest {
    @Test public void docSoLe() {
        assertEquals(45000, QuickAdd.parseAmt("45.000"), 0);
        assertEquals(12.5, QuickAdd.parseAmt("12,5"), 1e-9);
        assertEquals(1234.05, QuickAdd.parseAmt("1.234,05"), 1e-9);
        assertEquals(1234.56, QuickAdd.parseAmt("1.234,567"), 1e-9);   // tối đa 2 chữ số lẻ
        assertEquals(0.5, QuickAdd.parseAmt(",5"), 1e-9);
        assertEquals(0, QuickAdd.parseAmt(""), 0);
    }
    @Test public void oDangGo() {
        assertEquals("45.000", QuickAdd.amtText("45000"));
        assertEquals("12,", QuickAdd.amtText("12,"));          // vừa gõ dấu thập phân, chưa có số lẻ
        assertEquals("1.234,5", QuickAdd.amtText("1234,5"));
        assertEquals("4.500", QuickAdd.amtText("45.00"));     // xoá bớt 1 số của 45.000 vẫn là số nguyên
        assertEquals("", QuickAdd.amtText(""));
    }
    @Test public void hienSoTien() {
        assertEquals("45.000", QuickAdd.money(45000));
        assertEquals("12,5", QuickAdd.money(12.5));
        assertEquals("1.234,05", QuickAdd.money(1234.05));
        assertEquals("12,5", QuickAdd.money(12.499));
    }
}
