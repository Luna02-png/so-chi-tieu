/**
 * SỔ CHI TIÊU GIA ĐÌNH — máy chủ Google Sheets cho app Android
 *
 * Cách cài (làm 1 lần):
 *  1. Tạo 1 Google Sheet mới, đặt tên "Sổ chi tiêu gia đình".
 *  2. Tiện ích mở rộng → Apps Script → xoá hết code cũ, dán toàn bộ file này → Lưu.
 *  3. Chọn hàm  setup  → bấm Chạy → cấp quyền. Mã gia đình hiện ở ô B2 của tab CAI_DAT.
 *  4. Triển khai → Tùy chọn triển khai mới → Loại: Ứng dụng web
 *       Thực thi với tư cách: Tôi
 *       Người có quyền truy cập: Bất kỳ ai
 *     → Triển khai → sao chép "URL ứng dụng web" (kết thúc bằng /exec).
 *  5. Mở app trên điện thoại, dán URL + mã gia đình.
 *
 * Sửa code sau này: Triển khai → Quản lý bản triển khai → bút chì → Phiên bản: "Phiên bản mới" → Triển khai
 * (giữ nguyên URL, không cần nhập lại trong app).
 */

const TX_SHEET = 'GIAO_DICH';
const SET_SHEET = 'CAI_DAT';
const TX_HEAD = ['ID', 'Ngày', 'Tháng', 'Loại', 'Danh mục', 'Số tiền', 'Người', 'Ghi chú', 'Tạo lúc', 'Sửa lúc'];
const DEFAULT_MEMBERS = 'Mẹ, Bố, Con';
const OUT_CATS = ['Ăn uống', 'Đi chợ', 'Nhà, điện nước', 'Đi lại, xăng', 'Con cái, học', 'Sức khoẻ', 'Mua sắm', 'Hiếu hỉ', 'Giải trí', 'Khác'];

function setup() {
  const ss = SpreadsheetApp.getActive();
  let tx = ss.getSheetByName(TX_SHEET);
  if (!tx) tx = ss.insertSheet(TX_SHEET);
  tx.getRange(1, 1, 1, TX_HEAD.length).setValues([TX_HEAD]).setFontWeight('bold').setBackground('#1240e0').setFontColor('#ffffff');
  tx.setFrozenRows(1);
  tx.getRange('B:B').setNumberFormat('@'); // Ngày dạng chữ yyyy-MM-dd
  tx.getRange('C:C').setNumberFormat('@');
  tx.getRange('F:F').setNumberFormat('#,##0');
  tx.setColumnWidth(8, 260);

  let st = ss.getSheetByName(SET_SHEET);
  if (!st) {
    st = ss.insertSheet(SET_SHEET);
    const key = Math.random().toString(36).slice(2, 8).toUpperCase();
    const rows = [['Mục', 'Giá trị'], ['Mã gia đình', key], ['Thành viên', DEFAULT_MEMBERS], ['', ''], ['Ngân sách tháng theo danh mục', '']]
      .concat(OUT_CATS.map(c => [c, '']));
    st.getRange(1, 1, rows.length, 2).setValues(rows);
    st.getRange('A1:B1').setFontWeight('bold').setBackground('#1240e0').setFontColor('#ffffff');
    st.getRange('A5').setFontWeight('bold');
    st.getRange('B6:B' + (5 + OUT_CATS.length)).setNumberFormat('#,##0');
    st.setColumnWidth(1, 230); st.setColumnWidth(2, 200);
  }
  const s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (s1 && ss.getSheets().length > 2 && s1.getLastRow() === 0) ss.deleteSheet(s1);
  SpreadsheetApp.getUi && safeAlert_('Xong! Mã gia đình: ' + st.getRange('B2').getValue() + '\nBây giờ vào Triển khai → Tùy chọn triển khai mới → Ứng dụng web.');
}

function safeAlert_(m) { try { SpreadsheetApp.getUi().alert(m); } catch (e) { Logger.log(m); } }

function doGet(e) {
  let out;
  try {
    const p = JSON.parse((e && e.parameter && e.parameter.p) || '{}');
    out = handle_(p);
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  let out;
  try { out = handle_(JSON.parse(e.postData.contents || '{}')); }
  catch (err) { out = { ok: false, error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function settings_() {
  const st = SpreadsheetApp.getActive().getSheetByName(SET_SHEET);
  if (!st) throw new Error('Chưa chạy hàm setup trong Apps Script.');
  const v = st.getRange(1, 1, Math.max(st.getLastRow(), 2), 2).getValues();
  const key = String(v[1][1]).trim();
  const members = String(v[2][1] || DEFAULT_MEMBERS).split(',').map(s => s.trim()).filter(Boolean);
  const budgets = {};
  for (let i = 5; i < v.length; i++) {
    const n = Number(v[i][1]);
    if (v[i][0] && n > 0) budgets[String(v[i][0]).trim()] = n;
  }
  return { key, members, budgets };
}

function handle_(p) {
  const s = settings_();
  if (!p.key || String(p.key).trim().toUpperCase() !== s.key.toUpperCase()) return { ok: false, error: 'Sai mã gia đình' };
  const lock = LockService.getScriptLock();
  switch (p.action) {
    case 'ping':
    case 'settings':
      return { ok: true, members: s.members, budgets: s.budgets };
    case 'list':
      return { ok: true, rows: list_(String(p.month || '')), members: s.members, budgets: s.budgets };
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

function txSheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TX_SHEET);
  if (!sh) throw new Error('Chưa chạy hàm setup trong Apps Script.');
  return sh;
}

function list_(month) {
  const sh = txSheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const v = sh.getRange(2, 1, n, TX_HEAD.length).getDisplayValues();
  const raw = sh.getRange(2, 6, n, 1).getValues();
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = v[i];
    if (!r[0]) continue;
    const date = normDate_(r[1]);
    const m = (r[2] || date.slice(0, 7));
    if (month && m !== month) continue;
    out.push({ id: r[0], date: date, month: m, type: r[3] === 'Thu' ? 'thu' : 'chi', cat: r[4], amount: Number(raw[i][0]) || 0, who: r[6], note: r[7], at: r[8] });
  }
  return out;
}

function normDate_(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); // dd/MM/yyyy
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return s;
}

function upsert_(r) {
  const sh = txSheet_();
  const amount = Math.round(Number(r.amount) || 0);
  if (amount <= 0) throw new Error('Số tiền không hợp lệ');
  const date = normDate_(r.date || Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd'));
  const now = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd HH:mm:ss');
  const id = String(r.id || ('t' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)));
  const row = [id, date, date.slice(0, 7), r.type === 'thu' ? 'Thu' : 'Chi', String(r.cat || 'Khác').slice(0, 40), amount, String(r.who || '').slice(0, 40), String(r.note || '').slice(0, 200), now, ''];
  const found = findRow_(sh, id);
  if (found) {
    row[8] = sh.getRange(found, 9).getDisplayValue() || now;
    row[9] = now;
    sh.getRange(found, 1, 1, row.length).setValues([row]);
  } else {
    sh.appendRow(row);
  }
  return { id: id, date: date, month: date.slice(0, 7), type: r.type === 'thu' ? 'thu' : 'chi', cat: row[4], amount: amount, who: row[6], note: row[7], at: row[8] };
}

function findRow_(sh, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1 || !id) return 0;
  const f = sh.getRange(2, 1, n, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}

function remove_(id) {
  const sh = txSheet_();
  const r = findRow_(sh, id);
  if (r) sh.deleteRow(r);
  return !!r;
}

function saveSettings_(p) {
  const st = SpreadsheetApp.getActive().getSheetByName(SET_SHEET);
  if (Array.isArray(p.members) && p.members.length) {
    st.getRange('B3').setValue(p.members.map(s => String(s).trim()).filter(Boolean).slice(0, 12).join(', '));
  }
  if (p.budgets && typeof p.budgets === 'object') {
    const last = Math.max(st.getLastRow(), 6);
    const v = st.getRange(6, 1, last - 5, 2).getValues();
    const seen = {};
    for (let i = 0; i < v.length; i++) {
      const name = String(v[i][0]).trim();
      if (!name) continue;
      seen[name] = 1;
      const n = Number(p.budgets[name]) || '';
      st.getRange(6 + i, 2).setValue(n);
    }
    Object.keys(p.budgets).forEach(k => {
      if (!seen[k] && Number(p.budgets[k]) > 0) st.appendRow([k, Number(p.budgets[k])]);
    });
  }
}
