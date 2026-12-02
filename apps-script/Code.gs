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
