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

/** Tạo file Google Sheet mới trong Drive của người dùng. */
export async function gsCreate(token, title) {
  const j = await gapi(token, API, {
    properties: { title, locale: 'vi_VN', timeZone: 'Asia/Ho_Chi_Minh' },
    sheets: [
      { properties: { title: 'CHI_TIET', gridProperties: { frozenRowCount: 1, columnCount: 7 } } },
      { properties: { title: 'TONG_HOP', gridProperties: { columnCount: 22 } } }
    ]
  });
  const ids = {};
  for (const s of j.sheets || []) ids[s.properties.title] = s.properties.sheetId;
  return { id: j.spreadsheetId, url: j.spreadsheetUrl, s1: ids.CHI_TIET, s2: ids.TONG_HOP, formatted: false };
}

const MAXM = 24; // số tháng gần nhất trong bảng/biểu đồ theo tháng
/** Ghi lại toàn bộ dữ liệu sổ vào file (ghi đè, nên luôn khớp với app). */
export async function gsSync(token, gs, rows, { bookName = 'Sổ chi tiêu', year = new Date().getFullYear(), now = new Date() } = {}) {
  const S = summarize(rows, year);
  const detail = [HEAD].concat(S.sorted.map(r => [serial(r.date), typeName(r.type), r.cat || '', r.note || '', Number(r.amount) || 0, r.method || '', r.who || '']));
  const months = S.months.slice(-MAXM);
  const stamp = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ' ' + pad(now.getDate()) + '/' + pad(now.getMonth() + 1) + '/' + now.getFullYear();
  const top = [[bookName + ' — tự cập nhật từ app Sổ chi tiêu', '', '', '', '', 'Cập nhật lúc ' + stamp], [],
    ['Tháng', 'Thu', 'Chi', 'Còn lại', '', 'Chi theo nhóm (năm ' + year + ')', 'Số tiền', '% tổng chi', '', 'Theo người (năm ' + year + ')', 'Thu', 'Chi']];
  const n = Math.max(months.length, S.cats.length, S.people.length);
  for (let i = 0; i < n; i++) {
    const m = months[i], c = S.cats[i], p = S.people[i];
    top.push([m ? m.label : '', m ? m.thu : '', m ? m.chi : '', m ? m.thu - m.chi : '', '', c ? c.c : '', c ? c.v : '', c ? c.p : '', '', p ? p.w : '', p ? p.thu : '', p ? p.chi : '']);
  }
  await gapi(token, `${API}/${gs.id}/values:batchClear`, { ranges: ['CHI_TIET!A:G', 'TONG_HOP!A:L'] });
  await gapi(token, `${API}/${gs.id}/values:batchUpdate`, {
    valueInputOption: 'RAW',
    data: [{ range: 'CHI_TIET!A1', values: detail }, { range: 'TONG_HOP!A1', values: top }]
  });
  if (!gs.formatted) {
    const fmt = (sheetId, r0, r1, c0, c1, pattern, type = 'NUMBER') => ({ repeatCell: {
      range: { sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 },
      cell: { userEnteredFormat: { numberFormat: { type, pattern } } }, fields: 'userEnteredFormat.numberFormat' } });
    const bold = (sheetId, r0, r1, c0, c1) => ({ repeatCell: {
      range: { sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 },
      cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
    await gapi(token, `${API}/${gs.id}:batchUpdate`, { requests: [
      fmt(gs.s1, 1, 10000, 0, 1, 'dd/mm/yyyy', 'DATE'), fmt(gs.s1, 1, 10000, 4, 5, '#,##0'), bold(gs.s1, 0, 1, 0, 7),
      fmt(gs.s2, 3, 200, 1, 4, '#,##0'), fmt(gs.s2, 3, 200, 6, 7, '#,##0'), fmt(gs.s2, 3, 200, 7, 8, '0.0%', 'PERCENT'), fmt(gs.s2, 3, 200, 10, 12, '#,##0'),
      bold(gs.s2, 0, 1, 0, 1), bold(gs.s2, 2, 3, 0, 12),
      { updateDimensionProperties: { range: { sheetId: gs.s1, dimension: 'COLUMNS', startIndex: 3, endIndex: 4 }, properties: { pixelSize: 260 }, fields: 'pixelSize' } },
      { addChart: { chart: {
        spec: { title: 'Thu chi theo tháng', basicChart: {
          chartType: 'LINE', legendPosition: 'BOTTOM_LEGEND', headerCount: 1,
          axis: [{ position: 'BOTTOM_AXIS', title: 'Tháng' }, { position: 'LEFT_AXIS', title: 'Đồng' }],
          domains: [{ domain: { sourceRange: { sources: [{ sheetId: gs.s2, startRowIndex: 2, endRowIndex: 3 + MAXM, startColumnIndex: 0, endColumnIndex: 1 }] } } }],
          series: [1, 2].map(c => ({ series: { sourceRange: { sources: [{ sheetId: gs.s2, startRowIndex: 2, endRowIndex: 3 + MAXM, startColumnIndex: c, endColumnIndex: c + 1 }] } }, targetAxis: 'LEFT_AXIS' }))
        } },
        position: { overlayPosition: { anchorCell: { sheetId: gs.s2, rowIndex: 2, columnIndex: 13 } } }
      } } }
    ] });
    gs = { ...gs, formatted: true };
  }
  return { gs, count: detail.length - 1 };
}
