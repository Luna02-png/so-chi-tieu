// Xuất Excel (.xlsx) và Google Sheet một chạm (Sheets API, quyền drive.file).
import * as XLSX from 'xlsx';

const pad = x => ('0' + x).slice(-2);
const HEAD = ['Ngày', 'Loại', 'Nhóm', 'Nội dung', 'Số tiền', 'Phương thức', 'Người'];

/** Sắp xếp + gom số liệu dùng chung cho Excel và Google Sheet. */
export function summarize(rows, year) {
  const sorted = rows.slice().sort((a, b) => (a.date + (a.at || '')).localeCompare(b.date + (b.at || '')));
  const byMonth = {}, byCat = {}, byWho = {};
  for (const r of sorted) {
    const amt = Number(r.amount) || 0, m = String(r.date).slice(0, 7);
    (byMonth[m] = byMonth[m] || { thu: 0, chi: 0 })[r.type === 'thu' ? 'thu' : 'chi'] += amt;
    if (String(r.date).slice(0, 4) !== String(year)) continue;
    if (r.type !== 'thu') byCat[r.cat || 'Khác'] = (byCat[r.cat || 'Khác'] || 0) + amt;
    const w = r.who || '(Chưa ghi tên)';
    (byWho[w] = byWho[w] || { thu: 0, chi: 0 })[r.type === 'thu' ? 'thu' : 'chi'] += amt;
  }
  const months = Object.keys(byMonth).sort().map(m => ({ m, label: m.slice(5) + '/' + m.slice(0, 4), ...byMonth[m] }));
  const totalChi = Object.values(byCat).reduce((a, b) => a + b, 0);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ c, v, p: totalChi ? v / totalChi : 0 }));
  const people = Object.entries(byWho).sort((a, b) => b[1].chi - a[1].chi).map(([w, x]) => ({ w, ...x }));
  return { sorted, months, cats, people, totalChi };
}

const typeName = t => (t === 'thu' ? 'Thu' : 'Chi');
const ymd2date = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
/** Số ngày kiểu bảng tính (mốc 30/12/1899) — Google Sheets hiểu là ngày. */
export const serial = s => { const [y, m, d] = String(s).split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); };

/* ---------------- Excel ---------------- */
export function buildXlsx(rows, { bookName = 'Sổ chi tiêu', scopeLabel = '', year = new Date().getFullYear() } = {}) {
  const S = summarize(rows, year);
  const wb = XLSX.utils.book_new();

  const detail = [HEAD].concat(S.sorted.map(r => [ymd2date(r.date), typeName(r.type), r.cat || '', r.note || '', Number(r.amount) || 0, r.method || '', r.who || '']));
  const ws1 = XLSX.utils.aoa_to_sheet(detail, { cellDates: true });
  for (let i = 1; i < detail.length; i++) {
    const a = ws1[XLSX.utils.encode_cell({ r: i, c: 0 })]; if (a) a.z = 'dd/mm/yyyy';
    const e = ws1[XLSX.utils.encode_cell({ r: i, c: 4 })]; if (e) e.z = '#,##0';
  }
  ws1['!cols'] = [{ wch: 12 }, { wch: 6 }, { wch: 16 }, { wch: 32 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
  ws1['!autofilter'] = { ref: 'A1:G' + Math.max(1, detail.length) };
  XLSX.utils.book_append_sheet(wb, ws1, 'Chi tiết');

  const sum = [[bookName + (scopeLabel ? ' — ' + scopeLabel : '')], [],
    ['Theo tháng', 'Thu', 'Chi', 'Còn lại']].concat(S.months.map(x => [x.label, x.thu, x.chi, x.thu - x.chi]));
  const tot = S.months.reduce((a, x) => ({ thu: a.thu + x.thu, chi: a.chi + x.chi }), { thu: 0, chi: 0 });
  sum.push(['Tổng', tot.thu, tot.chi, tot.thu - tot.chi], []);
  sum.push(['Chi theo nhóm (năm ' + year + ')', 'Số tiền', '% tổng chi']);
  const pctRows = [];
  for (const c of S.cats) { pctRows.push(sum.length); sum.push([c.c, c.v, c.p]); }
  sum.push([], ['Theo người (năm ' + year + ')', 'Thu', 'Chi']);
  for (const p of S.people) sum.push([p.w, p.thu, p.chi]);
  const ws2 = XLSX.utils.aoa_to_sheet(sum);
  for (const k of Object.keys(ws2)) {
    if (k[0] === '!') continue;
    const cell = ws2[k];
    if (typeof cell.v === 'number') cell.z = '#,##0';
  }
  for (const r of pctRows) { const c = ws2[XLSX.utils.encode_cell({ r, c: 2 })]; if (c) c.z = '0.0%'; }
  ws2['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Tổng hợp');
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx', compression: true });
}
export const parseXlsx = b64 => XLSX.read(b64, { type: 'base64', cellDates: true });

/* ---------------- Google Sheet một chạm ---------------- */
import { TABS, setupRequests, dataRanges, serialOf } from './gstpl.js';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';
async function gapi(token, url, body, method = 'POST') {
  const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { }
  if (!r.ok) {
    const e = new Error((j.error && j.error.message) || ('HTTP ' + r.status));
    e.status = r.status; throw e;
  }
  return j;
}

/** Tạo file Google Sheet mới (5 tab giống mẫu QUAN_LY_CHI_TIEU) trong Drive của người dùng. */
export async function gsCreate(token, title) {
  const j = await gapi(token, API, {
    properties: { title, locale: 'vi_VN', timeZone: 'Asia/Ho_Chi_Minh' },
    sheets: TABS.map(t => ({ properties: { title: t } }))
  });
  const ids = {};
  for (const s of j.sheets || []) ids[s.properties.title] = s.properties.sheetId;
  return { id: j.spreadsheetId, url: j.spreadsheetUrl, ids, v: 0 };
}

const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

/** Dựng mẫu (công thức, định dạng, biểu đồ, khoá) nếu file chưa có. File bản cũ (CHI_TIET/TONG_HOP) được nâng cấp tại chỗ. */
async function ensureTemplate(token, gs, opt) {
  if (gs.v === 2) return gs;
  const meta = await gapi(token, `${API}/${gs.id}?fields=sheets.properties(sheetId,title),namedRanges(name)`, null, 'GET');
  const have = {};
  for (const s of meta.sheets || []) have[s.properties.title] = s.properties.sheetId;
  const done = (meta.namedRanges || []).some(n => n.name === 'CT_NGAY') && TABS.every(t => t in have);
  const ids = {};
  if (!done) {
    const add = TABS.filter(t => !(t in have)).map(t => ({ addSheet: { properties: { title: t } } }));
    if (add.length) {
      const r = await gapi(token, `${API}/${gs.id}:batchUpdate`, { requests: add });
      for (const x of r.replies || []) if (x.addSheet) have[x.addSheet.properties.title] = x.addSheet.properties.sheetId;
    }
    for (const t of TABS) ids[t] = have[t];
    const old = ['CHI_TIET', 'TONG_HOP'].filter(t => t in have).map(t => ({ deleteSheet: { sheetId: have[t] } }));
    await gapi(token, `${API}/${gs.id}:batchUpdate`, { requests: setupRequests(ids, opt).concat(old) });
  } else for (const t of TABS) ids[t] = have[t];
  return { ...gs, ids, v: 2, formatted: true };
}

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
/** Sổ nhóm: chia sẻ file cho email các thành viên (quyền sửa, nhưng các tab đã khoá, chỉ đổi được ô chọn ở DASHBOARD); ai bị mời ra thì gỡ quyền. */
export async function gsShare(token, gs, emails, { bookName = '', ownerName = '' } = {}) {
  const want = [...new Set(emails.map(e => String(e || '').trim().toLowerCase()).filter(e => /@/.test(e)))].sort();
  const had = (gs.shared || []).slice().sort();
  if (want.join(',') === had.join(',')) return gs;
  const list = await gapi(token, `${DRIVE}/${gs.id}/permissions?fields=permissions(id,emailAddress,role)`, null, 'GET');
  const perms = list.permissions || [];
  const byMail = {};
  for (const p of perms) if (p.emailAddress) byMail[p.emailAddress.toLowerCase()] = p;
  const ok = [];
  const msg = encodeURIComponent((ownerName ? ownerName + ' ' : '') + 'chia sẻ file Google Sheet của sổ "' + bookName + '" (app Sổ chi tiêu tự cập nhật). Ở tab DASHBOARD chọn "Xem của" để xem riêng từng người.');
  for (const e of want) {
    if (byMail[e]) { ok.push(e); continue; }
    try {
      await gapi(token, `${DRIVE}/${gs.id}/permissions?sendNotificationEmail=true&emailMessage=${msg}`, { type: 'user', role: 'writer', emailAddress: e });
      ok.push(e);
    } catch (err) { /* email không hợp lệ / lỗi tạm: lần sau thử lại */ }
  }
  for (const e of had) {
    if (want.includes(e)) continue;
    const p = byMail[e];
    if (p && p.role !== 'owner') { try { await gapi(token, `${DRIVE}/${gs.id}/permissions/${p.id}`, null, 'DELETE'); } catch (err) { ok.push(e); } }
  }
  return { ...gs, shared: ok.sort() };
}

/**
 * Ghi lại toàn bộ dữ liệu sổ vào file (ghi đè, nên luôn khớp với app). Công thức trong file tự tính phần còn lại.
 * opt: { title, group, ownerEmail, ownerName, bookName, catsOut, catsIn, methods, people, share: [email thành viên] }
 */
export async function gsSync(token, gs, rows, opt = {}) {
  const now = opt.now || new Date();
  gs = await ensureTemplate(token, gs, { title: opt.title || 'QUẢN LÝ CHI TIÊU', today: serialOf(ymd(now)), group: !!opt.group, ownerEmail: opt.ownerEmail || '' });
  const d = dataRanges(rows, opt);
  await gapi(token, `${API}/${gs.id}/values:batchClear`, { ranges: d.clear });
  await gapi(token, `${API}/${gs.id}/values:batchUpdate`, { valueInputOption: 'RAW', data: d.data });
  if (opt.group) gs = await gsShare(token, gs, opt.share || [], { bookName: opt.bookName || '', ownerName: opt.ownerName || '' });
  return { gs, count: d.count };
}
