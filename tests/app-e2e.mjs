// Kiểm tra trọn app trên Firebase giả lập (Auth + Firestore) với 3 người dùng và Google Sheet giả lập.
// Chạy: npm run test:e2e   (cần: npm run build:web trước)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeSS, load } = require('./harness.js');
const XLSX = require('xlsx');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app/src/main/assets');
const EMU = { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' };
const SHEET_URL = 'https://script.google.com/macros/s/AKfycbTESTSHEET/exec';
const SHOTS = process.env.SHOTS || '/tmp/e2e';
fs.mkdirSync(SHOTS, { recursive: true });

// --- Google Sheet giả lập (chạy Code.gs thật) ---
const ss = makeSS(), G = load(ss); G.setup();
const SKEY = ss.sheets.APP_CAI_DAT.get(2, 2);
const sheetApi = p => JSON.parse(G.doGet({ parameter: { p: JSON.stringify(p) } }).text);
const D = ss.sheets.CHI_TIEU;

// --- phục vụ giao diện app ---
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(5055);

// --- Google Sheets API giả lập (kiểm tra app gọi đúng và ghi đúng dữ liệu) ---
const GS = {}; let gsN = 0; const gsLog = [];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
async function fakeSheets(route) {
  const req = route.request(), url = new URL(req.url()), path = url.pathname;
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  const reply = (status, obj) => route.fulfill({ status, headers: CORS, body: JSON.stringify(obj) });
  if (req.headers()['authorization'] !== 'Bearer TOKEN-ok') return reply(401, { error: { message: 'Invalid Credentials' } });
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  gsLog.push(req.method() + ' ' + path);
  if (path === '/v4/spreadsheets' && req.method() === 'POST') {
    const id = 'SS' + (++gsN);
    const titles = (body.sheets || []).map(x => x.properties.title);
    GS[id] = { title: body.properties.title, locale: body.properties.locale, tabs: Object.fromEntries(titles.map(t => [t, []])), charts: 0, formats: 0 };
    return reply(200, { spreadsheetId: id, spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + id + '/edit', sheets: titles.map((t, i) => ({ properties: { title: t, sheetId: 100 + i } })) });
  }
  let m = path.match(/^\/v4\/spreadsheets\/([^/:]+)\/values:batchClear$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, { error: { message: 'Requested entity was not found.' } }); for (const r of body.ranges) g.tabs[r.split('!')[0]] = []; return reply(200, {}); }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+)\/values:batchUpdate$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, {}); if (body.valueInputOption !== 'RAW') return reply(400, { error: { message: 'bad valueInputOption' } });
    for (const d of body.data) { const tab = d.range.split('!')[0]; if (!(tab in g.tabs)) return reply(400, { error: { message: 'Unable to parse range: ' + d.range } }); g.tabs[tab] = d.values; }
    return reply(200, {}); }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, {});
    for (const r of body.requests) {
      const rng = (r.repeatCell && r.repeatCell.range) || (r.updateDimensionProperties && r.updateDimensionProperties.range);
      if (rng && ![100, 101].includes(rng.sheetId)) return reply(400, { error: { message: 'No grid with id: ' + rng.sheetId } });
      if (r.repeatCell) g.formats++;
      if (r.addChart) { const a = r.addChart.chart.position.overlayPosition.anchorCell; if (a.sheetId !== 101 || a.columnIndex >= 22) return reply(400, { error: { message: 'chart outside grid' } }); g.charts++; }
    }
    return reply(200, {}); }
  return reply(404, { error: { message: 'unknown ' + path } });
}

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const browser = await chromium.launch();

async function openUser(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  pg._errs = [];
  pg.on('pageerror', e => pg._errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|WebChannelConnection/.test(m.text())) pg._errs.push('console: ' + m.text()); });
  await pg.exposeFunction('__server', p => {
    const o = JSON.parse(p);
    if (o._url !== undefined) { if (o._url !== SHEET_URL) return JSON.stringify({ ok: false, error: 'Link chưa đúng' }); delete o._url; }
    if (!o.key) o.key = pg._cfg.key;
    return JSON.stringify(sheetApi(o));
  });
  await pg.exposeFunction('__shared', t => { pg._shared = t; });
  await pg.exposeFunction('__cfgSet', s => { pg._cfg = { ...(pg._cfg || {}), ...JSON.parse(s) }; });
  pg._cfg = { url: '', key: '', name: '', presets: [], notify: false, queue: 0, method: 'Tiền mặt' };
  const token = JSON.stringify({ sub: user.uid, email: user.email, email_verified: true, name: user.name });
  await pg.addInitScript(([emu, token, cfg]) => {
    window.__EMU = emu;
    let C = cfg;
    window.Android = {
      getConfig: () => JSON.stringify(C),
      setConfig: s => { C = { ...C, ...JSON.parse(s) }; window.__cfgSet(s); },
      setNotify: () => {}, readClipboard: () => window.__clip || '', share: t => window.__shared(t),
      googleSignIn: (a, id) => setTimeout(() => window.__cb(id, JSON.stringify({ ok: true, idToken: token })), 10),
      signOut: (a, id) => setTimeout(() => window.__cb(id, '{"ok":true}'), 10),
      shareFile: (j, id) => { window.__file(j); setTimeout(() => window.__cb(id, '{"ok":true}'), 10); },
      openUrl: u => window.__open(u),
      googleAuthorize: (mode, id) => setTimeout(() => window.__cb(id, JSON.stringify(window.__gsDeny ? { ok: false, error: 'Bạn chưa cho phép' } : { ok: true, accessToken: 'TOKEN-ok' })), 10),
      nativeSignIn: (t, id) => { window.__nativeCalls = (window.__nativeCalls || 0) + 1; window.__nativeAfterJs = !!window.DB.authUid(); setTimeout(() => window.__cb(id, '{"ok":true}'), 10); },
      call: (p, id) => window.__server(p).then(r => window.__cb(id, r)),
      add: (r, id) => window.__server(JSON.stringify({ action: 'add', row: JSON.parse(r) })).then(x => window.__cb(id, x)),
      flush: (a, id) => window.__cb(id, '{"ok":true,"left":0}')
    };
  }, [EMU, token, pg._cfg]);
  await pg.route('https://sheets.googleapis.com/**', fakeSheets);
  await pg.exposeFunction('__file', j => { pg._files = (pg._files || []).concat([JSON.parse(j)]); });
  await pg.exposeFunction('__open', u => { pg._opened = u; });
  await pg.goto('http://127.0.0.1:5055/index.html');
  return pg;
}
const text = (pg, sel) => pg.textContent(sel);
const waitText = (pg, sel, re, t = 15000) => pg.waitForFunction(([s, r]) => { const e = document.querySelector(s); return e && new RegExp(r).test(e.textContent); }, [sel, re.source], { timeout: t });
async function addTx(pg, amount, cat, note, who) {
  await pg.click('#tOut');
  await pg.fill('#amt', String(amount));
  await pg.click(`#cats [data-c="${cat}"]`);
  if (who) await pg.selectOption('#who', who);
  await pg.fill('#note', note);
  await pg.click('#save');
}

try {
  console.log('A. Mẹ đăng nhập lần đầu');
  const A = await openUser({ uid: 'me-na', email: 'mena@example.com', name: 'Mẹ Na' });
  await A.waitForSelector('#gLogin', { state: 'visible' });
  ok(await A.isVisible('#gLogin'), 'mở app chưa đăng nhập → thấy nút "Đăng nhập bằng Google"');
  await A.screenshot({ path: SHOTS + '/01-dang-nhap.png' });
  await A.click('#gLogin');
  await waitText(A, '#bookName', /Sổ của Mẹ Na/);
  ok(true, 'đăng nhập xong tự có "Sổ của Mẹ Na" (sổ cá nhân), không phải cài gì');
  ok(await A.evaluate(() => window.__nativeCalls === 1 && window.__nativeAfterJs === true), 'đăng nhập phía Android chạy SAU phần giao diện (không còn lỗi duplicate-raw-id)');
  await addTx(A, '45000', 'Ăn uống', 'ăn trưa');
  await waitText(A, '#list', /45\.000/);
  ok((await text(A, '#sOut')).includes('45.000'), 'ghi khoản chi 45.000 → hiện trong sổ và tổng chi');
  await waitText(A, '#sync', /Đã đồng bộ/);
  ok(true, 'khoản chi đã lưu lên máy chủ (Đã đồng bộ)');
  await A.screenshot({ path: SHOTS + '/02-so-ca-nhan.png' });

  console.log('B. Mẹ tạo sổ gia đình');
  await A.fill('#newBook', 'Sổ nhà mình');
  await A.click('#mkBook');
  await waitText(A, '#bookName', /Sổ nhà mình/);
  ok(true, 'tạo sổ nhóm "Sổ nhà mình" và chuyển sang sổ đó');
  await waitText(A, '#bkCode', /^[A-Z2-9]{8}$/);
  const code = (await text(A, '#bkCode')).trim();
  ok(/^[A-Z2-9]{8}$/.test(code), 'có mã mời 8 ký tự: ' + code);
  ok((await text(A, '#list')).includes('chưa ghi'), 'sổ mới trống, không lẫn khoản của sổ cá nhân');
  await A.click('#shareCode');
  await A.waitForTimeout(200);
  ok((A._shared || '').includes(code), 'nút "Gửi mã mời" tạo tin nhắn có mã để gửi qua Zalo');

  console.log('C. Bố tham gia bằng mã mời');
  const B = await openUser({ uid: 'bo-tuan', email: 'botuan@example.com', name: 'Bố Tuấn' });
  await B.click('#gLogin');
  await waitText(B, '#bookName', /Sổ của Bố Tuấn/);
  ok(true, 'Bố đăng nhập → có sổ cá nhân riêng');
  await B.fill('#joinCode', code.toLowerCase());
  await B.click('#joinBtn');
  await waitText(B, '#bookName', /Sổ nhà mình/);
  ok(true, 'nhập mã (chữ thường vẫn được) → vào "Sổ nhà mình"');
  await B.waitForFunction(() => [...document.querySelectorAll('#who option')].some(o => o.textContent === 'Mẹ Na'));
  ok(true, 'ô "Ai chi" của Bố có tên Mẹ Na');
  await addTx(B, '200000', 'Đi lại', 'đổ xăng', 'Bố Tuấn');
  await waitText(A, '#list', /200\.000/, 20000);
  ok(true, 'Bố ghi 200.000 → máy Mẹ tự hiện ngay, không cần tải lại');
  ok((await text(A, '#byWho')).includes('Bố Tuấn'), 'mục "Chi theo người" bên Mẹ có Bố Tuấn');
  await A.screenshot({ path: SHOTS + '/03-so-chung-may-me.png', fullPage: false });
  await B.screenshot({ path: SHOTS + '/04-so-chung-may-bo.png' });

  console.log('D. Người lạ');
  const C = await openUser({ uid: 'nguoi-la', email: 'la@example.com', name: 'Người Lạ' });
  await C.click('#gLogin');
  await waitText(C, '#bookName', /Sổ của Người Lạ/);
  await C.fill('#joinCode', 'SAIMA234');
  await C.click('#joinBtn');
  await waitText(C, '#tMsg', /Không tìm thấy mã mời|không đúng/);
  ok((await text(C, '#bookName')).includes('Người Lạ'), 'nhập sai mã → báo lỗi, vẫn ở sổ của mình');
  ok(!(await text(C, '#list')).includes('200.000'), 'người lạ không thấy khoản chi của nhà mình');

  console.log('E. Cài đặt sổ (người không dùng app, ngân sách)');
  await A.fill('#bkExtra', 'Bé Na');
  await A.fill('#b0', '3000000');
  await A.click('#saveSet');
  await B.waitForFunction(() => [...document.querySelectorAll('#who option')].some(o => o.textContent === 'Bé Na'), null, { timeout: 15000 });
  ok(true, 'Mẹ thêm "Bé Na" (không dùng app) → máy Bố cũng chọn được Bé Na');
  await waitText(B, '#budTxt', /3\.000\.000/);
  ok(true, 'ngân sách 3.000.000 dùng chung cả sổ');

  console.log('F1. Mục nâng cao được giấu');
  ok(await A.isHidden('#shUrl'), 'ô link …/exec + mã nằm trong mục "Nâng cao" thu gọn, người dùng thường không thấy');

  console.log('F2. Google Sheet một chạm');
  ok((await text(A, '#gsActions')).includes('Tạo Google Sheet'), 'có nút "Tạo Google Sheet cho sổ này", không cần link hay mã');
  await A.evaluate(() => { window.__gsDeny = true; });
  await A.click('#gsCreate');
  await waitText(A, '#gsStatus', /Chưa tạo được: Bạn chưa cho phép/);
  ok(true, 'bấm "Từ chối" ở bảng xin quyền Google → báo rõ, không treo');
  await A.evaluate(() => { window.__gsDeny = false; });
  await A.click('#gsCreate');
  await waitText(A, '#gsStatus', /Đã cập nhật \d+ khoản lên Google Sheet/, 20000);
  const ssid = Object.keys(GS)[0], gs = GS[ssid];
  ok(!!gs && gs.title === 'Sổ chi tiêu – Sổ nhà mình' && gs.locale === 'vi_VN', 'tạo file "Sổ chi tiêu – Sổ nhà mình" (tiếng Việt, giờ VN) trong Drive của Mẹ');
  ok(gs.tabs.CHI_TIET[0].join('|') === 'Ngày|Loại|Nhóm|Nội dung|Số tiền|Phương thức|Người', 'tab CHI_TIET có đủ cột như sổ cũ');
  ok(gs.tabs.CHI_TIET.some(r => r[4] === 200000 && r[6] === 'Bố Tuấn' && typeof r[0] === 'number'), 'khoản 200.000 của Bố có trong file, ngày là ngày thật');
  ok(gs.charts === 1 && gs.formats > 0, 'tab TONG_HOP có bảng tổng hợp + 1 biểu đồ đường thu chi theo tháng');
  await waitText(B, '#gsInfo', /Google Sheet của Mẹ Na/, 15000);
  ok(true, 'máy Bố thấy "Sổ này đang được cập nhật vào Google Sheet của Mẹ Na"');
  await addTx(B, '77000', 'Mua sắm', 'dép', 'Bố Tuấn');
  await A.waitForFunction(() => /Đã cập nhật/.test(document.querySelector('#gsStatus').textContent), null, { timeout: 5000 }).catch(() => {});
  let seen = false; for (let i = 0; i < 40 && !seen; i++) { await A.waitForTimeout(500); seen = GS[ssid].tabs.CHI_TIET.some(r => r[4] === 77000); }
  ok(seen, 'Bố ghi 77.000 → máy Mẹ tự cập nhật vào Google Sheet (không phải bấm gì)');
  ok(GS[ssid].charts === 1, 'cập nhật lần sau không vẽ thêm biểu đồ trùng');
  await A.click('#gsOpen');
  await A.waitForTimeout(200);
  ok((A._opened || '').includes('/spreadsheets/d/' + ssid), 'nút "Mở Google Sheet" mở đúng file');
  const tong = GS[ssid].tabs.TONG_HOP;
  ok(tong[2][0] === 'Tháng' && tong.some(r => r[5] === 'Đi lại' && r[6] === 200000), 'TONG_HOP tính đúng: nhóm Đi lại = 200.000');

  await addTx(A, '15000', 'Ăn uống', 'trà đá', 'Mẹ Na');
  let mine = false; for (let i = 0; i < 30 && !mine; i++) { await A.waitForTimeout(500); mine = GS[ssid].tabs.CHI_TIET.some(r => r[4] === 15000); }
  ok(mine, 'khoản do chính Mẹ ghi (15.000) cũng tự cập nhật vào Google Sheet');
  await A.locator('#list .tx', { hasText: 'trà đá' }).locator('.del').click();
  await A.locator('#list .tx', { hasText: 'trà đá' }).locator('.del').click();
  let gone = false; for (let i = 0; i < 30 && !gone; i++) { await A.waitForTimeout(500); gone = !GS[ssid].tabs.CHI_TIET.some(r => r[4] === 15000); }
  ok(gone, 'xoá khoản trong app → Google Sheet cũng bỏ khoản đó');

  console.log('F3. Xuất Excel');
  await A.selectOption('#xlScope', 'all');
  await A.click('#xlBtn');
  await A.waitForFunction(() => true); await A.waitForTimeout(800);
  const f = (A._files || [])[0];
  ok(f && /^So-chi-tieu_So-nha-minh_toan-bo\.xlsx$/.test(f.name) && f.mime.includes('spreadsheetml'), 'tạo file Excel "' + (f && f.name) + '" và mở bảng chia sẻ (Zalo, Drive…)');
  const wbx = XLSX.read(f.b64, { type: 'base64', cellDates: true });
  const det = XLSX.utils.sheet_to_json(wbx.Sheets['Chi tiết'], { header: 1 });
  ok(det.length === 3 && det.slice(1).reduce((a, r) => a + r[4], 0) === 277000, 'file Excel có 2 khoản, tổng 277.000 — khớp với sổ');
  ok(det[1][0] instanceof Date, 'cột Ngày trong Excel là ngày thật (lọc/sắp xếp được)');
  ok(wbx.SheetNames.includes('Tổng hợp'), 'có trang "Tổng hợp" theo tháng, nhóm, người');

  console.log('F. Đồng bộ Google Sheet (nâng cao, Apps Script)');
  await A.click('#advSheet summary');
  await A.fill('#shUrl', SHEET_URL);
  await A.fill('#shKey', SKEY);
  await A.click('#shSave');
  await waitText(A, '#shStatus', /Đang đồng bộ/);
  ok(true, 'bật đồng bộ Google Sheet (kiểm tra link + mã thành công)');
  await addTx(A, '120000', 'Ăn uống', 'đi chợ', 'Bé Na');
  await A.waitForTimeout(800);
  let found = 0; for (let r = 2; r < 60; r++) if (D.get(r, 5) === 120000 && D.get(r, 8) === 'Bé Na') found = r;
  ok(found > 0, 'khoản 120.000 của Bé Na tự xuất hiện trong tab CHI_TIEU (cột Người = Bé Na)');
  ok(String(ss.sheets.APP_CAI_DAT.get(3, 2)).includes('Bố Tuấn'), 'danh sách người trên Sheet tự cập nhật (THEO_NGUOI dùng được)');
  await A.click('#shImport');
  await waitText(A, '#shStatus', /Đã nhập \d+ khoản/, 20000);
  ok(true, 'nhập dữ liệu cũ từ Sheet: ' + (await text(A, '#shStatus')));
  await A.click('#mPrev'); await A.click('#mPrev'); await A.click('#mPrev');
  await waitText(A, '#list', /40\.000/, 15000);
  ok(true, 'khoản cũ "Cơm trưa 40.000" (tháng 9 trên Sheet) đã có trong sổ');
  await A.click('#mNext'); await A.click('#mNext'); await A.click('#mNext');
  await A.click('#shPushAll');
  await waitText(A, '#shStatus', /Đã đẩy toàn bộ/, 20000);
  ok(true, 'đẩy toàn bộ sổ lên Sheet: ' + (await text(A, '#shStatus')));
  const sheetRows = sheetApi({ action: 'list', key: SKEY, month: '' }).rows;
  ok(sheetRows.some(r => r.amount === 200000 && r.who === 'Bố Tuấn'), 'khoản 200.000 của Bố cũng có trên Sheet');

  console.log('G. Biểu đồ xu hướng');
  await A.click('.seg2 [data-u=month]');
  await waitText(A, '#trSum', /tổng chi 437\.000/, 15000).catch(() => {});
  const sum = await text(A, '#trSum');
  ok(sum.includes('tổng chi 437.000'), 'biểu đồ 12 tháng cộng đúng 200k + 77k + 120k + 40k = 437.000: ' + sum.slice(0, 110));
  let both = false; for (let i = 0; i < 20 && !both; i++) { both = GS[ssid].tabs.CHI_TIET.some(r => r[4] === 40000) && GS[ssid].tabs.CHI_TIET.some(r => r[4] === 120000); if (!both) await A.waitForTimeout(500); }
  ok(both, 'Google Sheet một chạm cũng có khoản nhập từ sổ cũ và khoản 120.000' + (both ? '' : ' | gsStatus=' + (await text(A, '#gsStatus')) + ' | số tiền trên Sheet=' + GS[ssid].tabs.CHI_TIET.slice(1).map(r => r[4]).join(',') + ' | log=' + gsLog.slice(-6).join(' ; ')));
  await A.screenshot({ path: SHOTS + '/05-xu-huong.png' });

  console.log('H. Mời ra, đăng xuất');
  const rmBtn = () => A.locator('#bkMembers .mrow', { hasText: 'Bố Tuấn' }).locator('button');
  ok(await A.locator('#bkMembers .mrow', { hasText: 'Mẹ Na' }).locator('button').count() === 0, 'chủ sổ không có nút tự mời mình ra');
  await rmBtn().click();
  await rmBtn().click();
  await waitText(B, '#bookName', /Sổ của Bố Tuấn/, 20000);
  ok(true, 'Mẹ mời Bố ra khỏi sổ → máy Bố tự chuyển về sổ cá nhân');
  ok(!(await text(B, '#list')).includes('120.000'), 'Bố không còn thấy dữ liệu sổ nhà');
  await A.click('#logout');
  await A.waitForSelector('#gLogin', { state: 'visible' });
  ok(true, 'đăng xuất → về màn hình đăng nhập');
  await A.click('#gLogin');
  await waitText(A, '#bookName', /Sổ nhà mình/);
  ok(true, 'đăng nhập lại → mở đúng sổ đang dùng lần trước');

  for (const [n, p] of [['Mẹ', A], ['Bố', B], ['Người lạ', C]]) ok(!p._errs.length, `không có lỗi giao diện bên ${n}` + (p._errs.length ? ': ' + p._errs.slice(0, 2).join(' | ') : ''));
} catch (e) {
  fail++; console.log('  ✗ DỪNG GIỮA CHỪNG: ' + (e && e.message || e));
}
await browser.close(); server.close();
console.log(`\nAPP E2E: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
