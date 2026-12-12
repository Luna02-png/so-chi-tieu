package vn.sochitieu;

import static org.junit.Assert.*;

import org.junit.Test;

import java.util.Calendar;
import java.util.TimeZone;

/** Đọc tin nhắn biến động số dư ngân hàng → khoản thu/chi (#65). */
public class BankSmsTest {
    private static long at(int y, int mo, int d, int h, int mi) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(y, mo - 1, d, h, mi, 0);
        return c.getTimeInMillis();
    }
    private static final long RECV = at(2026, 12, 12, 10, 9);

    static { TimeZone.setDefault(TimeZone.getTimeZone("Asia/Ho_Chi_Minh")); }

    @Test public void bidvChi() {
        BankSms.Tx x = BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV -5,862,436VND vao 10:08 12/12/2026. So du:1,234,567VND. ND: TT QR Highlands Coffee", RECV);
        assertNotNull(x);
        assertFalse(x.thu);
        assertEquals(5862436, x.amount, 0);
        assertEquals(at(2026, 12, 12, 10, 8), x.time);
        assertEquals("BIDV", x.bank);
        assertEquals(1234567, x.bal, 0);
        assertEquals("TT QR Highlands Coffee", x.note);
    }
    @Test public void bidvThu() {
        BankSms.Tx x = BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV +500,000VND vao 09:15 12/12/2026. So du:7,096,003VND. ND: NGUYEN VAN A chuyen tien", RECV);
        assertTrue(x.thu);
        assertEquals(500000, x.amount, 0);
        assertEquals(at(2026, 12, 12, 9, 15), x.time);
    }
    @Test public void nganHangKhac() {
        BankSms.Tx v = BankSms.parse("Vietcombank", "SD TK 0071000123456 -150,000VND luc 12-12-2026 08:30:12. SD 3,045,228VND. Ref MBVCB.123456.Thanh toan tien dien", RECV);
        assertEquals(150000, v.amount, 0); assertFalse(v.thu); assertEquals(3045228, v.bal, 0); assertEquals(at(2026, 12, 12, 8, 30) + 12000, v.time);
        assertTrue(v.note.startsWith("Ref MBVCB"));
        BankSms.Tx mb = BankSms.parse("MBBank", "TK 0xxx1234|GD: -150,000VND 12/12/26 07:30 |SD: 2,000,000VND|ND: chuyen khoan mua sach", RECV);
        assertEquals(150000, mb.amount, 0); assertEquals("chuyen khoan mua sach", mb.note); assertEquals(at(2026, 12, 12, 7, 30), mb.time);
        BankSms.Tx acb = BankSms.parse("ACB", "ACB: TK 123456(VND) - 150,000 luc 16:30 11/12/2026. So du 1,000,000. GD: MUA HANG SHOPEE", RECV);
        assertEquals(150000, acb.amount, 0); assertEquals("MUA HANG SHOPEE", acb.note); assertEquals(at(2026, 12, 11, 16, 30), acb.time);
        BankSms.Tx agr = BankSms.parse("Agribank", "Agribank: 10h08p 12/12 TK 1234xxx5678: -50,000VND (RUT TIEN ATM). SD: 450,000VND.", RECV);
        assertEquals(50000, agr.amount, 0); assertEquals("RUT TIEN ATM", agr.note); assertEquals(at(2026, 12, 12, 10, 8), agr.time);
        BankSms.Tx sac = BankSms.parse("Sacombank", "Sacombank 12/12/2026 09:00 TK: 0601xxx PS: -1.250.000 VND So du kha dung: 3.000.000 VND ND: hoc phi", RECV);
        assertEquals(1250000, sac.amount, 0); assertEquals(3000000, sac.bal, 0); assertEquals("hoc phi", sac.note);
        BankSms.Tx tcb = BankSms.parse("Techcombank", "TK 19033xxx So tien GD:+1,200,000 So du:5,500,000 ND: Luong thang 12", RECV);
        assertTrue(tcb.thu); assertEquals(1200000, tcb.amount, 0); assertEquals(RECV, tcb.time);   // tin không có giờ → lúc nhận
        BankSms.Tx timo = BankSms.parse("Timo", "Tài khoản Timo của bạn vừa nhận +300.000 đ lúc 10:01 12/12/2026. Nội dung: tien sua", RECV);
        assertTrue(timo.thu); assertEquals(300000, timo.amount, 0); assertEquals("tien sua", timo.note);
    }
    @Test public void khongPhaiGiaoDich() {
        assertNull(BankSms.parse("VIETTELPOST", "176833 la ma xac minh ViettelPost cua ban. Ma xac minh co hieu luc trong 5 phut", RECV));
        assertNull(BankSms.parse("9198", "Cuoc goi tu so 842639995408 co lam phien Quy khach khong? Vui long soan tin", RECV));
        assertNull(BankSms.parse("9198", "Cuoc goi tu so +842639995408 co lam phien Quy khach khong", RECV));
        assertNull(BankSms.parse("VIETTEL_5G", "[TB] KHUI QUA 27 TY XU - DON GIANG SINH BOI THU! Nap the 100.000d tang 20%", RECV));
        assertNull(BankSms.parse("VTMONEY.VN", "[QC] Vay tiet kiem, tieu thoai mai! Fastmoney ho tro den 40 TRIEU", RECV));
        assertNull(BankSms.parse("BIDV", "Ma OTP cua Quy khach la 123456. Khong chia se ma nay", RECV));
    }
    @Test public void maCoDinh() {
        BankSms.Tx a = BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV -5,862,436VND vao 10:08 12/12/2026. So du:1,234,567VND. ND: QR", RECV);
        BankSms.Tx b = BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV -5,862,436VND vao 10:08 12/12/2026. So du:1,234,567VND. ND: QR", RECV + 120000);
        assertEquals(BankSms.id(a), BankSms.id(b));   // cùng tin báo lại → 1 khoản
        BankSms.Tx c = BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV -5,862,436VND vao 10:09 12/12/2026. So du:-4,627,869VND. ND: QR", RECV);
        assertNotEquals(BankSms.id(a), BankSms.id(c));
    }
    @Test public void taiKhoanVaNganHangTheoApp() {   // #72
        assertEquals("…8294", BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV -5,862,436VND vao 10:08 12/12/2026. So du:1,234,567VND. ND: TT QR", RECV).acct);
        assertEquals("…3456", BankSms.parse("Vietcombank", "SD TK 0071000123456 -150,000VND luc 12-12-2026 08:30:12. SD 3,045,228VND. Ref MB", RECV).acct);
        assertEquals("…5678", BankSms.parse("Agribank", "Agribank: 10h08p 12/12 TK 1234xxx5678: -50,000VND (RUT TIEN ATM). SD: 450,000VND.", RECV).acct);
        assertEquals("…1234", BankSms.parse("MBBank", "TK 0xxx1234|GD: -150,000VND 12/12/26 07:30 |SD: 2,000,000VND|ND: mua sach", RECV).acct);
        assertEquals("", BankSms.parse("Timo", "Tài khoản Timo của bạn vừa nhận +300.000 đ lúc 10:01 12/12/2026. Nội dung: tien sua", RECV).acct);
        BankSms.Tx b = BankSms.parse("BIDV", "TK 560xxx8294 tai BIDV -5,000VND vao 10:08 12/12/2026. So du:1,234,567VND.", RECV);
        assertTrue(b.hasBal);
        assertFalse(BankSms.parse("Timo", "Tài khoản Timo của bạn vừa nhận +300.000 đ lúc 10:01 12/12/2026", RECV).hasBal);
        assertEquals("BIDV", BankSms.pkgBank("com.vnpay.bidv"));
        assertEquals("Vietcombank", BankSms.pkgBank("com.VCB"));
        assertEquals("Techcombank", BankSms.pkgBank("vn.com.techcombank.bb.app"));
        assertEquals("ACB", BankSms.pkgBank("mobile.acb.com.vn"));
        assertEquals("MB Bank", BankSms.pkgBank("com.mbmobile"));
        assertNull(BankSms.pkgBank("com.viber.voip"));
        assertNull(BankSms.pkgBank("com.facebook.katana"));
        assertNull(BankSms.pkgBank("com.zing.zalo"));
    }
}
