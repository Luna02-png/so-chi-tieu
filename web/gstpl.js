/* Mẫu file Google Sheet "QUẢN LÝ CHI TIÊU" (giống file QUAN_LY_CHI_TIEU của gia đình):
 * DASHBOARD (Xem theo Ngày/Tuần/Tháng/Năm + Xem của: Tất cả/từng người, biểu đồ), THEO_NGUOI, CHI_TIEU (dữ liệu app ghi), DANH_MUC, CHECK.
 * Công thức viết theo locale vi_VN (dấu ";" ngăn đối số, "0,5" là số thập phân).
 * Hàm thuần (không gọi mạng) để kiểm tra được bằng node và trên file Google Sheet thật.
 */
export const TABS = ['DASHBOARD', 'THEO_NGUOI', 'CHI_TIEU', 'DANH_MUC', 'CHECK'];
export const N = 19000;                      // CHI_TIEU dòng 2..N
const NAVY = { red: 0.122, green: 0.306, blue: 0.475 };       // #1F4E79
const LIGHT = { red: 0.863, green: 0.902, blue: 0.945 };      // #DCE6F1
const INPUT = { red: 1, green: 0.949, blue: 0.8 };            // #FFF2CC
const WHITE = { red: 1, green: 1, blue: 1 };
const GREY = { red: 0.42, green: 0.45, blue: 0.5 };
const GREEN = { red: 0.067, green: 0.478, blue: 0.271 };
const RED = { red: 0.784, green: 0.196, blue: 0.122 };
const MONEY = '#,##0;-#,##0;"-"';

// Vùng có tên (named range) cho các cột của CHI_TIEU → công thức ngắn, dễ đọc
export const NAMED = { CT_NGAY: 0, CT_LOAI: 1, CT_NHOM: 2, CT_TIEN: 4, CT_NGUOI: 7 };
const A_ = 'CT_NGAY', B_ = 'CT_LOAI', C_ = 'CT_NHOM', E_ = 'CT_TIEN', H_ = 'CT_NGUOI';
const PER = `${H_};$Z$7`;                    // điều kiện "Xem của" (Z7 = "<>#ALL#" khi xem tất cả)
const KY = `${A_};">="&$C$5;${A_};"<="&$C$6`; // trong kỳ đang xem
const PMASK = `*(((DASHBOARD!$C$7="Tất cả")+(DASHBOARD!$C$7="")+(${H_}=DASHBOARD!$C$7))>0)`;

/* ---------- DASHBOARD ---------- */
function dashboard(title, today) {
  const c = {}, cp = [];
  c.B1 = title;
  c.B3 = 'Xem theo'; c.C3 = 'Tháng'; c.D3 = '◀ chọn Ngày / Tuần / Tháng / Năm';
  c.B4 = 'Chọn ngày'; c.C4 = today; c.D4 = '◀ gõ một ngày bất kỳ trong kỳ muốn xem (vd 01/09/2026 = tháng 9)';
  c.B5 = 'Từ ngày';
  c.C5 = '=IF($C$3="Ngày";$C$4;IF($C$3="Tuần";$C$4-WEEKDAY($C$4;2)+1;IF($C$3="Tháng";DATE(YEAR($C$4);MONTH($C$4);1);DATE(YEAR($C$4);1;1))))';
  c.D5 = '="Kỳ đang xem: "&$C$3&" ("&($C$6-$C$5+1)&" ngày)"';
  c.B6 = 'Đến ngày';
  c.C6 = '=IF($C$3="Ngày";$C$4;IF($C$3="Tuần";$C$5+6;IF($C$3="Tháng";DATE(YEAR($C$4);MONTH($C$4)+1;0);DATE(YEAR($C$4);12;31))))';
  c.D6 = '="Kiểm tra số liệu: "&CHECK!$C$3';
  c.B7 = 'Xem của'; c.C7 = 'Tất cả'; c.D7 = '◀ chọn một người để xem riêng (Tất cả = cả sổ)';
  c.Z7 = '=IF(OR($C$7="";$C$7="Tất cả");"<>#ALL#";$C$7)';
  const who = '&IF(OR($C$7="";$C$7="Tất cả");"";" – "&$C$7)';
  c.B8 = '="TỔNG QUAN (kỳ đang xem"' + who + '&")"';
  c.B9 = 'Tổng thu'; c.C9 = `=SUMIFS(${E_};${B_};"Thu";${KY};${PER})`;
  c.B10 = 'Tổng chi'; c.C10 = `=SUMIFS(${E_};${B_};"Chi";${KY};${PER})`;
  c.B11 = 'Còn lại'; c.C11 = '=C9-C10';
  c.B12 = 'Số giao dịch'; c.C12 = `=COUNTIFS(${KY};${PER})`;
  c.B13 = 'Chi TB/ngày';
  c.C13 = `=IF(COUNTIFS(${KY};${PER})=0;0;C10/MAX(1;MIN($C$6;MAX(${A_}))-$C$5+1))`;
  c.D13 = '(chia cho số ngày từ đầu kỳ đến ngày có giao dịch gần nhất)';
  c.B15 = '="CHI TIÊU THEO NHÓM (kỳ đang xem"' + who + '&")"';
  c.B16 = 'Nhóm'; c.C16 = 'Số tiền'; c.D16 = '% tổng chi';
  // nhóm 1..14: một dòng mẫu (17) rồi chép xuống 18..30; dòng 31 gom phần còn lại nếu danh mục > 15
  c.B17 = '=IFERROR(INDEX(DANH_MUC!$A$2:$A$300;ROW()-16)&"";"")';
  c.C17 = `=IF(B17="";"";SUMIFS(${E_};${B_};"Chi";${C_};B17;${KY};${PER}))`;
  c.D17 = '=IF(OR(B17="";$C$10=0);"";C17/$C$10)';
  cp.push(['B17:D17', 'B18:D30']);
  c.B31 = '=IF(DANH_MUC!$A$17<>"";"Các nhóm khác";DANH_MUC!$A$16&"")';
  c.C31 = `=IF(B31="";"";IF(DANH_MUC!$A$17<>"";$C$10-SUM(C17:C30);SUMIFS(${E_};${B_};"Chi";${C_};B31;${KY};${PER})))`;
  c.D31 = '=IF(OR(B31="";$C$10=0);"";C31/$C$10)';
  c.B32 = 'Tổng'; c.C32 = '=SUM(C17:C31)'; c.D32 = '=IF($C$10=0;0;C32/$C$10)';
  c.B34 = '="THỐNG KÊ THEO NGÀY – THÁNG "&MONTH($C$4)&"/"&YEAR($C$4)' + who;
  c.B35 = 'Ngày'; c.C35 = 'Thu'; c.D35 = 'Chi'; c.E35 = 'Còn lại';
  const D1 = 'DATE(YEAR($C$4);MONTH($C$4);1)', DEND = 'DATE(YEAR($C$4);MONTH($C$4)+1;0)';
  c.B36 = `=IF(${D1}+ROW()-36<=${DEND};${D1}+ROW()-36;"")`;
  c.C36 = `=IF(B36="";"";SUMIFS(${E_};${B_};"Thu";${A_};B36;${PER}))`;
  c.D36 = `=IF(B36="";"";SUMIFS(${E_};${B_};"Chi";${A_};B36;${PER}))`;
  c.E36 = '=IF(B36="";"";C36-D36)';
  cp.push(['B36:E36', 'B37:E66']);
  c.B67 = 'Tổng tháng'; c.C67 = '=SUM(C36:C66)'; c.D67 = '=SUM(D36:D66)'; c.E67 = '=SUM(E36:E66)';
  c.B69 = '="THỐNG KÊ THEO TUẦN (thứ 2 → CN) – THÁNG "&MONTH($C$4)&"/"&YEAR($C$4)' + who;
  c.B70 = 'Tuần'; c.C70 = 'Từ ngày'; c.D70 = 'Đến ngày'; c.E70 = 'Thu'; c.F70 = 'Chi'; c.G70 = 'Chênh lệch';
  const W1 = '(DATE(YEAR($C$4);MONTH($C$4);1)-WEEKDAY(DATE(YEAR($C$4);MONTH($C$4);1);2)+1)';
  c.B71 = '=IF(C71="";"";"Tuần "&(ROW()-70)&" (ISO "&ISOWEEKNUM(C71)&")")';
  c.C71 = `=IF(${W1}+(ROW()-71)*7<=${DEND};${W1}+(ROW()-71)*7;"")`;
  c.D71 = '=IF(C71="";"";C71+6)';
  c.E71 = `=IF(C71="";"";SUMIFS(${E_};${B_};"Thu";${A_};">="&C71;${A_};"<="&D71;${PER}))`;
  c.F71 = `=IF(C71="";"";SUMIFS(${E_};${B_};"Chi";${A_};">="&C71;${A_};"<="&D71;${PER}))`;
  c.G71 = '=IF(C71="";"";E71-F71)';
  cp.push(['B71:G71', 'B72:G76']);
  c.B77 = 'Tổng các tuần'; c.E77 = '=SUM(E71:E76)'; c.F77 = '=SUM(F71:F76)'; c.G77 = '=SUM(G71:G76)';
  c.B78 = 'Tuần đầu/cuối có thể gồm ngày của tháng bên cạnh (tính trọn tuần thứ 2 → CN).';
  c.B80 = '="THỐNG KÊ THEO THÁNG – NĂM "&YEAR($C$4)' + who;
  c.B81 = 'Tháng'; c.C81 = 'Thu'; c.D81 = 'Chi'; c.E81 = 'Chênh lệch';
  c.B82 = '=DATE(YEAR($C$4);ROW()-81;1)';
  c.C82 = `=SUMIFS(${E_};${B_};"Thu";${A_};">="&B82;${A_};"<="&EOMONTH(B82;0);${PER})`;
  c.D82 = `=SUMIFS(${E_};${B_};"Chi";${A_};">="&B82;${A_};"<="&EOMONTH(B82;0);${PER})`;
  c.E82 = '=C82-D82';
  cp.push(['B82:E82', 'B83:E93']);
  c.B94 = 'Cả năm'; c.C94 = '=SUM(C82:C93)'; c.D94 = '=SUM(D82:D93)'; c.E94 = '=SUM(E82:E93)';
  return { c, cp };
}

/* ---------- CHECK (tính lại độc lập bằng SUMPRODUCT, cũng theo "Xem của") ---------- */
function check() {
  const c = {}, SP = (cond, typ) => `=SUMPRODUCT(ISNUMBER(${A_})*(${B_}="${typ}")${cond}${PMASK};${E_})`;
  c.B1 = 'KIỂM TRA TỰ ĐỘNG';
  c.B2 = 'Giá trị A tính lại độc lập từ CHI_TIEU bằng SUMPRODUCT; giá trị B lấy từ DASHBOARD (cùng kỳ và cùng "Xem của").';
  c.B3 = 'Kết quả chung'; c.C3 = '=IF(COUNTIF(F6:F12;"PASS")=7;"PASS (7/7)";"FAIL ("&COUNTIF(F6:F12;"FAIL")&" lỗi – xem sheet CHECK)")';
  c.B5 = 'Kiểm tra'; c.C5 = 'A: Dữ liệu nhập'; c.D5 = 'B: Dashboard'; c.E5 = 'Chênh lệch'; c.F5 = 'Kết quả';
  const rows = [
    ['CHECK 1: Tổng Chi (kỳ đang xem) = Tổng Chi Dashboard', SP(`*(${A_}>=DASHBOARD!$C$5)*(${A_}<=DASHBOARD!$C$6)`, 'Chi'), '=DASHBOARD!$C$10'],
    ['CHECK 2: Tổng Thu (kỳ đang xem) = Tổng Thu Dashboard', SP(`*(${A_}>=DASHBOARD!$C$5)*(${A_}<=DASHBOARD!$C$6)`, 'Thu'), '=DASHBOARD!$C$9'],
    ['CHECK 3: Tổng Chi theo nhóm = Tổng Chi', '=DASHBOARD!$C$10', '=DASHBOARD!$C$32'],
    ['CHECK 4: Tổng Chi theo ngày = Tổng Chi tháng đang chọn', SP(`*(${A_}>=DATE(YEAR(DASHBOARD!$C$4);MONTH(DASHBOARD!$C$4);1))*(${A_}<=DATE(YEAR(DASHBOARD!$C$4);MONTH(DASHBOARD!$C$4)+1;0))`, 'Chi'), '=DASHBOARD!$D$67'],
    ['CHECK 5: Tổng Chi theo tuần = Tổng Chi các tuần đó', SP(`*(${A_}>=DASHBOARD!$C$71)*(${A_}<=MAX(DASHBOARD!$D$71:$D$76))`, 'Chi'), '=DASHBOARD!$F$77'],
    ['CHECK 6: Tổng Chi theo tháng = Tổng Chi cả năm', SP(`*(${A_}>=DATE(YEAR(DASHBOARD!$C$4);1;1))*(${A_}<=DATE(YEAR(DASHBOARD!$C$4);12;31))`, 'Chi'), '=DASHBOARD!$D$94'],
    ['CHECK 7: Dòng dữ liệu thiếu/sai (ngày, loại, số tiền)',
      `=SUMPRODUCT(((${A_}<>"")+(${B_}<>"")+(${C_}<>"")+(${E_}<>"")>0)*(((1-ISNUMBER(${A_}))+((${B_}<>"Thu")*(${B_}<>"Chi"))+(1-ISNUMBER(${E_})))>0))`, 0]
  ];
  rows.forEach((x, i) => {
    const r = 6 + i;
    c['B' + r] = x[0]; c['C' + r] = x[1]; c['D' + r] = x[2]; c['E' + r] = `=C${r}-D${r}`;
    c['F' + r] = i === 6 ? `=IF(C${r}=0;"PASS";"FAIL")` : `=IF(ABS(E${r})<0,5;"PASS";"FAIL")`;
  });
  return c;
}

/* ---------- THEO_NGUOI (như bản Apps Script, người lấy từ DANH_MUC cột G) ---------- */
function theoNguoi() {
  const c = {}, cp = [];
  const P = `${A_};">="&DASHBOARD!$C$5;${A_};"<="&DASHBOARD!$C$6`;
  const NG = 'DANH_MUC!$G$2:$G$60';
  c.B1 = 'CHI TIÊU THEO NGƯỜI';
  c.B2 = 'Tự tính từ tab CHI_TIEU (cột H "Người"). Đổi "Xem theo" / "Chọn ngày" ở DASHBOARD thì mục 1, 2 đổi theo. Danh sách người lấy từ DANH_MUC cột G (app tự cập nhật, tối đa 12 người).';
  c.B3 = 'Kỳ đang xem'; c.C3 = '=DASHBOARD!C3&": "&TEXT(DASHBOARD!C5;"dd/mm/yyyy")&" – "&TEXT(DASHBOARD!C6;"dd/mm/yyyy")';
  c.B5 = '1. TỔNG QUAN THEO NGƯỜI (kỳ đang xem)';
  ['Người', 'Thu', 'Chi', '% tổng chi', 'Số khoản chi', 'Khoản chi lớn nhất'].forEach((t, i) => { c[String.fromCharCode(66 + i) + 6] = t; });
  c.B7 = `=IFERROR(INDEX(${NG};ROW()-6)&"";"")`;
  c.C7 = `=IF($B7="";"";SUMIFS(${E_};${H_};$B7;${B_};"Thu";${P}))`;
  c.D7 = `=IF($B7="";"";SUMIFS(${E_};${H_};$B7;${B_};"Chi";${P}))`;
  c.E7 = '=IF($B7="";"";IF($D$22=0;0;D7/$D$22))';
  c.F7 = `=IF($B7="";"";COUNTIFS(${H_};$B7;${B_};"Chi";${P}))`;
  c.G7 = `=IF($B7="";"";MAXIFS(${E_};${H_};$B7;${B_};"Chi";${P}))`;
  cp.push(['B7:G7', 'B8:G18']);
  c.B19 = '(Chưa ghi tên)';
  c.C19 = `=SUMIFS(${E_};${H_};"";${B_};"Thu";${P})`; c.D19 = `=SUMIFS(${E_};${H_};"";${B_};"Chi";${P})`;
  c.E19 = '=IF($D$22=0;0;D19/$D$22)'; c.F19 = `=COUNTIFS(${H_};"";${B_};"Chi";${P})`; c.G19 = `=MAXIFS(${E_};${H_};"";${B_};"Chi";${P})`;
  c.B20 = '(Tên khác, chưa có trong danh sách)'; c.C20 = '=C22-SUM(C7:C19)'; c.D20 = '=D22-SUM(D7:D19)'; c.E20 = '=IF($D$22=0;0;D20/$D$22)';
  c.B22 = 'Tổng (cả sổ)'; c.C22 = `=SUMIFS(${E_};${B_};"Thu";${P})`; c.D22 = `=SUMIFS(${E_};${B_};"Chi";${P})`;
  c.E22 = '=IF(D22=0;0;1)'; c.F22 = `=COUNTIFS(${B_};"Chi";${P})`;
  // mục 2: người (C..N) × nhóm chi (dòng 26..40); O = chưa ghi tên, P = tổng nhóm
  c.B24 = '2. NGƯỜI × NHÓM CHI (kỳ đang xem)';
  c.B25 = 'Nhóm'; c.C25 = `=IFERROR(INDEX(${NG};COLUMN()-2)&"";"")`; c.O25 = '(Chưa ghi tên)'; c.P25 = 'Tổng nhóm';
  cp.push(['C25', 'D25:N25']);
  c.B26 = '=IFERROR(INDEX(DANH_MUC!$A$2:$A$300;ROW()-25)&"";"")';
  c.C26 = `=IF(OR($B26="";C$25="");"";SUMIFS(${E_};${H_};C$25;${C_};$B26;${B_};"Chi";${P}))`;
  c.O26 = `=IF($B26="";"";SUMIFS(${E_};${H_};"";${C_};$B26;${B_};"Chi";${P}))`;
  c.P26 = `=IF($B26="";"";SUMIFS(${E_};${C_};$B26;${B_};"Chi";${P}))`;
  cp.push(['C26', 'D26:N26'], ['B26:P26', 'B27:P40']);
  c.B41 = 'Tổng'; c.C41 = '=IF(C$25="";"";SUM(C26:C40))'; c.O41 = '=SUM(O26:O40)'; c.P41 = '=SUM(P26:P40)';
  cp.push(['C41', 'D41:N41']);
  // mục 3: chi theo tháng của từng người (dòng 45..56)
  c.B43 = '="3. CHI THEO THÁNG CỦA TỪNG NGƯỜI – NĂM "&YEAR(DASHBOARD!C4)';
  c.B44 = 'Tháng'; c.C44 = `=IFERROR(INDEX(${NG};COLUMN()-2)&"";"")`; c.O44 = '(Chưa ghi tên)'; c.P44 = 'Tổng tháng';
  cp.push(['C44', 'D44:N44']);
  const M = `${A_};">="&$B45;${A_};"<="&EOMONTH($B45;0)`;
  c.B45 = '=DATE(YEAR(DASHBOARD!$C$4);ROW()-44;1)';
  c.C45 = `=IF(C$44="";"";SUMIFS(${E_};${H_};C$44;${B_};"Chi";${M}))`;
  c.O45 = `=SUMIFS(${E_};${H_};"";${B_};"Chi";${M})`;
  c.P45 = `=SUMIFS(${E_};${B_};"Chi";${M})`;
  cp.push(['C45', 'D45:N45'], ['B45:P45', 'B46:P56']);
  c.B57 = 'Cả năm'; c.C57 = '=IF(C$44="";"";SUM(C45:C56))'; c.O57 = '=SUM(O45:O56)'; c.P57 = '=SUM(P45:P56)';
  cp.push(['C57', 'D57:N57']);
  return { c, cp };
}

function chiTieuHead() {
  return {
    A1: 'Ngày', B1: 'Loại', C1: 'Nhóm', D1: 'Nội dung', E1: 'Số tiền', F1: 'Phương thức', G1: 'Ghi chú', H1: 'Người',
    J1: NOTE_J1,
    Z1: 'Mã dòng (app)'
  };
}
function danhMucHead() { return { A1: 'Nhóm chi', C1: 'Nhóm thu', E1: 'Phương thức', G1: 'Người', I1: 'Xem của (danh sách chọn)' }; }

/* ---------- chuyển {A1: giá trị} → updateCells ---------- */
function a1(ref) { const m = /^([A-Z]+)(\d+)$/.exec(ref); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return [Number(m[2]) - 1, c - 1]; }
function cellOf(v) {
  if (typeof v === 'number') return { userEnteredValue: { numberValue: v } };
  if (typeof v === 'string' && v[0] === '=') return { userEnteredValue: { formulaValue: v } };
  return { userEnteredValue: { stringValue: String(v) } };
}
export function cellsToRequest(sheetId, cells) {
  const grid = [];
  for (const [ref, v] of Object.entries(cells)) {
    const [r, c] = a1(ref);
    (grid[r] = grid[r] || [])[c] = v;
  }
  const rows = [];
  for (let r = 0; r < grid.length; r++) {
    const g = grid[r] || [], values = [];
    for (let c = 0; c < g.length; c++) values.push(g[c] === undefined ? {} : cellOf(g[c]));
    rows.push(values.length ? { values } : {});
  }
  return { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows, fields: 'userEnteredValue' } };
}

function gr(sheetId, a1range) {
  const [p, q] = a1range.split(':'); const [r0, c0] = a1(p); const [r1, c1] = a1(q || p);
  return { sheetId, startRowIndex: r0, endRowIndex: r1 + 1, startColumnIndex: c0, endColumnIndex: c1 + 1 };
}
const copies = (sheetId, list) => list.map(([from, to]) => ({ copyPaste: { source: gr(sheetId, from), destination: gr(sheetId, to), pasteType: 'PASTE_FORMULA' } }));

/* ---------- định dạng ---------- */
const R = (sheetId, r0, r1, c0, c1) => ({ sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 });
const fmt = (range, f, fields) => ({ repeatCell: { range, cell: { userEnteredFormat: f }, fields: fields.split(',').map(f => 'userEnteredFormat.' + f).join(',') } });
const num = (range, pattern, type = 'NUMBER') => fmt(range, { numberFormat: { type, pattern } }, 'numberFormat');
const head = range => fmt(range, { backgroundColor: NAVY, horizontalAlignment: 'CENTER', textFormat: { bold: true, foregroundColor: WHITE } }, 'backgroundColor,horizontalAlignment,textFormat');
const total = range => fmt(range, { backgroundColor: LIGHT, textFormat: { bold: true } }, 'backgroundColor,textFormat');
const bold = (range, color, size) => fmt(range, { textFormat: Object.assign({ bold: true }, color ? { foregroundColor: color } : {}, size ? { fontSize: size } : {}) }, 'textFormat');
const note = range => fmt(range, { textFormat: { italic: true, foregroundColor: GREY, fontSize: 9 } }, 'textFormat');
const width = (sheetId, c0, c1, px) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c0, endIndex: c1 }, properties: { pixelSize: px }, fields: 'pixelSize' } });
const hideCol = (sheetId, c) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c, endIndex: c + 1 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
const box = range => {
  const s = { style: 'SOLID', color: { red: 0.8, green: 0.83, blue: 0.88 } };
  return { updateBorders: { range, top: s, bottom: s, left: s, right: s, innerHorizontal: s, innerVertical: s } };
};
const merge = range => ({ mergeCells: { range, mergeType: 'MERGE_ALL' } });
const grid = (sheetId, props, fields) => ({ updateSheetProperties: { properties: { sheetId, gridProperties: props }, fields: fields.split(',').map(f => 'gridProperties.' + f).join(',') } });
const src = (sheetId, r0, r1, c) => ({ sourceRange: { sources: [R(sheetId, r0, r1, c, c + 1)] } });
function chart(sheetId, title, type, r0, r1, seriesCols, anchorRow, w, legend) {
  return { addChart: { chart: {
    spec: { title, basicChart: {
      chartType: type, legendPosition: legend || 'BOTTOM_LEGEND', headerCount: 1,
      domains: [{ domain: src(sheetId, r0, r1, 1) }],
      series: seriesCols.map(c => Object.assign({ series: src(sheetId, r0, r1, c), targetAxis: type === 'BAR' ? 'BOTTOM_AXIS' : 'LEFT_AXIS' }))
    } },
    position: { overlayPosition: { anchorCell: { sheetId, rowIndex: anchorRow, columnIndex: 8 }, widthPixels: w, heightPixels: 340 } }
  } } };
}

/** Biểu đồ thu – chi theo tuần (bảng tuần B70:G76) — thêm ở 2.7, file cũ được bổ sung khi đồng bộ. */
export function weeklyChart(D) { return chart(D, 'Thu – Chi theo tuần', 'COLUMN', 69, 76, [4, 5], 51, 680, 'RIGHT_LEGEND'); }

/**
 * Toàn bộ yêu cầu dựng mẫu (1 lần, trên file đã có đủ 5 tab).
 * ids: {DASHBOARD: sheetId, ...}; opt: {title, today (số ngày kiểu Sheets), group (sổ nhóm), ownerEmail}
 */
export function setupRequests(ids, { title, today, group = false, ownerEmail = '' }) {
  const D = ids.DASHBOARD, T = ids.THEO_NGUOI, X = ids.CHI_TIEU, M = ids.DANH_MUC, K = ids.CHECK;
  const q = [];
  // kích thước lưới phải có trước vùng có tên
  q.push(grid(X, { rowCount: N, columnCount: 26, frozenRowCount: 1 }, 'rowCount,columnCount,frozenRowCount'));
  for (const [name, c] of Object.entries(NAMED)) q.push({ addNamedRange: { namedRange: { name, range: R(X, 1, N, c, c + 1) } } });
  q.push(grid(D, { rowCount: 100, columnCount: 26, frozenRowCount: 7, hideGridlines: true }, 'rowCount,columnCount,frozenRowCount,hideGridlines'));
  q.push(grid(T, { rowCount: 60, columnCount: 17, frozenRowCount: 3 }, 'rowCount,columnCount,frozenRowCount'));
  q.push(grid(M, { rowCount: 300, columnCount: 10, frozenRowCount: 1 }, 'rowCount,columnCount,frozenRowCount'));
  q.push(grid(K, { rowCount: 20, columnCount: 8, hideGridlines: true }, 'rowCount,columnCount,hideGridlines'));
  // nội dung
  q.push(cellsToRequest(X, chiTieuHead()));
  q.push(cellsToRequest(M, danhMucHead()));
  const dsh = dashboard(title, today), tn = theoNguoi();
  q.push(cellsToRequest(D, dsh.c), ...copies(D, dsh.cp));
  q.push(cellsToRequest(T, tn.c), ...copies(T, tn.cp));
  q.push(cellsToRequest(K, check()));

  // DASHBOARD
  q.push(width(D, 0, 1, 18), width(D, 1, 2, 170), width(D, 2, 7, 110), width(D, 7, 8, 18));
  q.push(merge(R(D, 0, 1, 1, 7)), merge(R(D, 12, 13, 3, 7)), merge(R(D, 77, 78, 1, 7)));
  q.push(fmt(R(D, 0, 1, 1, 7), { backgroundColor: NAVY, horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE', textFormat: { bold: true, fontSize: 16, foregroundColor: WHITE } }, 'backgroundColor,horizontalAlignment,verticalAlignment,textFormat'));
  q.push({ updateDimensionProperties: { range: { sheetId: D, dimension: 'ROWS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 44 }, fields: 'pixelSize' } });
  q.push(bold(R(D, 2, 13, 1, 2)));
  q.push(fmt(R(D, 2, 4, 2, 3), { backgroundColor: INPUT, textFormat: { bold: true } }, 'backgroundColor,textFormat'));
  q.push(fmt(R(D, 6, 7, 2, 3), { backgroundColor: INPUT, textFormat: { bold: true } }, 'backgroundColor,textFormat'));
  q.push(note(R(D, 2, 5, 3, 4)), note(R(D, 6, 7, 3, 4)), note(R(D, 12, 13, 3, 4)), note(R(D, 77, 78, 1, 2)));
  q.push(bold(R(D, 5, 6, 3, 4), GREEN));
  q.push(num(R(D, 3, 6, 2, 3), 'dd/mm/yyyy', 'DATE'));
  for (const r of [7, 14, 33, 68, 79]) q.push(bold(R(D, r, r + 1, 1, 2), NAVY, 11));
  q.push(head(R(D, 15, 16, 1, 4)), head(R(D, 34, 35, 1, 5)), head(R(D, 69, 70, 1, 7)), head(R(D, 80, 81, 1, 5)));
  q.push(total(R(D, 31, 32, 1, 4)), total(R(D, 66, 67, 1, 5)), total(R(D, 76, 77, 1, 7)), total(R(D, 93, 94, 1, 5)));
  q.push(num(R(D, 8, 13, 2, 3), MONEY), num(R(D, 16, 32, 2, 3), MONEY), num(R(D, 16, 32, 3, 4), '0.0%', 'PERCENT'));
  q.push(num(R(D, 35, 66, 1, 2), 'dd/mm/yyyy', 'DATE'), num(R(D, 35, 67, 2, 5), MONEY));
  q.push(num(R(D, 70, 76, 2, 4), 'dd/mm/yyyy', 'DATE'), num(R(D, 70, 77, 4, 7), MONEY));
  q.push(num(R(D, 81, 93, 1, 2), 'mm/yyyy', 'DATE'), num(R(D, 81, 94, 2, 5), MONEY));
  q.push(box(R(D, 8, 13, 1, 3)), box(R(D, 15, 32, 1, 4)), box(R(D, 34, 67, 1, 5)), box(R(D, 69, 77, 1, 7)), box(R(D, 80, 94, 1, 5)));
  q.push(hideCol(D, 25));
  // ô chọn
  q.push({ setDataValidation: { range: R(D, 2, 3, 2, 3), rule: { condition: { type: 'ONE_OF_LIST', values: ['Ngày', 'Tuần', 'Tháng', 'Năm'].map(v => ({ userEnteredValue: v })) }, strict: true, showCustomUi: true } } });
  q.push({ setDataValidation: { range: R(D, 3, 4, 2, 3), rule: { condition: { type: 'DATE_IS_VALID' }, strict: true } } });
  q.push({ setDataValidation: { range: R(D, 6, 7, 2, 3), rule: { condition: { type: 'ONE_OF_RANGE', values: [{ userEnteredValue: '=DANH_MUC!$I$2:$I$60' }] }, strict: true, showCustomUi: true } } });
  // kết quả kiểm tra đỏ khi FAIL
  q.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [R(D, 5, 6, 3, 4)], booleanRule: { condition: { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'FAIL' }] }, format: { textFormat: { foregroundColor: RED, bold: true } } } } } });
  // biểu đồ (giống file mẫu)
  q.push(chart(D, 'Chi tiêu theo nhóm', 'BAR', 15, 31, [2], 14, 566, 'NO_LEGEND'));
  q.push(chart(D, 'Thu – Chi theo ngày', 'COLUMN', 34, 66, [2, 3], 33, 680, 'RIGHT_LEGEND'));
  q.push(weeklyChart(D));
  q.push(chart(D, 'Thu nhập vs Chi tiêu theo tháng', 'COLUMN', 80, 93, [2, 3], 68, 680, 'RIGHT_LEGEND'));

  // CHI_TIEU
  q.push(head(R(X, 0, 1, 0, 8)), head(R(X, 0, 1, 25, 26)), note(R(X, 0, 1, 9, 10)));
  q.push(num(R(X, 1, N, 0, 1), 'dd/mm/yyyy', 'DATE'), num(R(X, 1, N, 4, 5), '#,##0'));
  q.push(width(X, 0, 3, 100), width(X, 3, 4, 240), width(X, 4, 8, 110), width(X, 9, 10, 520));
  // DANH_MUC
  q.push(head(R(M, 0, 1, 0, 1)), head(R(M, 0, 1, 2, 3)), head(R(M, 0, 1, 4, 5)), head(R(M, 0, 1, 6, 7)), head(R(M, 0, 1, 8, 9)));
  q.push(width(M, 0, 9, 140));
  // THEO_NGUOI
  q.push(width(T, 0, 1, 18), width(T, 1, 2, 230), width(T, 2, 16, 105));
  q.push(bold(R(T, 0, 1, 1, 2), NAVY, 16), note(R(T, 1, 2, 1, 2)));
  for (const r of [4, 23, 42]) q.push(bold(R(T, r, r + 1, 1, 2), NAVY, 11));
  q.push(head(R(T, 5, 6, 1, 7)), head(R(T, 24, 25, 1, 16)), head(R(T, 43, 44, 1, 16)));
  q.push(total(R(T, 21, 22, 1, 7)), total(R(T, 40, 41, 1, 16)), total(R(T, 56, 57, 1, 16)));
  q.push(num(R(T, 6, 22, 2, 4), MONEY), num(R(T, 6, 22, 4, 5), '0.0%', 'PERCENT'), num(R(T, 6, 22, 6, 7), MONEY));
  q.push(num(R(T, 25, 41, 2, 16), MONEY), num(R(T, 44, 57, 2, 16), MONEY), num(R(T, 44, 56, 1, 2), 'mm/yyyy', 'DATE'));
  q.push(box(R(T, 5, 22, 1, 7)), box(R(T, 24, 41, 1, 16)), box(R(T, 43, 57, 1, 16)));
  // CHECK
  q.push(width(K, 0, 1, 18), width(K, 1, 2, 420), width(K, 2, 6, 130));
  q.push(bold(R(K, 0, 1, 1, 2), NAVY, 14), note(R(K, 1, 2, 1, 2)), bold(R(K, 2, 3, 1, 3)));
  q.push(head(R(K, 4, 5, 1, 6)), num(R(K, 5, 12, 2, 5), MONEY), box(R(K, 4, 12, 1, 6)));
  q.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [R(K, 5, 12, 5, 6), R(K, 2, 3, 2, 3)], booleanRule: { condition: { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'FAIL' }] }, format: { textFormat: { foregroundColor: RED, bold: true } } } } } });
  q.push({ addConditionalFormatRule: { index: 1, rule: { ranges: [R(K, 5, 12, 5, 6), R(K, 2, 3, 2, 3)], booleanRule: { condition: { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'PASS' }] }, format: { textFormat: { foregroundColor: GREEN, bold: true } } } } } });

  // Khoá: dữ liệu do app ghi. Sổ nhóm: chỉ chủ sổ sửa được, thành viên chỉ đổi được 3 ô chọn ở DASHBOARD.
  const editors = group && ownerEmail ? { users: [ownerEmail] } : undefined;
  for (const [name, sid] of Object.entries(ids)) {
    const pr = { range: { sheetId: sid }, description: 'App Sổ chi tiêu tự cập nhật', warningOnly: !group };
    if (sid === D) pr.unprotectedRanges = [R(D, 2, 4, 2, 3), R(D, 6, 7, 2, 3)];
    if (editors) pr.editors = editors;
    q.push({ addProtectedRange: { protectedRange: pr } });
    void name;
  }
  return q;
}

/* ---------- dữ liệu (ghi đè mỗi lần đồng bộ, sau khi đã lấy thay đổi trong file về app — xem mergeSheet) ---------- */
export const NOTE_J1 = '📝 Sửa, thêm dòng hoặc xoá dòng ở tab này rồi bấm "Đồng bộ ngay" trong app (Cài đặt › Google Sheet & Excel): app lấy thay đổi về sổ rồi cập nhật lại file. Dòng mới để trống cột Z; không sửa cột Z (mã dòng của app).';
const uniq = a => { const o = []; for (const x of a) { const s = String(x || '').trim(); if (s && !o.includes(s)) o.push(s); } return o; };
export const serialOf = s => { const [y, m, d] = String(s).split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); };

/** Trả về { clear: [...ranges], data: [{range, values}] } để gửi values:batchClear + values:batchUpdate (RAW). */
export function dataRanges(rows, { catsOut = [], catsIn = [], methods = [], people = [] } = {}) {
  const sorted = rows.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.at || '') < String(b.at || '') ? -1 : 1));
  const main = sorted.map(r => [serialOf(r.date), r.type === 'thu' ? 'Thu' : 'Chi', r.cat || '', r.note || '', Number(r.amount) || 0, r.method || '', '', r.who || '']);
  const idsCol = sorted.map(r => [r.id || '']);
  const out = uniq(catsOut.concat(sorted.filter(r => r.type !== 'thu').map(r => r.cat)));
  const inn = uniq(catsIn.concat(sorted.filter(r => r.type === 'thu').map(r => r.cat)));
  const meth = uniq(methods.concat(sorted.map(r => r.method)));
  const ppl = uniq(people.concat(sorted.map(r => r.who)));
  const colv = a => a.map(x => [x]);
  const data = [
    { range: 'DANH_MUC!A2', values: colv(out) }, { range: 'DANH_MUC!C2', values: colv(inn) },
    { range: 'DANH_MUC!E2', values: colv(meth) }, { range: 'DANH_MUC!G2', values: colv(ppl) },
    { range: 'DANH_MUC!I2', values: colv(['Tất cả'].concat(ppl)) }
  ];
  if (main.length) data.push({ range: 'CHI_TIEU!A2', values: main }, { range: 'CHI_TIEU!Z2', values: idsCol });
  data.push({ range: 'CHI_TIEU!J1', values: [[NOTE_J1]] });   // file cũ cũng đổi lời nhắc (trước: "sửa ở đây sẽ bị ghi đè")
  return {
    clear: [`CHI_TIEU!A2:H${N}`, `CHI_TIEU!Z2:Z${N}`, 'DANH_MUC!A2:A300', 'DANH_MUC!C2:C300', 'DANH_MUC!E2:E300', 'DANH_MUC!G2:G300', 'DANH_MUC!I2:I300'],
    data, count: main.length, people: ppl
  };
}

/* ---------- đọc thay đổi trong file về app (#60) ---------- */
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const noDia = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const p2 = n => String(n).padStart(2, '0');
export const ymdOfSerial = n => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
function dateCell(v) {
  if (typeof v === 'number' && isFinite(v)) return v > 20000 && v < 80000 ? ymdOfSerial(v) : '';
  const t = String(v == null ? '' : v).trim(); let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + p2(+m[2]) + '-' + p2(+m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);   // dd/mm/yyyy (kiểu Việt Nam)
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return m[3] + '-' + p2(+m[2]) + '-' + p2(+m[1]);
  return '';
}
function amtCell(v) {
  if (typeof v === 'number') return r2(v);
  let t = String(v == null ? '' : v).replace(/[^\d.,-]/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');                 // 1.234,5 (Việt Nam)
  else if ((t.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(t)) t = t.replace(/\./g, '');   // 1.234.000 / 50.000
  const n = Number(t); return isFinite(n) ? r2(n) : NaN;
}
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
/** Các dòng tab CHI_TIEU (A2:Z, giá trị thô) → [{ line, id, date, type, cat, note, amount, method, who }]; bỏ dòng trống. */
export function sheetRowsOf(values) {
  const out = [];
  (values || []).forEach((v, i) => {
    v = v || [];
    if (!v.slice(0, 8).some(x => String(x == null ? '' : x).trim() !== '')) return;
    out.push({
      line: i + 2, id: txt(v[25], 80), date: dateCell(v[0]), type: noDia(v[1]).trim().startsWith('thu') ? 'thu' : 'chi',
      cat: txt(v[2], 60), note: [txt(v[3], 300), txt(v[6], 300)].filter(Boolean).join(' · ').slice(0, 300),
      amount: amtCell(v[4]), method: txt(v[5], 40), who: txt(v[7], 60)
    });
  });
  return out;
}
/** Dấu vân tay 1 khoản đúng như app ghi ra file (để biết dòng trong file có bị sửa không). */
export function sheetSig(r) {
  const s = [serialOf(r.date), r.type === 'thu' ? 'Thu' : 'Chi', txt(r.cat, 60), txt(r.note, 300), r2(r.amount), txt(r.method, 40), txt(r.who, 60)].join('\u0001');
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }   // FNV-1a (cất gọn trong máy)
  return (h >>> 0).toString(36) + s.length.toString(36);
}
/**
 * So file với app (#60). base = { id: sheetSig } lúc app ghi file lần trước (trên máy này); chưa có (lần đầu) → null.
 * - Dòng có mã app, khác app: file đổi so với lần ghi trước (hoặc chưa có base và khoản trong app không vừa sửa trong `recentMs`) → lấy theo file.
 * - Dòng không có mã (hoặc mã trùng dòng trên — dòng chép): khoản mới. Dòng có mã lạ (không có trong app) → bỏ qua (khoản app đã xoá).
 * - Mã có trong base, có trong app (app không sửa từ lần ghi trước) mà file không còn → người dùng xoá dòng → xoá trong app.
 * - Dòng hỏng (không có ngày hoặc số tiền ≤ 0) → bỏ qua, báo số dòng; lần ghi sau app viết lại từ dữ liệu app.
 * Trả { upd: [khoản đã sửa], add: [khoản mới (chưa có mã)], del: [mã], bad: [số dòng], rows: số dòng hợp lệ }.
 */
export function mergeSheet(app, sheet, base, { now = Date.now(), recentMs = 120000 } = {}) {
  const byId = new Map((app || []).map(r => [r.id, r])), seen = new Set(), upd = [], add = [], bad = [];
  let rows = 0;
  for (const x of sheet || []) {
    const valid = !!x.date && x.amount > 0;
    if (valid) rows++;
    const fresh = () => ({ date: x.date, type: x.type, cat: x.cat || 'Khác', note: x.note, amount: x.amount, method: x.method, who: x.who, line: x.line });
    if (x.id && byId.has(x.id) && !seen.has(x.id)) {
      seen.add(x.id);
      const a = byId.get(x.id);
      if (!valid) { if (a.date && Number(a.amount) > 0) bad.push(x.line); continue; }   // khoản trong sổ vốn thiếu ngày (nhập từ Sheet cũ) → không báo
      const sx = sheetSig({ ...x, cat: x.cat || a.cat });
      if (sx === sheetSig(a)) continue;
      const changed = base ? base[x.id] !== sx : !(a.updatedAt && now - Date.parse(a.updatedAt) < recentMs);
      if (!changed) continue;   // app vừa sửa, file còn bản cũ → giữ app
      const n = { ...a, date: x.date, type: x.type, cat: x.cat || a.cat, note: x.note, amount: x.amount, method: x.method, who: x.who };
      if (n.cat !== a.cat) delete n.mix;
      if (a.tset && n.date !== a.date) {   // #88 khoản đã chọn Giờ mà sửa ngày trong file → giữ giờ đó, chuyển sang ngày mới (như sửa trong app)
        const o = new Date(a.at), m = String(n.date).split('-').map(Number), t = new Date(m[0], m[1] - 1, m[2], o.getHours(), o.getMinutes());
        if (!isNaN(t) && !isNaN(o)) n.at = t.toISOString();
      }
      upd.push(n);
    } else if (!x.id || seen.has(x.id)) {
      if (valid) add.push(fresh()); else bad.push(x.line);
    }
  }
  const del = [];
  if (base) for (const id of Object.keys(base)) { const a = byId.get(id); if (a && !seen.has(id) && sheetSig(a) === base[id]) del.push(id); }
  return { upd, add, del, bad, rows };
}
