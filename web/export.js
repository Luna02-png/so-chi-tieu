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

/**
 * #72 Bảng "Số dư" (Excel sheet "Số dư", Google Sheet tab SO_DU): Tiền chi tiêu, từng sổ tiết kiệm (lãi suất, lãi đã cộng, đến hạn),
 * tổng; tài khoản ngân hàng theo tin nhắn. b = fundBalances(...) của app; banks = bankBalances(...). Trả mảng hàng (aoa).
 */
export function fundSheet(b, { banks = [], now = new Date(), bookName = '' } = {}) {
  if (!b) return null;
  const dmy = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '';
  const hm = iso => { const d = new Date(iso); return isNaN(d) ? '' : pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
  const ps = (b.pockets || []).filter(p => !p.closed);
  const out = [['SỐ DƯ' + (bookName ? ' — ' + bookName : '') + ' (app tự tính, cập nhật lúc ' + hm(now.toISOString ? now.toISOString() : now) + ')'], [],
    ['Quỹ / Sổ', 'Loại', 'Lãi suất (%/năm)', 'Số dư', 'Lãi đã cộng', 'Đến hạn', 'Ghi chú'],
    ['Tiền chi tiêu', 'Tiền để tiêu', '', Number(b.spend) || 0, '', '', '']];
  for (const p of ps) out.push([p.name, p.kind === 'term' ? 'Có kỳ hạn ' + (p.termM || '?') + ' tháng' : 'Lãi hằng ngày', Number(p.rate) || 0, Number(p.bal) || 0, Number(p.interest) || 0,
    p.kind === 'term' ? dmy(p.maturity) : '', p.kind === 'term' ? 'kỳ này từ ' + dmy(p.start) + (p.renewed ? ' · đã tự gửi tiếp ' + p.renewed + ' kỳ' : '') + ' · lãi đến hạn ≈ ' + (Number(p.atMaturity) || 0).toLocaleString('vi-VN') : '']);
  out.push(['Tổng tiết kiệm', ps.length + ' sổ', '', Number(b.save) || 0, Number(b.interest) || 0, '', ''],
    ['Tổng cộng', 'Tiền chi tiêu + Tiết kiệm', '', Math.round(((Number(b.spend) || 0) + (Number(b.save) || 0)) * 100) / 100, '', '', '']);
  if (banks.length) {
    out.push([], ['Tài khoản ngân hàng (theo tin nhắn)', 'Tài khoản', '', 'Số dư', '', 'Lúc', '']);
    for (const x of banks) out.push([x.bank || 'Ngân hàng', x.acct || '', '', Number(x.bal) || 0, '', hm(x.at), '']);
  }
  return out;
}

/* ---------------- Excel ---------------- */
export function buildXlsx(rows, { bookName = 'Sổ chi tiêu', scopeLabel = '', year = new Date().getFullYear(), funds = null } = {}) {
  const S = summarize(rows, year);
  const wb = XLSX.utils.book_new();

  const detail = [HEAD].concat(S.sorted.map(r => [ymd2date(r.date), typeName(r.type), r.cat || '', r.note || '', Number(r.amount) || 0, r.method || '', r.who || '']));
  const ws1 = XLSX.utils.aoa_to_sheet(detail, { cellDates: true });
  for (let i = 1; i < detail.length; i++) {
    const a = ws1[XLSX.utils.encode_cell({ r: i, c: 0 })]; if (a) a.z = 'dd/mm/yyyy';
    const e = ws1[XLSX.utils.encode_cell({ r: i, c: 4 })]; if (e) e.z = Number.isInteger(e.v) ? '#,##0' : '#,##0.##';   // số lẻ (12,5) vẫn hiện phần lẻ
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
    if (typeof cell.v === 'number') cell.z = Number.isInteger(cell.v) ? '#,##0' : '#,##0.##';
  }
  for (const r of pctRows) { const c = ws2[XLSX.utils.encode_cell({ r, c: 2 })]; if (c) c.z = '0.0%'; }
  ws2['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Tổng hợp');
  if (Array.isArray(funds) && funds.length) {   // #72 sheet "Số dư"
    const ws3 = XLSX.utils.aoa_to_sheet(funds);
    for (const k of Object.keys(ws3)) { if (k[0] === '!') continue; const cell = ws3[k], c = XLSX.utils.decode_cell(k).c; if (typeof cell.v === 'number') cell.z = c === 2 ? '0.##' : Number.isInteger(cell.v) ? '#,##0' : '#,##0.##'; }
    ws3['!cols'] = [{ wch: 30 }, { wch: 22 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 48 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Số dư');
  }
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx', compression: true });
}
export const parseXlsx = b64 => XLSX.read(b64, { type: 'base64', cellDates: true });

/* ---------------- Google Sheet một chạm ---------------- */
import { TABS, N, setupRequests, dataRanges, serialOf, weeklyChart, sheetRowsOf } from './gstpl.js';
export { mergeSheet, sheetSig } from './gstpl.js';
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

/** Đọc tab CHI_TIEU của file (giá trị thô: ngày là số ngày, số tiền là số) → các dòng để so với app (#60).
 *  File bản cũ chưa có tab CHI_TIEU → []. */
export async function gsRead(token, gs) {
  try {
    const j = await gapi(token, `${API}/${gs.id}/values/${encodeURIComponent('CHI_TIEU!A2:Z' + N)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`, null, 'GET');
    return sheetRowsOf(j.values || []);
  } catch (e) { if (e.status === 400) return []; throw e; }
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
  if (gs.v === 3) return gs;
  if (gs.v === 2 && gs.ids && gs.ids.DASHBOARD !== undefined) {   // file 2.4–2.6: bổ sung biểu đồ theo tuần
    await gapi(token, `${API}/${gs.id}:batchUpdate`, { requests: [weeklyChart(gs.ids.DASHBOARD)] });
    return { ...gs, v: 3 };
  }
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
  return { ...gs, ids, v: 3, formatted: true };
}

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
export const FOLDER_NAME = 'A_QUẢN LÝ CHI TIÊU';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Thư mục "A_QUẢN LÝ CHI TIÊU" của app trong Drive (quyền drive.file chỉ ghi được vào thư mục do app tạo): dùng lại nếu đã có, chưa có thì tạo. */
export async function ensureFolder(token, known) {
  if (known) {
    try { const f = await gapi(token, `${DRIVE}/${known}?fields=id,trashed`, null, 'GET'); if (!f.trashed) return known; }
    catch (e) { if (e.status !== 404) throw e; }
  }
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const l = await gapi(token, `${DRIVE}?q=${q}&spaces=drive&fields=files(id)`, null, 'GET');
  if (l.files && l.files.length) return l.files[0].id;
  const c = await gapi(token, `${DRIVE}?fields=id`, { name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' });
  return c.id;
}

/** Chuyển file vào thư mục (bỏ khỏi chỗ cũ). */
export async function moveToFolder(token, fileId, folderId) {
  const f = await gapi(token, `${DRIVE}/${fileId}?fields=parents`, null, 'GET');
  const ps = f.parents || [];
  const rm = ps.filter(p => p !== folderId).join(',');
  if (ps.includes(folderId) && !rm) return;
  await gapi(token, `${DRIVE}/${fileId}?addParents=${folderId}${rm ? '&removeParents=' + rm : ''}&fields=id`, {}, 'PATCH');
}

/** Lưu file Excel vào thư mục trên Drive. */
export async function uploadXlsx(token, folderId, name, b64) {
  const bd = 'sct' + Date.now().toString(36);
  const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folderId] })}\r\n`
    + `--${bd}\r\nContent-Type: ${XLSX_MIME}\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}\r\n--${bd}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + bd }, body });
  const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { }
  if (!r.ok) { const e = new Error((j.error && j.error.message) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return j;
}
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

/** #72 Tab SO_DU: có rồi thì dùng, chưa có thì thêm (định dạng số tiền, cột rộng, dòng tiêu đề đậm). */
async function ensureSoDu(token, gs) {
  if (gs.soDu != null) return gs;
  const meta = await gapi(token, `${API}/${gs.id}?fields=sheets.properties(sheetId,title)`, null, 'GET');
  const hit = (meta.sheets || []).find(x => x.properties.title === 'SO_DU');
  if (hit) return { ...gs, soDu: hit.properties.sheetId };
  const r = await gapi(token, `${API}/${gs.id}:batchUpdate`, { requests: [{ addSheet: { properties: { title: 'SO_DU' } } }] });
  const id = r.replies[0].addSheet.properties.sheetId;
  const col = (c0, c1, pattern) => ({ repeatCell: { range: { sheetId: id, startColumnIndex: c0, endColumnIndex: c1 }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern } } }, fields: 'userEnteredFormat.numberFormat' } });
  await gapi(token, `${API}/${gs.id}:batchUpdate`, { requests: [col(3, 5, '#,##0'), col(2, 3, '0.##'),
    { repeatCell: { range: { sheetId: id, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true, fontSize: 12 } } }, fields: 'userEnteredFormat.textFormat' } },
    { updateDimensionProperties: { range: { sheetId: id, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 240 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: id, dimension: 'COLUMNS', startIndex: 6, endIndex: 7 }, properties: { pixelSize: 380 }, fields: 'pixelSize' } }] });
  return { ...gs, soDu: id };
}

/**
 * Ghi lại toàn bộ dữ liệu sổ vào file (ghi đè, nên luôn khớp với app). Công thức trong file tự tính phần còn lại.
 * opt: { title, group, ownerEmail, ownerName, bookName, catsOut, catsIn, methods, people, share: [email thành viên] }
 */
export async function gsSync(token, gs, rows, opt = {}) {
  const now = opt.now || new Date();
  gs = await ensureTemplate(token, gs, { title: opt.title || 'QUẢN LÝ CHI TIÊU', today: serialOf(ymd(now)), group: !!opt.group, ownerEmail: opt.ownerEmail || '' });
  const d = dataRanges(rows, opt);
  // #72 tab SO_DU (số dư, sổ tiết kiệm, tài khoản ngân hàng theo tin nhắn) — tạo thêm 1 lần, mỗi lần đồng bộ ghi đè
  const fs = Array.isArray(opt.funds) && opt.funds.length ? opt.funds : null;
  if (fs) { try { gs = await ensureSoDu(token, gs); } catch (e) { /* lần sau thử lại */ } }
  const soDu = fs && gs.soDu != null;
  await gapi(token, `${API}/${gs.id}/values:batchClear`, { ranges: soDu ? d.clear.concat(['SO_DU!A1:G80']) : d.clear });
  await gapi(token, `${API}/${gs.id}/values:batchUpdate`, { valueInputOption: 'RAW', data: soDu ? d.data.concat([{ range: 'SO_DU!A1', values: fs.concat([[], ['Tab này app ghi lại mỗi lần đồng bộ (sửa ở đây không đổi sổ). Chỉnh số dư trong app: Cài đặt › Số dư.']]) }]) : d.data });
  // File nằm trong thư mục "A_QUẢN LÝ CHI TIÊU" (file tạo trước đây cũng được chuyển vào)
  if (!gs.folder) {
    try { const f = await ensureFolder(token, opt.folder || ''); await moveToFolder(token, gs.id, f); gs = { ...gs, folder: f }; } catch (e) { /* lần sau thử lại */ }
  }
  if (opt.group) gs = await gsShare(token, gs, opt.share || [], { bookName: opt.bookName || '', ownerName: opt.ownerName || '' });
  return { gs, count: d.count };
}
