/**
 * SỔ CHI TIÊU GIA ĐÌNH — máy chủ cho app Android, ghi thẳng vào file QUẢN LÝ CHI TIÊU
 *
 * App đọc/ghi tab CHI_TIEU (Ngày | Loại | Nhóm | Nội dung | Số tiền | Phương thức | Ghi chú),
 * nên DASHBOARD và CHECK vẫn tự tính như cũ.
 *   - Thêm cột H "Người": ai chi / ai nhận (Mẹ / Bố / Con…). Cột G Ghi chú vẫn để bạn tự ghi.
 *   - Thêm cột Z "Mã dòng (app)": để app sửa/xoá đúng dòng (đừng xoá cột này).
 * Danh sách Nhóm chi / Nhóm thu / Phương thức lấy từ tab DANH_MUC.
 * Mã gia đình, thành viên, ngân sách nằm ở tab APP_CAI_DAT (hàm setup tự tạo).
 *
 * Cách cài (làm 1 lần):
 *  0. File phải là Google Trang tính (không phải .xlsx): mở file → Tệp → Lưu dưới dạng Google Trang tính.
 *  1. Trong file Google Trang tính đó: Tiện ích mở rộng → Apps Script → xoá code cũ, dán file này → Lưu.
 *  2. Chọn hàm  setup  → Chạy → cấp quyền. Mã gia đình hiện ở tab APP_CAI_DAT ô B2.
 *  3. Triển khai → Tùy chọn triển khai mới → Ứng dụng web
 *       Thực thi với tư cách: Tôi · Người có quyền truy cập: Bất kỳ ai → Triển khai → sao chép URL /exec.
 *  4. Mở app trên điện thoại, dán URL + mã gia đình.
 * Sửa code sau này: Triển khai → Quản lý bản triển khai → bút chì → Phiên bản mới → Triển khai (URL giữ nguyên).
 */

const DATA = 'CHI_TIEU';
const LISTS = 'DANH_MUC';
const CFG = 'APP_CAI_DAT';
const NCOL = 26;              // đọc A..Z
const WHO_COL = 8;            // H: Người
const ID_COL = 26;            // Z: mã dòng
const MAX_ROW = 10000;        // file gốc hỗ trợ tối đa 9.999 giao dịch
const DEF_OUT = ['Ăn uống', 'Nhà ở', 'Điện nước', 'Đi lại', 'Mua sắm', 'Giải trí', 'Sức khỏe', 'Gia đình', 'Du lịch', 'Hóa đơn', 'Đầu tư', 'Khác'];
const DEF_IN = ['Lương', 'Thưởng', 'Trading', 'Kinh doanh', 'Đầu tư', 'Khác'];
const DEF_METHODS = ['Tiền mặt', 'Ngân hàng', 'Thẻ tín dụng', 'Ví điện tử', 'Khác'];

function ss_() { return SpreadsheetApp.getActive(); }
function tz_() { return ss_().getSpreadsheetTimeZone() || 'Asia/Ho_Chi_Minh'; }

function setup() {
  const ss = ss_();
  const data = ss.getSheetByName(DATA);
  if (!data) throw new Error('Không thấy tab CHI_TIEU. Hãy chạy setup trong đúng file QUẢN LÝ CHI TIÊU.');
  ss.setSpreadsheetTimeZone('Asia/Ho_Chi_Minh');     // file chuyển từ Excel đang để giờ Los Angeles
  ensureRows_(data, MAX_ROW);                         // file chuyển từ Excel chỉ còn 1.000 dòng, công thức tính tới 10.000
  if (data.getMaxColumns() < ID_COL) data.insertColumnsAfter(data.getMaxColumns(), ID_COL - data.getMaxColumns());
  if (!String(data.getRange(1, WHO_COL).getValue()).trim()) data.getRange(1, WHO_COL).setValue('Người').setFontWeight('bold');
  data.getRange(1, ID_COL).setValue('Mã dòng (app)').setFontColor('#9aa3b5').setFontSize(8);
  data.getRange(2, ID_COL, MAX_ROW - 1, 1).setFontColor('#9aa3b5').setFontSize(8).setNumberFormat('@');

  let st = ss.getSheetByName(CFG);
  if (!st) {
    st = ss.insertSheet(CFG);
    const key = Math.random().toString(36).slice(2, 8).toUpperCase();
    const rows = [['Mục', 'Giá trị'], ['Mã gia đình', key], ['Thành viên', 'Mẹ, Bố, Con'], ['', ''], ['Ngân sách chi mỗi tháng theo nhóm', '']]
      .concat(lists_().out.map(c => [c, '']));
    st.getRange(1, 1, rows.length, 2).setValues(rows);
    st.getRange('A1:B1').setFontWeight('bold').setBackground('#1240e0').setFontColor('#ffffff');
    st.getRange('A5').setFontWeight('bold');
    st.getRange(6, 2, rows.length - 5, 1).setNumberFormat('#,##0');
    st.setColumnWidth(1, 260); st.setColumnWidth(2, 200);
  }
  assignIds_();
  ensureTheoNguoi_(true);
  try { SpreadsheetApp.getUi().alert('Xong! Mã gia đình: ' + st.getRange('B2').getValue() + '\nBước tiếp: Triển khai → Tùy chọn triển khai mới → Ứng dụng web.'); }
  catch (e) { Logger.log('Mã gia đình: ' + st.getRange('B2').getValue()); }
}

/* ---------- web app ---------- */
function doGet(e) { return out_(() => JSON.parse((e && e.parameter && e.parameter.p) || '{}')); }
function doPost(e) { return out_(() => JSON.parse((e && e.postData && e.postData.contents) || '{}')); }
function out_(getP) {
  let res;
  try { res = handle_(getP()); } catch (err) { res = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(p) {
  const s = settings_();
  if (!p.key || String(p.key).trim().toUpperCase() !== s.key.toUpperCase()) return { ok: false, error: 'Sai mã gia đình' };
  const base = { ok: true, members: s.members, budgets: s.budgets, catsOut: s.out, catsIn: s.inn, methods: s.methods };
  const lock = LockService.getScriptLock();
  switch (p.action) {
    case 'ping':
    case 'settings':
      return base;
    case 'list':
      lock.waitLock(20000);
      try { base.rows = list_(String(p.month || '')); return base; } finally { lock.releaseLock(); }
    case 'series':
      lock.waitLock(20000);
      try { return { ok: true, series: series_(String(p.unit || 'month'), Number(p.n) || 0, String(p.end || ''), String(p.cat || '')) }; }
      finally { lock.releaseLock(); }
    case 'add':
    case 'update':
      lock.waitLock(20000);
      try { return { ok: true, row: upsert_(p.row || {}) }; } finally { lock.releaseLock(); }
    case 'bulk': {                       // app đẩy cả sổ lên Sheet (theo từng đợt)
      lock.waitLock(30000);
      try {
        const rows = Array.isArray(p.rows) ? p.rows.slice(0, 500) : [];
        let n = 0;
        rows.forEach(r => { try { upsert_(r); n++; } catch (e) { } });
        return { ok: true, count: n };
      } finally { lock.releaseLock(); }
    }
    case 'delete':
      lock.waitLock(20000);
      try { return { ok: true, deleted: remove_(String(p.id || '')) }; } finally { lock.releaseLock(); }
    case 'saveSettings':
      lock.waitLock(20000);
      try { saveSettings_(p); return { ok: true }; } finally { lock.releaseLock(); }
    default:
      return { ok: false, error: 'Lệnh không hợp lệ' };
  }
}

/* ---------- danh mục & cài đặt ---------- */
function col_(sh, c) {
  const n = Math.max(sh.getLastRow() - 1, 0);
  if (!n) return [];
  const v = sh.getRange(2, c, n, 1).getDisplayValues().map(r => String(r[0]).trim());
  const out = [];
  for (const x of v) { if (!x) break; out.push(x); } // danh sách liền nhau, dừng ở ô trống đầu tiên
  return out;
}
function lists_() {
  const sh = ss_().getSheetByName(LISTS);
  if (!sh) return { out: DEF_OUT, inn: DEF_IN, methods: DEF_METHODS };
  const out = col_(sh, 1), inn = col_(sh, 3), methods = col_(sh, 5);
  return { out: out.length ? out : DEF_OUT, inn: inn.length ? inn : DEF_IN, methods: methods.length ? methods : DEF_METHODS };
}
function settings_() {
  const st = ss_().getSheetByName(CFG);
  if (!st) throw new Error('Chưa chạy hàm setup trong Apps Script.');
  const v = st.getRange(1, 1, Math.max(st.getLastRow(), 3), 2).getValues();
  const members = String(v[2][1] || 'Mẹ, Bố, Con').split(',').map(x => x.trim()).filter(Boolean);
  const budgets = {};
  for (let i = 5; i < v.length; i++) {
    const n = Number(v[i][1]);
    if (v[i][0] && n > 0) budgets[String(v[i][0]).trim()] = n;
  }
  const l = lists_();
  return { key: String(v[1][1]).trim(), members, budgets, out: l.out, inn: l.inn, methods: l.methods };
}
function saveSettings_(p) {
  ensureTheoNguoi_(false); // có thêm thành viên thì bảng THEO_NGUOI tự có cột/dòng cho người đó
  const st = ss_().getSheetByName(CFG);
  if (Array.isArray(p.members) && p.members.length) {
    st.getRange('B3').setValue(p.members.map(x => String(x).trim()).filter(Boolean).slice(0, 12).join(', '));
  }
  if (p.budgets && typeof p.budgets === 'object') {
    const last = Math.max(st.getLastRow(), 6);
    const v = st.getRange(6, 1, last - 5, 2).getValues();
    const seen = {};
    v.forEach((r, i) => {
      const name = String(r[0]).trim();
      if (!name) return;
      seen[name] = 1;
      if (name in p.budgets) st.getRange(6 + i, 2).setValue(Number(p.budgets[name]) || '');
    });
    Object.keys(p.budgets).forEach(k => { if (!seen[k] && Number(p.budgets[k]) > 0) st.appendRow([k, Number(p.budgets[k])]); });
  }
}

/* ---------- dữ liệu CHI_TIEU ---------- */
function data_() {
  const sh = ss_().getSheetByName(DATA);
  if (!sh) throw new Error('Không thấy tab CHI_TIEU');
  return sh;
}
/** Số dòng cuối có dữ liệu ở cột A..G (bỏ qua phần hướng dẫn ở cột I). */
function lastDataRow_(sh) {
  const last = Math.min(sh.getLastRow(), MAX_ROW);
  if (last < 2) return 1;
  const v = sh.getRange(2, 1, last - 1, 7).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (v[i].some(x => x !== '' && x !== null)) return i + 2;
  return 1;
}
function ensureRows_(sh, n) { if (sh.getMaxRows() < n) sh.insertRowsAfter(sh.getMaxRows(), n - sh.getMaxRows()); }
function newId_() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

/** Gán mã cho các dòng nhập tay chưa có mã, để app sửa/xoá được. */
function assignIds_() {
  const sh = data_();
  const last = lastDataRow_(sh);
  if (last < 2) return;
  const rng = sh.getRange(2, 1, last - 1, NCOL);
  const v = rng.getValues();
  const ids = v.map(r => [r[ID_COL - 1]]);
  let changed = false;
  v.forEach((r, i) => {
    if (r[0] !== '' && r[4] !== '' && !String(r[ID_COL - 1]).trim()) { ids[i][0] = newId_(); changed = true; }
  });
  if (changed) sh.getRange(2, ID_COL, ids.length, 1).setValues(ids);
}

function toDateStr_(d) {
  if (d instanceof Date && !isNaN(d)) return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd');
  const s = String(d || '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return '';
}

function list_(month) {
  assignIds_();
  const sh = data_();
  const last = lastDataRow_(sh);
  if (last < 2) return [];
  const v = sh.getRange(2, 1, last - 1, NCOL).getValues();
  const out = [];
  v.forEach(r => {
    const date = toDateStr_(r[0]);
    const amount = Number(r[4]) || 0;
    if (!date || !amount) return;
    if (month && date.slice(0, 7) !== month) return;
    out.push({
      id: String(r[ID_COL - 1]), date: date, month: date.slice(0, 7),
      type: String(r[1]).trim() === 'Thu' ? 'thu' : 'chi',
      cat: String(r[2] || 'Khác'), note: String(r[3] || ''), amount: amount,
      method: String(r[5] || ''), who: String(r[WHO_COL - 1] || ''), extra: String(r[6] || ''), at: String(r[ID_COL - 1])
    });
  });
  return out;
}

function findRow_(sh, id) {
  if (!id) return 0;
  const last = lastDataRow_(sh);
  if (last < 2) return 0;
  const f = sh.getRange(2, ID_COL, last - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}
function firstEmptyRow_(sh) {
  const last = lastDataRow_(sh);
  if (last >= 2) {
    const v = sh.getRange(2, 1, last - 1, 7).getValues();
    for (let i = 0; i < v.length; i++) if (v[i].every(x => x === '' || x === null)) return i + 2; // lấp chỗ dòng đã xoá
  }
  if (last + 1 > MAX_ROW) throw new Error('Bảng đã đủ 9.999 giao dịch');
  ensureRows_(sh, last + 1);
  return last + 1;
}

function upsert_(r) {
  const sh = data_();
  const amount = Math.round(Number(r.amount) || 0);
  if (amount <= 0) throw new Error('Số tiền không hợp lệ');
  const ds = toDateStr_(r.date) || Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  const date = Utilities.parseDate(ds, tz_(), 'yyyy-MM-dd');
  const type = r.type === 'thu' ? 'Thu' : 'Chi';
  const cat = String(r.cat || 'Khác').slice(0, 60);
  const id = String(r.id || newId_());
  const found = findRow_(sh, id);
  const at = found || firstEmptyRow_(sh);
  const keepNote = found ? sh.getRange(at, 7).getValue() : '';   // giữ Ghi chú bạn tự gõ trên Sheet
  const row = [date, type, cat, String(r.note || cat).slice(0, 200), amount, String(r.method || 'Tiền mặt').slice(0, 40), keepNote, String(r.who || '').slice(0, 40)];
  sh.getRange(at, 1, 1, 8).setValues([row]);
  sh.getRange(at, ID_COL).setValue(id);
  sh.getRange(at, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(at, 5).setNumberFormat('#,##0');
  return { id: id, date: ds, month: ds.slice(0, 7), type: type === 'Thu' ? 'thu' : 'chi', cat: cat, note: row[3], amount: amount, method: row[5], who: row[7], at: id };
}

function remove_(id) {
  const sh = data_();
  const r = findRow_(sh, id);
  if (r) { sh.getRange(r, 1, 1, 8).clearContent(); sh.getRange(r, ID_COL).clearContent(); } // xoá nội dung, không xoá dòng (giữ nguyên bảng và phần hướng dẫn)
  return !!r;
}

/* ---------- biểu đồ xu hướng: tổng Thu / Chi theo tuần, tháng, quý, năm ---------- */
function ymd_(t) { const d = new Date(t); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
function utc_(s) { const m = s.split('-').map(Number); return Date.UTC(m[0], m[1] - 1, m[2]); }

/** Danh sách kỳ (cũ → mới) kết thúc ở kỳ chứa ngày `end`. */
function buckets_(unit, n, end) {
  const t = utc_(end), d = new Date(t), y = d.getUTCFullYear(), mo = d.getUTCMonth();
  const out = [];
  const pad = x => ('0' + x).slice(-2);
  for (let i = n - 1; i >= 0; i--) {
    let a, b, label;
    if (unit === 'week') {
      const dow = (d.getUTCDay() + 6) % 7;                 // thứ 2 = 0
      a = t - (dow + 7 * i) * 864e5; b = a + 6 * 864e5;
      const da = new Date(a); label = pad(da.getUTCDate()) + '/' + pad(da.getUTCMonth() + 1);
    } else if (unit === 'quarter') {
      const q0 = Math.floor(mo / 3) - i, yy = y + Math.floor(q0 / 4), q = ((q0 % 4) + 4) % 4;
      a = Date.UTC(yy, q * 3, 1); b = Date.UTC(yy, q * 3 + 3, 0); label = 'Q' + (q + 1) + '/' + String(yy).slice(2);
    } else if (unit === 'year') {
      a = Date.UTC(y - i, 0, 1); b = Date.UTC(y - i, 11, 31); label = String(y - i);
    } else {
      a = Date.UTC(y, mo - i, 1); b = Date.UTC(y, mo - i + 1, 0);
      const da = new Date(a); label = 'T' + (da.getUTCMonth() + 1) + '/' + String(da.getUTCFullYear()).slice(2);
    }
    out.push({ label: label, from: ymd_(a), to: ymd_(b), thu: 0, chi: 0, count: 0 });
  }
  return out;
}

function series_(unit, n, end, cat) {
  if (['week', 'month', 'quarter', 'year'].indexOf(unit) < 0) unit = 'month';
  const def = { week: 12, month: 12, quarter: 8, year: 5 }[unit];
  n = Math.max(2, Math.min(n || def, 60));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) end = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  const bs = buckets_(unit, n, end);
  const from = bs[0].from, to = bs[bs.length - 1].to;
  list_('').forEach(r => {
    if (r.date < from || r.date > to) return;
    if (cat && r.cat !== cat) return;
    for (const b of bs) {
      if (r.date >= b.from && r.date <= b.to) { b[r.type] += r.amount; b.count++; break; }
    }
  });
  return bs;
}

/* ---------- tab THEO_NGUOI: chi tiêu theo từng người (công thức, tự cập nhật) ----------
 * Danh sách người đọc thẳng từ APP_CAI_DAT!B3, nên thêm/bớt thành viên trong app là bảng tự đổi theo (tối đa 12 người).
 * Kỳ xem theo DASHBOARD!C5:C6 (mục 1, 2) và năm của DASHBOARD!C4 (mục 3).
 */
const TN = 'THEO_NGUOI', TN_MAX = 12;
function theoNguoiGrid_(sep) {
  const S = x => x.replace(/~/g, sep);  // ~ = dấu phân cách đối số (Apps Script: ",", Sheets API tiếng Việt: ";")
  const R = 'CHI_TIEU!$A$2:$A$10000', B = 'CHI_TIEU!$B$2:$B$10000', C = 'CHI_TIEU!$C$2:$C$10000', E = 'CHI_TIEU!$E$2:$E$10000', H = 'CHI_TIEU!$H$2:$H$10000';
  const P = R + '~">="&DASHBOARD!$C$5~' + R + '~"<="&DASHBOARD!$C$6';
  const mem = k => S('=IFERROR(TRIM(INDEX(SPLIT(APP_CAI_DAT!$B$3~",")~1~' + k + '))~"")');
  const col = i => String.fromCharCode(67 + i);               // 0 → C
  const W = 1 + TN_MAX + 2;                                    // B + 12 người + (chưa ghi tên) + tổng = 15 cột B..P
  const unk = col(TN_MAX), tot = col(TN_MAX + 1);   // O = chưa ghi tên, P = tổng
  const rows = {};
  const put = (r, a) => { rows[r] = a.map(x => typeof x === 'string' && x[0] === '=' ? S(x) : x); };
  put(1, ['CHI TIÊU THEO NGƯỜI']);
  put(2, ['Tự tính từ tab CHI_TIEU (cột H "Người"). Đổi "Xem theo" / "Chọn ngày" ở DASHBOARD thì mục 1, 2 đổi theo. Thành viên lấy từ APP_CAI_DAT ô B3: thêm tên trong app là bảng tự thêm người đó.']);
  put(3, ['Kỳ đang xem', '=DASHBOARD!C3&": "&TEXT(DASHBOARD!C5~"dd/mm/yyyy")&" – "&TEXT(DASHBOARD!C6~"dd/mm/yyyy")']);
  put(5, ['1. TỔNG QUAN THEO NGƯỜI (kỳ đang xem)']);
  put(6, ['Người', 'Thu', 'Chi', '% tổng chi', 'Số khoản chi', 'Khoản chi lớn nhất']);
  for (let i = 0; i < TN_MAX; i++) {
    const r = 7 + i;
    put(r, [mem(i + 1),
      '=IF($B' + r + '=""~""~SUMIFS(' + E + '~' + H + '~$B' + r + '~' + B + '~"Thu"~' + P + '))',
      '=IF($B' + r + '=""~""~SUMIFS(' + E + '~' + H + '~$B' + r + '~' + B + '~"Chi"~' + P + '))',
      '=IF($B' + r + '=""~""~IF($D$22=0~0~D' + r + '/$D$22))',
      '=IF($B' + r + '=""~""~COUNTIFS(' + H + '~$B' + r + '~' + B + '~"Chi"~' + P + '))',
      '=IF($B' + r + '=""~""~MAXIFS(' + E + '~' + H + '~$B' + r + '~' + B + '~"Chi"~' + P + '))']);
  }
  put(19, ['(Chưa ghi tên)', '=SUMIFS(' + E + '~' + H + '~""~' + B + '~"Thu"~' + P + ')', '=SUMIFS(' + E + '~' + H + '~""~' + B + '~"Chi"~' + P + ')',
    '=IF($D$22=0~0~D19/$D$22)', '=COUNTIFS(' + H + '~""~' + B + '~"Chi"~' + P + ')', '=MAXIFS(' + E + '~' + H + '~""~' + B + '~"Chi"~' + P + ')']);
  put(20, ['(Tên khác, chưa có trong danh sách)', '=C22-SUM(C7:C19)', '=D22-SUM(D7:D19)', '=IF($D$22=0~0~D20/$D$22)']);
  put(22, ['Tổng (khớp DASHBOARD)', '=DASHBOARD!C9', '=DASHBOARD!C10', '=IF(D22=0~0~1)', '=COUNTIFS(' + B + '~"Chi"~' + P + ')']);
  // mục 2: người × nhóm chi
  put(24, ['2. NGƯỜI × NHÓM CHI (kỳ đang xem)']);
  const hdr = n => [n].concat(Array.from({ length: TN_MAX }, (_, k) => mem(k + 1)), ['(Chưa ghi tên)', n === 'Nhóm' ? 'Tổng nhóm' : 'Tổng tháng']);
  put(25, hdr('Nhóm'));
  for (let i = 0; i < 15; i++) {
    const r = 26 + i, a = ['=IF(DANH_MUC!A' + (2 + i) + '=""~""~DANH_MUC!A' + (2 + i) + ')'];
    for (let k = 0; k < TN_MAX; k++) { const c = col(k); a.push('=IF(OR($B' + r + '=""~' + c + '$25="")~""~SUMIFS(' + E + '~' + H + '~' + c + '$25~' + C + '~$B' + r + '~' + B + '~"Chi"~' + P + '))'); }
    a.push('=IF($B' + r + '=""~""~SUMIFS(' + E + '~' + H + '~""~' + C + '~$B' + r + '~' + B + '~"Chi"~' + P + '))');
    a.push('=IF($B' + r + '=""~""~SUMIFS(' + E + '~' + C + '~$B' + r + '~' + B + '~"Chi"~' + P + '))');
    put(r, a);
  }
  put(41, ['Tổng'].concat(Array.from({ length: TN_MAX }, (_, k) => '=IF(' + col(k) + '$25=""~""~SUM(' + col(k) + '26:' + col(k) + '40))'), ['=SUM(' + unk + '26:' + unk + '40)', '=SUM(' + tot + '26:' + tot + '40)']));
  // mục 3: theo tháng trong năm
  put(43, ['="3. CHI THEO THÁNG CỦA TỪNG NGƯỜI – NĂM "&YEAR(DASHBOARD!C4)']);
  put(44, hdr('Tháng'));
  for (let m = 0; m < 12; m++) {
    const r = 45 + m, M = R + '~">="&$B' + r + '~' + R + '~"<="&EOMONTH($B' + r + '~0)';
    const a = ['=DATE(YEAR(DASHBOARD!$C$4)~' + (m + 1) + '~1)'];
    for (let k = 0; k < TN_MAX; k++) a.push('=IF(' + col(k) + '$44=""~""~SUMIFS(' + E + '~' + H + '~' + col(k) + '$44~' + B + '~"Chi"~' + M + '))');
    a.push('=SUMIFS(' + E + '~' + H + '~""~' + B + '~"Chi"~' + M + ')');
    a.push('=SUMIFS(' + E + '~' + B + '~"Chi"~' + M + ')');
    put(r, a);
  }
  put(57, ['Cả năm'].concat(Array.from({ length: TN_MAX }, (_, k) => '=IF(' + col(k) + '$44=""~""~SUM(' + col(k) + '45:' + col(k) + '56))'), ['=SUM(' + unk + '45:' + unk + '56)', '=SUM(' + tot + '45:' + tot + '56)']));
  const grid = [];
  for (let r = 1; r <= 57; r++) { const a = rows[r] || []; grid.push(a.concat(Array(W - a.length).fill(''))); }
  return grid;                                                  // 57 dòng × 15 cột (B..P)
}

/** Tạo tab THEO_NGUOI nếu chưa có (force = true thì ghi lại công thức). Không đụng các tab khác. */
function ensureTheoNguoi_(force) {
  const ss = ss_();
  let sh = ss.getSheetByName(TN);
  if (sh && !force) return;
  if (!sh) sh = ss.insertSheet(TN, 1);
  const g = theoNguoiGrid_(argSep_(sh));
  sh.getRange(1, 2, g.length, g[0].length).setFormulas(g.map(r => r.map(x => (typeof x === 'string' && x[0] === '=') ? x : '')));
  g.forEach((r, i) => r.forEach((x, j) => { if (x && x[0] !== '=') sh.getRange(i + 1, 2 + j).setValue(x); }));
  formatTheoNguoi_(sh);
}
/** Dò dấu phân cách đối số mà file này nhận ("," hay ";"), tránh lỗi #ERROR! ở file để tiếng Việt. */
function argSep_(sh) {
  const c = sh.getRange('Z1');
  try {
    c.setFormula('=IF(1,2,3)');
    SpreadsheetApp.flush();
    const ok = String(c.getDisplayValue()) === '2';
    c.clearContent();
    return ok ? ',' : ';';
  } catch (e) { c.clearContent(); return ';'; }
}
function formatTheoNguoi_(sh) {
  sh.setColumnWidth(1, 18); sh.setColumnWidth(2, 230);
  sh.getRange('B1').setFontSize(16).setFontWeight('bold');
  sh.getRange('B2').setFontColor('#5b6270').setFontSize(9);
  ['B5', 'B24', 'B43'].forEach(a => sh.getRange(a).setFontWeight('bold').setFontColor('#1240e0'));
  ['B6:G6', 'B25:P25', 'B44:P44'].forEach(a => sh.getRange(a).setFontWeight('bold').setBackground('#1240e0').setFontColor('#ffffff'));
  ['B22:G22', 'B41:P41', 'B57:P57'].forEach(a => sh.getRange(a).setFontWeight('bold').setBackground('#eef2ff'));
  sh.getRange('C7:D22').setNumberFormat('#,##0'); sh.getRange('E7:E22').setNumberFormat('0.0%'); sh.getRange('G7:G22').setNumberFormat('#,##0');
  sh.getRange('C26:P41').setNumberFormat('#,##0'); sh.getRange('C45:P57').setNumberFormat('#,##0'); sh.getRange('B45:B56').setNumberFormat('mm/yyyy');
  sh.setFrozenRows(3);
}
