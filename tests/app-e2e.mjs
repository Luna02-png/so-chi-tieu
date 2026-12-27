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

// --- Google Sheets + Drive API giả lập (kiểm tra app gọi đúng và ghi đúng dữ liệu) ---
const GS = {}; let gsN = 0; const gsLog = []; const DRV = {}; const UPL = [];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,DELETE,PATCH,OPTIONS', 'content-type': 'application/json' };
// dữ liệu của 1 tab: vals["CHI_TIEU!A2"] = [[...]]; col(tab, c) đọc cột c (0 = A) từ dòng 2
const tab = (g, start) => g.vals[start] || [];
async function fakeSheets(route) {
  const req = route.request(), url = new URL(req.url()), path = url.pathname;
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  const reply = (status, obj) => route.fulfill({ status, headers: CORS, body: JSON.stringify(obj) });
  if (req.headers()['authorization'] !== 'Bearer TOKEN-ok') return reply(401, { error: { message: 'Invalid Credentials' } });
  let body = {}; try { body = req.postData() ? JSON.parse(req.postData()) : {}; } catch (e) { body = {}; }
  gsLog.push(req.method() + ' ' + path);
  // Drive: thư mục, chuyển file, tải file lên
  if (path === '/drive/v3/files' && req.method() === 'GET') {
    const q = url.searchParams.get('q') || ''; const name = (q.match(/name='([^']+)'/) || [])[1];
    return reply(200, { files: Object.entries(DRV).filter(([, f]) => f.folder && !f.trashed && f.name === name).map(([id]) => ({ id })) }); }
  if (path === '/drive/v3/files' && req.method() === 'POST') { const id = 'F' + (Object.keys(DRV).length + 1); DRV[id] = { name: body.name, folder: body.mimeType === 'application/vnd.google-apps.folder', parents: ['root'] }; return reply(200, { id }); }
  if (path === '/upload/drive/v3/files' && req.method() === 'POST') {
    const raw = req.postData() || ''; const meta = JSON.parse((raw.match(/\r\n\r\n(\{.*?\})\r\n/) || [])[1] || '{}');
    const b64 = (raw.split('Content-Transfer-Encoding: base64\r\n\r\n')[1] || '').split('\r\n--')[0];
    const id = 'X' + (UPL.length + 1); UPL.push({ id, name: meta.name, parents: meta.parents, b64, type: req.headers()['content-type'] || '' });
    return reply(200, { id, webViewLink: 'https://drive.google.com/file/d/' + id }); }
  let m0 = path.match(/^\/drive\/v3\/files\/([^/]+)$/);
  if (m0) { const id = m0[1];
    if (GS[id]) { if (req.method() === 'GET') return reply(200, { parents: GS[id].parents }); if (req.method() === 'PATCH') { const add = url.searchParams.get('addParents'), rm = (url.searchParams.get('removeParents') || '').split(',').filter(Boolean); GS[id].parents = GS[id].parents.filter(x => !rm.includes(x)).concat(add ? [add] : []); return reply(200, { id }); } }
    if (DRV[id]) return reply(200, { id, trashed: !!DRV[id].trashed });
    return reply(404, { error: { message: 'File not found: ' + id } }); }
  // Drive: quyền chia sẻ
  let m = path.match(/^\/drive\/v3\/files\/([^/]+)\/permissions(?:\/([^/]+))?$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, {});
    if (req.method() === 'GET') return reply(200, { permissions: g.perms });
    if (req.method() === 'POST') { if (!/@/.test(body.emailAddress || '')) return reply(400, { error: { message: 'bad email' } }); const p = { id: 'P' + (g.perms.length + 1), emailAddress: body.emailAddress, role: body.role }; g.perms.push(p); g.mails += url.searchParams.get('sendNotificationEmail') === 'true' ? 1 : 0; return reply(200, p); }
    if (req.method() === 'DELETE') { g.perms = g.perms.filter(p => p.id !== m[2]); return route.fulfill({ status: 204, headers: CORS }); } }
  if (path === '/v4/spreadsheets' && req.method() === 'POST') {
    const id = 'SS' + (++gsN);
    const titles = (body.sheets || []).map(x => x.properties.title);
    GS[id] = { title: body.properties.title, locale: body.properties.locale, sheets: Object.fromEntries(titles.map((t, i) => [t, 100 + i])), vals: {}, named: [], charts: 0, formulas: 0, copies: 0, protect: [], valid: 0, perms: [{ id: 'P0', emailAddress: 'mena@example.com', role: 'owner' }], mails: 0, setups: 0, parents: ['root'] };
    return reply(200, { spreadsheetId: id, spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + id + '/edit', sheets: titles.map((t, i) => ({ properties: { title: t, sheetId: 100 + i } })) });
  }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+)$/);
  if (m && req.method() === 'GET') { const g = GS[m[1]]; if (!g) return reply(404, { error: { message: 'Requested entity was not found.' } });
    return reply(200, { sheets: Object.entries(g.sheets).map(([t, id]) => ({ properties: { title: t, sheetId: id } })), namedRanges: g.named.map(n => ({ name: n })) }); }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+)\/values\/([^/:]+)$/);
  if (m && req.method() === 'GET') { const g = GS[m[1]]; if (!g) return reply(404, { error: { message: 'Requested entity was not found.' } });
    const rng = decodeURIComponent(m[2]); if (!rng.startsWith('CHI_TIEU!') || !('CHI_TIEU' in g.sheets)) return reply(400, { error: { message: 'Unable to parse range: ' + rng } });
    if (url.searchParams.get('valueRenderOption') !== 'UNFORMATTED_VALUE') return reply(400, { error: { message: 'cần valueRenderOption=UNFORMATTED_VALUE' } });
    const va = g.vals['CHI_TIEU!A2'] || [], vz = g.vals['CHI_TIEU!Z2'] || [], values = [];
    for (let i = 0; i < Math.max(va.length, vz.length); i++) { const row = (va[i] || []).slice(); if (vz[i] && vz[i][0]) { while (row.length < 25) row.push(''); row[25] = vz[i][0]; } values.push(row); }
    g.reads = (g.reads || 0) + 1;
    return reply(200, { range: rng, values }); }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+)\/values:batchClear$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, { error: { message: 'Requested entity was not found.' } });
    for (const r of body.ranges) { const t = r.split('!')[0]; if (!(t in g.sheets)) return reply(400, { error: { message: 'Unable to parse range: ' + r } }); delete g.vals[r.split(':')[0]]; }
    return reply(200, {}); }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+)\/values:batchUpdate$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, {}); if (body.valueInputOption !== 'RAW') return reply(400, { error: { message: 'bad valueInputOption' } });
    for (const d of body.data) { const t = d.range.split('!')[0]; if (!(t in g.sheets)) return reply(400, { error: { message: 'Unable to parse range: ' + d.range } }); g.vals[d.range] = d.values; }
    return reply(200, {}); }
  m = path.match(/^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/);
  if (m) { const g = GS[m[1]]; if (!g) return reply(404, {});
    const ids = () => Object.values(g.sheets); const replies = [];
    const chk = rng => rng && rng.sheetId !== undefined && !ids().includes(rng.sheetId);
    for (const r of body.requests) {
      const k = Object.keys(r)[0], v = r[k]; let rep = {};
      if (k === 'addSheet') { const id = 200 + Object.keys(g.sheets).length; g.sheets[v.properties.title] = id; rep = { addSheet: { properties: { title: v.properties.title, sheetId: id } } }; }
      else if (k === 'deleteSheet') { for (const [t, id] of Object.entries(g.sheets)) if (id === v.sheetId) delete g.sheets[t]; }
      else if (k === 'addNamedRange') { if (g.named.includes(v.namedRange.name)) return reply(400, { error: { message: 'named range exists: ' + v.namedRange.name } }); g.named.push(v.namedRange.name); }
      else if (k === 'updateCells') { if (chk(v.start)) return reply(400, { error: { message: 'No grid with id: ' + v.start.sheetId } }); for (const row of v.rows) for (const c of row.values || []) if (c.userEnteredValue && c.userEnteredValue.formulaValue) { g.formulas++; if (/\$[A-Z]+\$\d+,/.test(c.userEnteredValue.formulaValue)) return reply(400, { error: { message: 'dấu phẩy trong công thức vi_VN: ' + c.userEnteredValue.formulaValue } }); } if (v.start.sheetId === g.sheets.DASHBOARD) g.setups++; }
      else if (k === 'copyPaste') { if (chk(v.source) || chk(v.destination)) return reply(400, { error: { message: 'bad copy range' } }); g.copies++; }
      else if (k === 'addChart') { const a = v.chart.position.overlayPosition.anchorCell; if (a.sheetId !== g.sheets.DASHBOARD || a.columnIndex >= 26) return reply(400, { error: { message: 'chart outside grid' } }); g.charts++; }
      else if (k === 'addProtectedRange') { g.protect.push(v.protectedRange); }
      else if (k === 'setDataValidation') g.valid++;
      else { const rng = v.range || (v.properties && { sheetId: v.properties.sheetId }); if (chk(rng)) return reply(400, { error: { message: 'No grid with id: ' + rng.sheetId } }); }
      replies.push(rep);
    }
    return reply(200, { replies }); }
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
  await pg.route('https://www.googleapis.com/drive/**', fakeSheets);
  await pg.route('https://www.googleapis.com/upload/drive/**', fakeSheets);
  await pg.exposeFunction('__file', j => { pg._files = (pg._files || []).concat([JSON.parse(j)]); });
  await pg.exposeFunction('__open', u => { pg._opened = u; });
  // Giao diện chia trang: trước khi bấm/gõ vào một ô, mở đúng trang chứa ô đó (như người dùng bấm thanh công cụ)
  for (const k of ['click', 'fill', 'selectOption', 'check', 'uncheck']) {
    const orig = pg[k].bind(pg);
    pg[k] = async (sel, ...a) => { if (typeof sel === 'string') await pg.evaluate(x => window.showFor && window.showFor(x), sel).catch(() => {}); return orig(sel, ...a); };
  }
  pg.showFor = sel => pg.evaluate(x => window.showFor && window.showFor(x), sel).catch(() => {});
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

  console.log('F0. Giao diện chia trang');
  await A.click('[data-nav="so"]');
  ok(await A.isVisible('#list') && await A.isHidden('#f') && await A.isHidden('#trend'), 'thanh công cụ trên cùng: bấm "Sổ ghi" chỉ hiện trang sổ ghi');
  await A.click('[data-nav="tk"]');
  ok(await A.isVisible('#subnav') && await A.isVisible('#trend') && await A.isHidden('#byCat'), 'bấm "Thống kê" → hiện nhánh con (Xu hướng / Theo danh mục / Theo người), mặc định Xu hướng');
  await A.click('[data-sub-btn="ng"]');
  ok(await A.isVisible('#byWho') && await A.isHidden('#trend'), 'bấm nhánh "Theo người" chỉ hiện phần đó');
  await A.click('[data-nav="cd"]');
  await A.click('[data-sub-btn="gs"]');
  ok(await A.isVisible('#gsActions') && await A.isHidden('#bookSec') && await A.isHidden('#lkBox'), 'Cài đặt → nhánh "Google Sheet & Excel" chỉ hiện phần đó');
  // Thông báo ghim: Cài đặt › Ghi nhanh hiện trạng thái quyền + nút bật (APK 2.9.4); APK cũ không có số liệu thì không hiện gì
  await A.click('[data-sub-btn="gn"]');
  ok(await A.evaluate(() => document.getElementById('pinBox').innerHTML === ''), 'APK cũ (chưa có trạng thái thông báo ghim) → không hiện dòng trạng thái, không lỗi');
  const pinSt = (o) => A.evaluate(o => { window.Android.lockStatus = () => JSON.stringify(Object.assign({ on: true, overlay: true, running: true, noti: true, xiaomi: true, lockShow: 1, bgStart: 1 }, o)); window.Android.openPerm = w => { window.__perm = w; }; drawLock(); }, o);
  await pinSt({ pinOn: true, pinPost: false, pinChan: true, pinShown: false });
  const pinTxt = await text(A, '#pinBox');
  ok(/Cho phép thông báo/.test(pinTxt) && /Bật 2 mục trên/.test(pinTxt) && /Màn hình khoá/.test(pinTxt), 'chưa cho phép thông báo → báo rõ, nhắc Xiaomi bật "Màn hình khoá"');
  await A.click('#pinBox [data-perm="notif"]');
  ok(await A.evaluate(() => window.__perm === 'notif'), 'bấm "Bật" → mở trang quyền Thông báo của app');
  await pinSt({ pinOn: true, pinPost: true, pinChan: true, pinShown: true });
  ok(/đang hiện/.test(await text(A, '#pinBox')) && await A.evaluate(() => !document.querySelector('#pinBox [data-perm]')), 'đủ quyền → "Thông báo ghim đang hiện…", không còn nút Bật');
  await A.screenshot({ path: SHOTS + '/06b-thong-bao-ghim.png' });
  await A.evaluate(() => { delete window.Android.lockStatus; drawLock(); });
  await A.click('[data-nav="ghi"]');
  ok(await A.isVisible('#f') && await A.isHidden('#subnav'), 'về "Ghi chép" thấy ngay ô nhập');
  await A.screenshot({ path: SHOTS + '/06-chia-trang.png' });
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
  const CT = () => tab(GS[ssid], 'CHI_TIEU!A2');
  ok(!!gs && gs.title === 'Sổ chi tiêu – Sổ nhà mình' && gs.locale === 'vi_VN', 'tạo file "Sổ chi tiêu – Sổ nhà mình" (tiếng Việt, giờ VN) trong Drive của Mẹ (chủ sổ)');
  ok(['DASHBOARD', 'THEO_NGUOI', 'CHI_TIEU', 'DANH_MUC', 'CHECK'].every(t => t in gs.sheets), 'file có đủ 5 tab giống mẫu: DASHBOARD, THEO_NGUOI, CHI_TIEU, DANH_MUC, CHECK');
  ok(gs.named.length === 5 && gs.formulas > 80 && gs.copies >= 10 && gs.valid === 3, 'dựng công thức (vùng có tên CT_*, ' + gs.formulas + ' ô công thức, chép xuống ' + gs.copies + ' bảng) + 3 ô chọn (Xem theo, Chọn ngày, Xem của)');
  ok(gs.charts === 4, 'DASHBOARD có 4 biểu đồ (theo nhóm, thu–chi theo ngày, theo tuần, theo tháng)');
  const fid = Object.keys(DRV).find(k => DRV[k].folder && DRV[k].name === 'A_QUẢN LÝ CHI TIÊU');
  ok(!!fid && GS[ssid].parents.join() === fid, 'file Google Sheet nằm trong thư mục "A_QUẢN LÝ CHI TIÊU" (app tự tạo thư mục)');
  ok(gs.protect.length === 5 && gs.protect.every(p => p.warningOnly === false && p.editors && p.editors.users[0] === 'mena@example.com'), 'sổ nhóm: cả 5 tab khoá, chỉ chủ sổ (Mẹ) sửa được');
  ok(gs.protect.find(p => p.range.sheetId === gs.sheets.DASHBOARD).unprotectedRanges.length === 2, 'thành viên vẫn đổi được ô "Xem theo/Chọn ngày" và "Xem của" để lọc');
  ok(CT().some(r => r[4] === 200000 && r[7] === 'Bố Tuấn' && typeof r[0] === 'number' && r[1] === 'Chi'), 'CHI_TIEU có khoản 200.000 của Bố (ngày là ngày thật, cột H = Người)');
  const ppl = tab(gs, 'DANH_MUC!G2').map(r => r[0]), pick = tab(gs, 'DANH_MUC!I2').map(r => r[0]);
  ok(ppl.includes('Bố Tuấn') && ppl.includes('Mẹ Na') && pick[0] === 'Tất cả' && pick.includes('Bố Tuấn'), 'DANH_MUC có danh sách người, ô "Xem của" chọn được Tất cả / Mẹ Na / Bố Tuấn…');
  let shared = false; for (let i = 0; i < 20 && !shared; i++) { shared = GS[ssid].perms.some(p => p.emailAddress === 'botuan@example.com' && p.role === 'writer'); if (!shared) await A.waitForTimeout(300); }
  ok(shared && GS[ssid].mails >= 1, 'file tự chia sẻ cho email Google của Bố (có thư báo), không cần Mẹ làm gì');
  await waitText(B, '#gsInfo', /đã chia sẻ vào email Google của bạn \(botuan@example.com\)/, 15000);
  ok(true, 'máy Bố thấy "File Google Sheet chung… đã chia sẻ vào email Google của bạn"');
  ok(!(await text(B, '#gsActions')).includes('Tạo Google Sheet'), 'Bố (thành viên) không có nút tạo file riêng cho sổ chung');
  await addTx(B, '77000', 'Mua sắm', 'dép', 'Bố Tuấn');
  await A.waitForFunction(() => /Đã cập nhật/.test(document.querySelector('#gsStatus').textContent), null, { timeout: 5000 }).catch(() => {});
  let seen = false; for (let i = 0; i < 40 && !seen; i++) { await A.waitForTimeout(500); seen = CT().some(r => r[4] === 77000); }
  ok(seen, 'Bố ghi 77.000 → máy Mẹ tự cập nhật vào Google Sheet (không phải bấm gì)');
  ok(GS[ssid].charts === 4 && GS[ssid].setups === 1, 'cập nhật lần sau chỉ ghi dữ liệu, không dựng lại mẫu/biểu đồ');
  await A.click('#gsOpen');
  await A.waitForTimeout(200);
  ok((A._opened || '').includes('/spreadsheets/d/' + ssid), 'nút "Mở Google Sheet" mở đúng file');

  await addTx(A, '15000', 'Ăn uống', 'trà đá', 'Mẹ Na');
  let mine = false; for (let i = 0; i < 30 && !mine; i++) { await A.waitForTimeout(500); mine = CT().some(r => r[4] === 15000); }
  ok(mine, 'khoản do chính Mẹ ghi (15.000) cũng tự cập nhật vào Google Sheet');
  await A.showFor('#list');
  const tra = () => A.locator('#list .tx', { hasText: 'trà đá' });
  ok(await A.locator('#list .del').count() === 0 && await A.locator('#list [data-edit]').count() === 0, 'lịch sử ghi nhận: cây bút và thùng rác ẩn, không hiện sẵn');
  await tra().click();
  ok(await A.locator('#list [data-edit], #list [data-del]').count() === 0 && (await A.locator('#save').textContent()) !== 'Cập nhật', 'chạm nhanh vào khoản không làm gì (không mở sửa, không hiện nút)');
  // Chạm vào số tiền → sao chép (chỉ chữ số); ấn giữ lên số tiền vẫn là hiện bút + thùng rác
  await A.evaluate(() => { window.Android.copyText = t => { window.__copied = t; }; window.__copied = null; });
  await tra().locator('[data-amt]').click();
  ok(await A.evaluate(() => window.__copied) === '15000' && /Đã sao chép số tiền: 15000/.test(await text(A, '#tMsg')) && await A.locator('#list [data-edit], #list [data-del]').count() === 0, 'chạm vào số tiền trong Sổ ghi → sao chép "15000" (chỉ chữ số), báo đã sao chép, không hiện nút');
  await A.evaluate(() => { window.__copied = null; });
  const ab = await tra().locator('[data-amt]').boundingBox();
  await A.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up(); await A.waitForTimeout(300);
  ok(await A.evaluate(() => window.__copied) === null && await tra().locator('[data-edit]').count() === 1, 'ấn giữ lên số tiền vẫn hiện cây bút + thùng rác, không sao chép');
  await A.click('#hSum'); await A.waitForTimeout(300);
  await A.showFor('#sOut'); await A.click('#sOut');
  const sOutNum = (await text(A, '#sOut')).replace(/\D/g, '');
  ok(sOutNum.length > 0 && await A.evaluate(() => window.__copied) === sOutNum, 'chạm vào Tổng chi ở trang Ghi chép → sao chép đúng số (' + sOutNum + ')');
  const hold = async () => {
    await A.showFor('#list'); await A.waitForTimeout(900); await tra().scrollIntoViewIfNeeded(); await A.waitForTimeout(300);
    const bx = await tra().boundingBox();
    await A.mouse.move(bx.x + 40, bx.y + bx.height / 2); await A.mouse.down(); await A.waitForTimeout(600);
    const early = await tra().locator('[data-del], [data-edit]').count(); await A.waitForTimeout(1000); await A.mouse.up(); return early;
  };
  const early = await hold();
  ok(early === 0, 'giữ chưa tới 1,2 giây thì chưa hiện nút nào');
  ok(await tra().locator('[data-edit]').count() === 1 && await tra().locator('[data-del]').count() === 1, 'ấn giữ vào khoản → hiện cây bút và thùng rác cạnh nhau ngay trên khoản đó');
  ok((await A.locator('#save').textContent()) !== 'Cập nhật', 'nhả tay sau khi ấn giữ không mở chế độ sửa');
  await tra().locator('[data-edit]').click();
  ok(await A.isVisible('#f') && (await A.locator('#save').textContent()) === 'Cập nhật' && (await A.inputValue('#note')) === 'trà đá', 'bấm cây bút → mở trang Ghi chép với đúng khoản đó để sửa');
  await A.click('#cancel');
  await hold();
  await tra().locator('[data-del]').click();
  let gone = false; for (let i = 0; i < 30 && !gone; i++) { await A.waitForTimeout(500); gone = !CT().some(r => r[4] === 15000); }
  ok(gone, 'xoá khoản trong app → Google Sheet cũng bỏ khoản đó');

  console.log('F2b. Số tiền có số lẻ · xoá thì tổng cập nhật · nút Huỷ khi ấn giữ');
  const money = t => Number(String(t).replace(/[^\d,]/g, '').replace(',', '.')) || 0;
  await A.showFor('#amt'); await A.click('#tOut'); await A.fill('#amt', '');
  await A.locator('#amt').pressSequentially('1234.5');
  ok((await A.inputValue('#amt')) === '1.234,5', 'gõ "1234.5" → ô số tiền hiện "1.234,5" (dấu "." gõ vào thành dấu thập phân, "." ngăn nghìn tự chèn)');
  await A.locator('#amt').pressSequentially('.7');
  ok((await A.inputValue('#amt')) === '1.234,57', 'đã có phần lẻ thì dấu gõ thêm bị bỏ; tối đa 2 chữ số lẻ → "1.234,57"');
  const chi0 = money(await text(A, '#sOut')), bal0 = money(await text(A, '#bal'));
  await A.click('#cats [data-c="Ăn uống"]'); await A.fill('#note', 'so le'); await A.click('#save');
  const sole = () => A.locator('#list .tx', { hasText: 'so le' });
  await A.showFor('#list'); await sole().waitFor({ timeout: 8000 });
  ok(/1\.234,57 ₫/.test(await sole().locator('.a').textContent()) && Math.abs(money(await text(A, '#sOut')) - chi0 - 1234.57) < 0.001, 'lưu khoản 1.234,57 ₫ → Sổ ghi hiện đúng số lẻ, Tổng chi tăng đúng 1.234,57');
  const holdRow = async loc => { await A.waitForTimeout(400); await loc().scrollIntoViewIfNeeded(); const bx = await loc().boundingBox();
    await A.mouse.move(bx.x + 40, bx.y + bx.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up(); await A.waitForTimeout(300); };
  await holdRow(sole);
  ok(await sole().locator('[data-cancel]').count() === 1 && /Huỷ/.test(await sole().locator('[data-cancel]').textContent()), 'ấn giữ → cạnh thùng rác có nút "Huỷ"');
  await sole().locator('[data-cancel]').click(); await A.waitForTimeout(200);
  ok(await A.locator('#list [data-edit], #list [data-del], #list [data-cancel]').count() === 0 && await sole().count() === 1 && (await A.locator('#save').textContent()) !== 'Cập nhật', 'bấm "Huỷ" → ẩn ngay bút + thùng rác (không chờ 6 giây), không sửa, không xoá');
  await holdRow(sole);
  await sole().locator('[data-del]').click();
  ok(/^Đã xoá 1\.234,57 ₫$/.test(await text(A, '#tMsg')), 'xoá → báo gọn "Đã xoá 1.234,57 ₫" (có Hoàn tác), không thêm câu giải thích');
  await A.waitForTimeout(2500);
  ok(await sole().count() === 0 && Math.abs(money(await text(A, '#sOut')) - chi0) < 0.001 && Math.abs(money(await text(A, '#bal')) - bal0) < 0.001, 'xoá xong (chờ máy chủ 2,5 giây): khoản không quay lại, Tổng chi và Còn lại về đúng số trước khi ghi');

  console.log('F2c. Dán số tiền sao chép từ nơi khác');
  const pn = await A.evaluate(() => ['45,000', '1.234,5', '1,234.50', '3.045.228 VND', '22,467,764', '45k', '1,5tr', '1tr2', 'TK 0123456789 GD: -150,000VND 06/12/26 16:30 SD: 3,045,228VND', 'So du: 3.045.228đ', 'abc'].map(pasteNum).join('|'));
  ok(pn === '45000|1234.5|1234.5|3045228|22467764|45000|1500000|1200000|150000|3045228|0', 'hiểu số dán vào: 45,000 · 1.234,5 · 1,234.50 · 3.045.228 VND · 22,467,764 · 45k · 1,5tr · 1tr2 · tin nhắn ngân hàng (lấy số tiền giao dịch, bỏ số tài khoản/ngày giờ) → ' + pn);
  await A.showFor('#amt'); await A.fill('#amt', '');
  await A.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'GD: -150,000VND luc 16:30'); document.getElementById('amt').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  ok((await A.inputValue('#amt')) === '150.000', 'ấn giữ ô số tiền → Dán "GD: -150,000VND…" → ô hiện 150.000');
  await A.evaluate(() => { window.__clip = 'So du: 3.045.228,5đ'; });
  await A.click('#quick [data-q="paste"]');
  ok((await A.inputValue('#amt')) === '3.045.228,5' && /Đã dán số tiền 3\.045\.228,5 ₫/.test(await text(A, '#tMsg')), 'nút "Dán" cạnh Xoá → lấy số trong chỗ vừa sao chép (3.045.228,5)');
  await A.evaluate(() => { window.__clip = 'không có số'; });
  await A.click('#quick [data-q="paste"]');
  ok((await A.inputValue('#amt')) === '3.045.228,5' && /không có số tiền/.test(await text(A, '#tMsg')), 'chỗ vừa sao chép không có số → báo, giữ nguyên số đang có');
  await A.fill('#amt', '');

  console.log('F3. Xuất Excel');
  await A.selectOption('#xlScope', 'all');
  await A.click('#xlBtn');
  await waitText(A, '#xlStatus', /Đã lưu .* vào thư mục A_QUẢN LÝ CHI TIÊU/, 15000);
  const up = UPL[0], fid2 = Object.keys(DRV).filter(k => DRV[k].folder);
  ok(up && /^So-chi-tieu_So-nha-minh_toan-bo\.xlsx$/.test(up.name) && fid2.length === 1 && up.parents[0] === fid2[0] && /multipart\/related/.test(up.type), 'Xuất Excel → lưu "' + (up && up.name) + '" vào thư mục A_QUẢN LÝ CHI TIÊU trên Drive (dùng lại thư mục, không tạo trùng)');
  const wbu = XLSX.read(up.b64, { type: 'base64' });
  ok(XLSX.utils.sheet_to_json(wbu.Sheets['Chi tiết'], { header: 1 }).length === 3, 'file Excel lưu trên Drive mở đọc được, đủ 2 khoản');
  await A.click('#xlShare');
  await A.waitForFunction(() => true); await A.waitForTimeout(800);
  const f = (A._files || [])[0];
  ok(f && /^So-chi-tieu_So-nha-minh_toan-bo\.xlsx$/.test(f.name) && f.mime.includes('spreadsheetml'), 'nút "Gửi file" tạo file Excel "' + (f && f.name) + '" và mở bảng chia sẻ (Zalo, email…)');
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
  await A.click('.seg2 [data-u=day]');
  await waitText(A, '#trSum', /30 ngày gần nhất/, 15000).catch(() => {});
  ok(/30 ngày gần nhất/.test(await text(A, '#trSum')), 'Thống kê có xem theo Ngày (30 ngày gần nhất): ' + (await text(A, '#trSum')).slice(0, 90));
  await A.click('.seg2 [data-u=month]');
  await waitText(A, '#trSum', /tổng chi 437\.000/, 15000).catch(() => {});
  const sum = await text(A, '#trSum');
  ok(sum.includes('tổng chi 437.000'), 'biểu đồ 12 tháng cộng đúng 200k + 77k + 120k + 40k = 437.000: ' + sum.slice(0, 110));
  const CT2 = () => tab(GS[ssid], 'CHI_TIEU!A2'); let both = false; for (let i = 0; i < 20 && !both; i++) { both = CT2().some(r => r[4] === 40000) && CT2().some(r => r[4] === 120000); if (!both) await A.waitForTimeout(500); }
  ok(both, 'Google Sheet một chạm cũng có khoản nhập từ sổ cũ và khoản 120.000' + (both ? '' : ' | gsStatus=' + (await text(A, '#gsStatus')) + ' | số tiền trên Sheet=' + CT2().map(r => r[4]).join(',') + ' | log=' + gsLog.slice(-6).join(' ; ')));
  await A.screenshot({ path: SHOTS + '/05-xu-huong.png' });

  console.log('G2. Chọn "Khác" → gõ danh mục mới');
  await A.click('#tOut');
  await A.fill('#amt', '300000');
  ok(await A.isHidden('#newCatBox'), 'chưa chọn "Khác" thì không có ô danh mục mới');
  await A.click('#cats [data-c="Khác"]');
  ok(await A.isVisible('#newCat'), 'bấm "Khác" → hiện ngay ô gõ tên danh mục mới');
  await A.fill('#newCat', '  tiết   kiệm ');
  await A.fill('#note', 'gửi tiết kiệm');
  await A.click('#save');
  await waitText(A, '#list', /300\.000/);
  const chips = pg => pg.evaluate(() => [...document.querySelectorAll('#cats [data-c]')].map(x => x.dataset.c));
  let ca = await chips(A);
  ok(ca.includes('Tiết kiệm') && ca[ca.length - 1] === 'Khác', 'gõ "tiết kiệm" → thêm danh mục "Tiết kiệm" vào sổ (viết hoa chữ đầu), "Khác" vẫn ở cuối: ' + ca.slice(-3).join(', '));
  ok((await text(A, '#list')).includes('Tiết kiệm'), 'khoản 300.000 được ghi vào danh mục "Tiết kiệm"');
  const dotOf = c => A.evaluate(c => { const e = document.querySelector(`#cats [data-c="${c}"] i`); return e ? e.getAttribute('style') : ''; }, c);
  ok((await dotOf('Tiết kiệm')).includes('--s6') && !(await dotOf('Giải trí')).includes('--s6') && await A.locator('#list .tx', { hasText: 'Tiết kiệm' }).locator('.a.sv').count() === 1,
    'Tiết kiệm luôn màu xanh lá (chấm màu + số tiền trong lịch sử), danh mục khác không dùng trùng màu xanh lá');
  ok(await A.isHidden('#newCatBox') && (await A.inputValue('#newCat')) === '', 'lưu xong ô danh mục mới tự xoá, lần sau "Tiết kiệm" đã có sẵn để chọn');
  await B.waitForSelector('#cats [data-c="Tiết kiệm"]', { state: 'attached', timeout: 15000 }).catch(() => {});
  ok((await chips(B)).includes('Tiết kiệm'), 'máy Bố (cùng sổ) cũng tự có danh mục "Tiết kiệm"');
  await A.fill('#amt', '50000');
  await A.click('#cats [data-c="Khác"]');
  await A.fill('#newCat', 'ăn uống');
  await A.click('#save');
  await waitText(A, '#list', /50\.000/);
  ca = await chips(A);
  ok(ca.filter(c => c.toLowerCase() === 'ăn uống').length === 1, 'gõ tên trùng danh mục có sẵn ("ăn uống") → dùng luôn "Ăn uống", không tạo trùng');
  await A.fill('#amt', '30000');
  await A.click('#cats [data-c="Khác"]');
  await A.click('#save');
  await A.waitForTimeout(800);
  ok(!(await text(A, '#list')).includes('30.000') && (await text(A, '#toast')).includes('Gõ tên danh mục cụ thể'), 'chọn "Khác" mà chưa gõ tên → KHÔNG lưu, nhắc gõ rõ là khác gì');
  ok(await A.evaluate(() => document.activeElement && document.activeElement.id === 'newCat'), 'con trỏ tự nhảy vào ô gõ tên danh mục');
  await A.fill('#newCat', 'quà tặng');
  await A.click('#save');
  await waitText(A, '#list', /30\.000/);
  ok((await chips(A)).includes('Quà tặng') && (await text(A, '#list')).includes('Quà tặng'), 'gõ "quà tặng" → lưu vào danh mục mới "Quà tặng"');
  await A.showFor('#cats');
  await A.screenshot({ path: SHOTS + '/06-danh-muc-moi.png' });

  console.log('G3. Xu hướng theo nhóm và theo danh mục');
  // Chi trong sổ: tháng này Đi lại 200k, Mua sắm 77k, Ăn uống 120k + 50k, Tiết kiệm 300k, Quà tặng 30k (= 777k); tháng 9 Ăn uống 40k
  await A.click('#trMode [data-m=tong]');
  await waitText(A, '#trSum', /tổng chi 817\.000/, 20000).catch(() => {});
  ok((await text(A, '#trSum')).includes('tổng chi 817.000'), 'Tổng thu chi 12 tháng có cả khoản mới: ' + (await text(A, '#trSum')).slice(0, 100));
  await A.click('#trMode [data-m=nhom]');
  await waitText(A, '#trBreak', /Tiết kiệm/, 10000).catch(() => {});
  ok(await A.isVisible('#trBreak') && await A.isHidden('#tipBox') && await A.isVisible('#trLeg'), '"Theo nhóm": biểu đồ cột chồng theo danh mục + bảng chi tiết kỳ đang chọn');
  ok((await text(A, '#tipCmp')).includes('Tổng chi 777.000'), 'tháng này tổng nhóm chi 777.000: ' + await text(A, '#tipCmp'));
  const brk = await text(A, '#trBreak');
  ok(/Tiết kiệm300\.000 ₫39%/.test(brk) && /Ăn uống170\.000 ₫22%/.test(brk) && /Đi lại200\.000 ₫26%/.test(brk), 'chi tiết tháng này đúng từng danh mục (số tiền + phần trăm): ' + brk.slice(0, 120));
  const leg = await text(A, '#trLeg');
  ok(['Tiết kiệm', 'Ăn uống', 'Đi lại', 'Mua sắm', 'Quà tặng'].every(x => leg.includes(x)) && !leg.includes('Còn lại'), 'chú thích có đủ 5 danh mục (≤ 6 nên không có phần "Còn lại"): ' + leg);
  ok(await A.locator('#trSvg path').count() >= 2, 'có cột cho tháng 9 và tháng này (' + await A.locator('#trSvg path').count() + ' cột)');
  ok((await text(A, '#trSum')).includes('tổng 817.000') && (await text(A, '#trSum')).includes('nhiều nhất là Tiết kiệm'), 'tóm tắt nhóm chi 12 tháng: ' + (await text(A, '#trSum')).slice(0, 110));
  await A.screenshot({ path: SHOTS + '/07-xu-huong-theo-nhom.png', fullPage: true });
  await A.click('#trGrp [data-g=thu]');
  ok(/chưa có khoản thu nào/.test(await text(A, '#trBreak')), '"Nhóm thu" (chưa có khoản thu) → báo chưa có, không lỗi');
  await A.click('#trGrp [data-g=chi]');
  await A.click('#trBreak [data-dmc="chi|Ăn uống"]');
  ok(await A.inputValue('#trDm') === 'chi|Ăn uống' && await A.isVisible('#trfDm'), 'chạm "Ăn uống" trong bảng chi tiết → chuyển sang "Theo danh mục" của Ăn uống');
  ok((await text(A, '#tipThu')) === '170.000 ₫' && (await text(A, '#trSum')).includes('tổng 210.000'), 'Ăn uống: tháng này 170.000, 12 tháng 210.000 (40k + 120k + 50k): ' + (await text(A, '#trSum')).slice(0, 100));
  await A.selectOption('#trDm', 'chi|Tiết kiệm');
  ok((await text(A, '#tipThu')) === '300.000 ₫' && (await text(A, '#tipChi')) === '39%', 'chọn "Tiết kiệm" → 300.000, chiếm 39% nhóm chi tháng này');
  ok(await A.locator('#trDm optgroup[label="Nhóm thu"] option', { hasText: 'Lương' }).count() === 1, 'ô chọn danh mục có cả danh mục nhóm thu (Lương…)');
  await A.screenshot({ path: SHOTS + '/08-xu-huong-theo-danh-muc.png', fullPage: true });
  await A.click('#trMode [data-m=tong]');

  console.log('G4. Xem lại lịch sử cũ: chọn nhanh tháng + lọc theo khoảng thời gian (xem theo tháng giữ nguyên)');
  // Chi trong sổ: tháng này 777k (6 khoản), tháng 9 năm nay: Ăn uống "Cơm trưa" 40k (17/09)
  await A.showFor('#list'); await A.waitForTimeout(800);
  ok((await text(A, '#hSum')).includes('6 khoản') && !(await text(A, '#list')).includes('40.000') && (await A.inputValue('#hRng select')) === 'month',
    'Sổ ghi mặc định vẫn xem theo tháng ở thanh trên (như cũ): ' + await text(A, '#hSum'));
  await A.click('#mLbl');
  ok(await A.isVisible('#mPick') && await A.locator('#mpGrid [data-mm]').count() === 12, 'chạm vào "T../...." → bảng chọn nhanh 12 tháng, đổi năm bằng ‹ ›');
  await A.click('#mpYear');
  const yNow = String(new Date().getFullYear());
  ok(await A.locator('#mpGrid [data-yy]').count() === 12 && await A.locator('#mpGrid [data-yy="' + yNow + '"]').count() === 1, 'chạm "Năm …" → bảng 12 năm để chọn nhanh năm');
  await A.click('#mpGrid [data-yy="' + yNow + '"]');
  ok((await text(A, '#mpYear')).includes(yNow) && await A.locator('#mpGrid [data-mm]').count() === 12, 'chọn năm xong quay về bảng 12 tháng của năm đó');
  await A.click('#mpGrid [data-mm="9"]');
  await waitText(A, '#mLbl', /^T9\//, 10000).catch(() => {});
  await waitText(A, '#list', /40\.000/, 15000).catch(() => {});
  ok((await text(A, '#mLbl')).startsWith('T9/') && (await text(A, '#list')).includes('40.000') && await A.isHidden('#mPick'), 'chọn T9 → nhảy thẳng tới tháng 9, thấy khoản cũ 40.000 (không phải bấm lùi từng tháng)');
  await A.click('#mLbl'); await A.click('#mpNow');
  await waitText(A, '#mLbl', new RegExp('^T' + (new Date().getMonth() + 1) + '/'), 10000).catch(() => {});
  ok((await text(A, '#mLbl')).startsWith('T' + (new Date().getMonth() + 1) + '/'), '"Về tháng này" → quay lại tháng hiện tại');
  await A.selectOption('#hRng select', 'all');
  await waitText(A, '#hSum', /Toàn bộ lịch sử · 7 khoản/, 15000).catch(() => {}); await A.waitForTimeout(800);
  ok((await text(A, '#hSum')).includes('Toàn bộ lịch sử · 7 khoản') && (await text(A, '#hSum')).includes('chi 817.000') && (await text(A, '#list')).includes('40.000'),
    'chọn "Toàn bộ lịch sử" → hiện cả khoản tháng 9: ' + await text(A, '#hSum'));
  await A.selectOption('#hRng select', 'custom');
  await A.fill('#hRng [data-r=from]', '2026-09-01'); await A.fill('#hRng [data-r=to]', '2026-09-30');
  await waitText(A, '#hSum', /01\/09\/2026 – 30\/09\/2026 · 1 khoản/, 15000).catch(() => {}); await A.waitForTimeout(800);
  ok((await text(A, '#hSum')).includes('01/09/2026 – 30/09/2026 · 1 khoản') && (await text(A, '#list')).includes('40.000'), 'tự chọn từ ngày–đến ngày (01/09–30/09) → đúng 1 khoản trong khoảng: ' + await text(A, '#hSum'));
  const old = () => A.locator('#list .tx', { hasText: '40.000' });
  await old().scrollIntoViewIfNeeded(); await A.waitForTimeout(300); const ob = await old().boundingBox();
  await A.mouse.move(ob.x + 40, ob.y + ob.height / 2); await A.mouse.down(); await A.waitForTimeout(1600); await A.mouse.up();
  await old().locator('[data-edit]').click();
  ok((await A.inputValue('#date')) === '2026-09-17' && (await A.locator('#save').textContent()) === 'Cập nhật', 'khoản cũ (17/09) vẫn sửa được: ấn giữ → cây bút → mở đúng khoản');
  await A.fill('#amt', '45000'); await A.click('#save');
  await A.showFor('#list');
  await waitText(A, '#list', /45\.000/, 15000).catch(() => {});
  ok((await text(A, '#list')).includes('45.000') && !(await text(A, '#list')).includes('40.000'), 'sửa khoản tháng 9 thành 45.000 → danh sách trong khoảng cập nhật ngay');
  await A.selectOption('#hRng select', 'month'); await A.waitForTimeout(500);
  await A.showFor('#byCat');
  ok((await text(A, '#kSum1')).includes('tổng chi 777.000'), 'Thống kê › Theo danh mục mặc định vẫn theo tháng đang xem: ' + await text(A, '#kSum1'));
  await A.selectOption('#kRng1 select', 'all');
  await waitText(A, '#kSum1', /tổng chi 822\.000/, 15000).catch(() => {});
  ok((await text(A, '#kSum1')).includes('Toàn bộ lịch sử · tổng chi 822.000') && /Ăn uống.*215\.000/.test(await text(A, '#byCat')), 'Thống kê chọn "Toàn bộ lịch sử" → cộng cả khoản cũ (Ăn uống 45k + 120k + 50k = 215.000): ' + await text(A, '#kSum1'));
  await A.showFor('#byWho');
  ok((await text(A, '#kSum2')).includes('822.000'), 'Theo người dùng chung khoảng thời gian với Theo danh mục');
  await A.screenshot({ path: SHOTS + '/09-thong-ke-khoang-thoi-gian.png', fullPage: true });
  await A.selectOption('#kRng2 select', 'month');
  // Xu hướng: tự chọn từ ngày… đến ngày… (mặc định vẫn "Gần nhất")
  await A.showFor('#trend');
  ok((await A.inputValue('#trRg')) === 'recent' && / qua$/.test(await text(A, '#trRg option')), 'Xu hướng mặc định vẫn là khoảng gần nhất (như cũ): ' + await text(A, '#trRg option'));
  await A.selectOption('#trRg', 'custom');
  await A.click('#trUnit [data-u=day]');
  await A.fill('#trFrom', '2026-09-01'); await A.fill('#trTo', '2026-09-30');
  await waitText(A, '#trSum', /01\/09\/2026 – 30\/09\/2026 \(30 ngày\).*tổng chi 45\.000/, 15000).catch(() => {});
  ok(/01\/09\/2026 – 30\/09\/2026 \(30 ngày\).*tổng chi 45\.000/.test(await text(A, '#trSum')), 'Xu hướng tự chọn 01/09–30/09 theo ngày → 30 ngày, chỉ cộng khoản trong khoảng (45.000): ' + (await text(A, '#trSum')).slice(0, 90));
  await A.click('#trUnit [data-u=month]');
  await A.fill('#trTo', await A.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }));
  await waitText(A, '#trSum', /tổng chi 822\.000/, 15000).catch(() => {});
  ok(/^01\/09\/2026 – .*\(\d+ tháng\).*tổng chi 822\.000/.test(await text(A, '#trSum')), 'Xu hướng tự chọn từ 01/09 tới hôm nay theo tháng → tổng chi 822.000: ' + (await text(A, '#trSum')).slice(0, 90));
  await A.screenshot({ path: SHOTS + '/10-xu-huong-tu-chon.png', fullPage: true });
  // Chạm 1 kỳ trên Xu hướng → bảng "Các khoản" của kỳ đó (yêu cầu #52)
  ok(/Các khoản · Tháng \d+\/2026/.test(await text(A, '#trTx')) && await A.locator('#trTx .tx').count() > 0, 'Xu hướng: kỳ đang chọn (tháng này) có bảng "Các khoản" liệt kê từng khoản: ' + (await text(A, '#trTx')).slice(0, 60));
  { const sb = await A.locator('#trSvg').boundingBox(); await A.mouse.click(sb.x + 2, sb.y + sb.height / 2); }   // chạm kỳ đầu tiên = tháng 9
  await waitText(A, '#trTx', /Tháng 9\/2026[\s\S]*45\.000/, 10000).catch(() => {});
  { const t = await text(A, '#trTx');
    ok(/Các khoản · Tháng 9\/2026/.test(t) && /17\/9/.test(t) && /45\.000/.test(t) && /1 khoản/.test(t), 'chạm kỳ tháng 9 → liệt kê khoản ngày 17/9 (45.000), đọc từ máy chủ vì không phải tháng đang xem: ' + t.slice(0, 90)); }
  await A.click('#trTx [data-trh]'); await A.waitForTimeout(800);
  ok((await A.inputValue('#hRng select')) === 'custom' && (await text(A, '#hSum')).includes('01/09/2026 – 30/09/2026') && (await text(A, '#list')).includes('45.000'), '"Mở trong Sổ ghi ›" → Sổ ghi lọc đúng 01/09–30/09, có khoản 45.000 để sửa/xoá: ' + await text(A, '#hSum'));
  await A.selectOption('#hRng select', 'month'); await A.showFor('#trend');
  await A.selectOption('#trRg', 'recent');
  // #64 Tổng thu chi: chạm ô Chi → "Các khoản" chỉ khoản chi, chạm lần nữa → tất cả; ô Thu tương tự; ấn giữ ô = sao chép số
  await A.waitForTimeout(1000);
  { const cnt = async () => [await A.locator('#trTx .tx').count(), await A.locator('#trTx .tx .a.in').count()];
    const [all, thuN] = await cnt();
    await A.click('#tipChi'); await A.waitForTimeout(300);
    const [c, ci] = await cnt(), tc = await text(A, '#trTx');
    ok(all > 0 && c === all - thuN && ci === 0 && (c ? /chỉ khoản chi \(chạm ô Chi lần nữa/.test(tc) : /chưa có khoản chi nào/.test(tc)) && await A.evaluate(() => document.querySelector('#tipBox>div:nth-child(2)').classList.contains('on')),
      `Xu hướng: chạm ô Chi → Các khoản chỉ còn khoản chi (${c}/${all}), ô Chi được tô viền`);
    await A.click('#tipChi'); await A.waitForTimeout(300);
    ok((await cnt())[0] === all && !/chỉ khoản/.test(await text(A, '#trTx')), 'chạm ô Chi lần nữa → hiện lại tất cả các khoản');
    await A.click('#tipThu'); await A.waitForTimeout(300);
    const [t, ti] = await cnt(), tt = await text(A, '#trTx');
    ok(t === thuN && ti === thuN && (t ? /chỉ khoản thu/.test(tt) : /chưa có khoản thu nào/.test(tt)), `chạm ô Thu → chỉ khoản thu (${t})`);
    await A.evaluate(() => { window.Android.copyText = x => { window.__copied = x; }; window.__copied = null; });
    const bx = await A.locator('#tipThu').boundingBox(); await A.mouse.move(bx.x + 8, bx.y + 4); await A.mouse.down(); await A.waitForTimeout(900); await A.mouse.up(); await A.waitForTimeout(200);
    ok(await A.evaluate(() => window.__copied) === (await text(A, '#tipThu')).replace(/\D/g, '') && (await cnt())[0] === t, 'ấn giữ ô Thu → sao chép số tiền, không đổi bộ lọc');
    await A.click('#tipThu'); await A.waitForTimeout(300);
    ok((await cnt())[0] === all, 'chạm ô Thu lần nữa → tất cả'); }
  // #65 khoản app tự ghi từ tin nhắn ngân hàng (APK ghi thẳng lên Firestore, auto = "sms"): hôm nay / hôm qua tô 2 màu nền, khoản cũ hơn và khoản ghi tay như thường
  { const fsDoc = (path, method = 'GET', body) => fetch(`http://${EMU.firestore}/v1/projects/so-chi-tieu-eb0c0/databases/(default)/documents/${path}`, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(r => r.json());
    const myUid = await A.evaluate(() => window.DB.authUid()), ud = await fsDoc('users/' + myUid);
    if (!ud.fields) throw new Error('Không đọc được hồ sơ người dùng từ trình giả lập: ' + JSON.stringify(ud).slice(0, 200));
    const bk = ud.fields.activeBookId.stringValue;
    const [dT, dY, dO] = await A.evaluate(() => { const f = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); const d = new Date(), y = new Date(), o = new Date(); y.setDate(d.getDate() - 1); o.setDate(d.getDate() - 3); return [f(d), f(y), f(o)]; });
    const S_ = v => ({ stringValue: v });
    const put = (id, type, amount, date, cat, note, ex = {}) => fsDoc(`books/${bk}/tx/${id}`, 'PATCH', { fields: { type: S_(type), amount: { integerValue: String(amount) }, cat: S_(cat), note: S_(note), who: S_('Mẹ Na'), method: S_('Ngân hàng'), date: S_(date), month: S_(date.slice(0, 7)), by: S_(myUid), at: S_(date + 'T03:08:00.000Z'), updatedAt: S_(new Date().toISOString()), auto: S_('sms'), bank: S_('BIDV'), ...ex } });
    await put('smsT1', 'chi', 123456, dT, 'Chưa phân loại', 'TT QR cafe', { acct: S_('…8294'), bankBal: { integerValue: '5000000' } }); await put('smsY1', 'thu', 654321, dY, 'Chưa phân loại', 'NGUYEN VAN A chuyen tien'); await put('smsO1', 'chi', 11111, dO, 'Ăn uống', 'Grab');
    await A.selectOption('#hRng select', 'all'); await A.selectOption('#fType', '__auto'); await A.showFor('#list');
    await A.waitForFunction(() => document.querySelectorAll('#list .tx[data-id^="sms"]').length === 3, null, { timeout: 15000 }).catch(() => {});
    const cl = await A.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list .tx')].map(e => [e.dataset.id, e.classList.contains('au0') ? 'au0' : e.classList.contains('au1') ? 'au1' : '-'])));
    ok(JSON.stringify(cl) === '{"smsT1":"au0","smsY1":"au1","smsO1":"-"}' && await A.isVisible('#hAuto') && /tự ghi từ BIDV/.test(await text(A, '#list')),
      'lọc "Tự ghi từ tin nhắn ngân hàng" → 3 khoản app tự ghi; hôm nay nền màu 1, hôm qua nền màu 2, 3 ngày trước như thường; dòng nhỏ "tự ghi từ BIDV": ' + JSON.stringify(cl));
    await A.selectOption('#fType', ''); await A.waitForTimeout(300);
    ok(await A.evaluate(() => [...document.querySelectorAll('#list .tx:not([data-id^="sms"])')].every(e => !e.classList.contains('au0') && !e.classList.contains('au1'))), 'khoản ghi tay không tô màu');
    // #72 tài khoản trong dòng nhỏ; nút "N khoản chưa phân loại · Xem"
    ok(/tự ghi từ BIDV …8294/.test(await text(A, '#list .tx[data-id="smsT1"]')) && /^2 khoản chưa phân loại · Xem/.test(await text(A, '#hUncat')), '#72 dòng nhỏ "tự ghi từ BIDV …8294"; nút "2 khoản chưa phân loại · Xem"');
    await A.click('#hUncat'); await A.waitForTimeout(300);
    ok(JSON.stringify(await A.evaluate(() => [...document.querySelectorAll('#list .tx')].map(e => e.dataset.id).sort())) === '["smsT1","smsY1"]', '#72 bấm → chỉ khoản app tự ghi còn "Chưa phân loại"');
    await A.selectOption('#fType', ''); await A.waitForTimeout(300);
    // #69 chạm "App tự ghi hôm nay / hôm qua" → hiện ngay khoản app tự ghi ngày đó, dù đang chọn khoảng thời gian nào (VD "Hôm nay"); chạm lại → về như cũ
    { const ids = () => A.evaluate(() => [...document.querySelectorAll('#list .tx')].map(e => e.dataset.id));
      await A.selectOption('#hRng select', 'today'); await A.waitForTimeout(600);
      ok(await A.isVisible('#hAuto [data-af="au1"]') && !(await ids()).includes('smsY1'), 'đang xem "Hôm nay": chưa thấy khoản hôm qua, nhưng vẫn có nút "App tự ghi hôm qua"');
      await A.click('#hAuto [data-af="au1"]'); await A.waitForTimeout(300);
      ok(JSON.stringify(await ids()) === '["smsY1"]' && /^App tự ghi hôm qua \(\d\d\/\d\d\) · 1 khoản · thu 654\.321/.test(await text(A, '#hSum')) && (await A.getAttribute('#hAuto [data-af="au1"]', 'aria-pressed')) === 'true',
        'chạm "App tự ghi hôm qua" → hiện ngay đúng khoản app tự ghi hôm qua (không cần đổi ngày): ' + JSON.stringify(await ids()));
      ok(await A.isVisible('#hAfBar') && /^Đang xem: App tự ghi hôm qua \(\d\d\/\d\d\) · 1 khoản/.test(await text(A, '#hAfTxt')) && await A.isVisible('#hAfOff'), '#71 đang lọc → hiện rõ thanh "Đang xem: App tự ghi hôm qua … · ✕ Bỏ lọc"');
      await A.click('#hAuto [data-af="au0"]'); await A.waitForTimeout(300);
      ok(JSON.stringify(await ids()) === '["smsT1"]', 'chạm "App tự ghi hôm nay" → chỉ khoản app tự ghi hôm nay');
      await A.click('#hAuto [data-af="au0"]'); await A.waitForTimeout(300);
      ok((await ids()).includes('smsT1') && !(await ids()).includes('smsY1') && !/^App tự ghi/.test(await text(A, '#hSum')), 'chạm lại → về danh sách "Hôm nay" như cũ');
      { const off = async () => !/^App tự ghi/.test(await text(A, '#hSum')) && await A.isHidden('#hAfBar') && (await A.getAttribute('#hAuto [data-af="au1"]', 'aria-pressed')) === 'false';
        await A.click('#hAuto [data-af="au1"]'); await A.waitForTimeout(300); await A.click('#hAfOff'); await A.waitForTimeout(300);
        ok(await off() && (await ids()).includes('smsT1'), '#71 bấm "✕ Bỏ lọc" → về danh sách đang chọn');
        await A.click('#hAuto [data-af="au1"]'); await A.waitForTimeout(300); await A.selectOption('#hRng select', 'week'); await A.waitForTimeout(600);
        ok(await off(), '#71 đang lọc mà đổi khoảng thời gian → tự bỏ lọc');
        await A.selectOption('#hRng select', 'today'); await A.waitForTimeout(600);
        await A.click('#hAuto [data-af="au1"]'); await A.waitForTimeout(300); await A.click('#nav [data-nav="ghi"]'); await A.waitForTimeout(200); await A.click('#nav [data-nav="so"]'); await A.waitForTimeout(400);
        ok(await off(), '#71 đang lọc mà sang trang khác rồi quay lại → tự bỏ lọc (không kẹt)');
        await A.click('#hAuto [data-af="au1"]'); await A.waitForTimeout(300); await A.click('#mPrev'); await A.waitForTimeout(700);
        ok(await off(), '#71 đang lọc mà đổi tháng → tự bỏ lọc, Sổ chi hiện đủ khoản tháng đó');
        await A.click('#mNext'); await A.waitForTimeout(700); await A.selectOption('#hRng select', 'today'); await A.waitForTimeout(600); }
      ok(await A.evaluate(() => { const a = document.querySelector('#list .tx[data-id="smsT1"] .a'), c = getComputedStyle(a).color; return c === getComputedStyle(document.documentElement).getPropertyValue('--red').trim() || /rgb\(200, 50, 31\)|rgb\(240, 98, 90\)/.test(c); }), '#68 số tiền khoản chi màu đỏ');
      await A.selectOption('#hRng select', 'all'); await A.waitForTimeout(600); }
    // sửa khoản tự ghi (chọn danh mục) → vẫn là khoản tự ghi
    const tT = A.locator('#list .tx[data-id="smsT1"]'); await tT.scrollIntoViewIfNeeded(); const bx = await tT.boundingBox();
    await A.mouse.move(bx.x + 40, bx.y + bx.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up();
    await tT.locator('[data-edit]').click();
    ok(/Khoản app tự ghi từ tin BIDV: chọn danh mục/.test(await text(A, '#tMsg')) && (await A.inputValue('#amt')) === '123.456', 'sửa khoản tự ghi → nhắc chọn danh mục');
    await A.click('#cats [data-c="Ăn uống"]'); await A.click('#save');
    let after = {};
    for (let i = 0; i < 20; i++) { await A.waitForTimeout(400); after = (await fsDoc(`books/${bk}/tx/smsT1`)).fields || {}; if (after.cat && after.cat.stringValue === 'Ăn uống') break; }
    if (!(after.auto && after.bank)) console.log('    (sau khi sửa: ' + JSON.stringify(after).slice(0, 300) + ')');
    ok(after.cat.stringValue === 'Ăn uống' && after.auto && after.auto.stringValue === 'sms' && after.bank.stringValue === 'BIDV' && after.at.stringValue === dT + 'T03:08:00.000Z' && after.acct && after.acct.stringValue === '…8294' && after.bankBal && Number(after.bankBal.integerValue || after.bankBal.doubleValue) === 5000000, 'chọn danh mục Ăn uống → lưu, vẫn giữ dấu tự ghi (auto, bank, tài khoản, số dư theo tin) và đúng giờ giao dịch');
    // #72 ghi tay đúng khoản app đã tự ghi (chi 123.456 hôm nay) → hỏi; "Cập nhật vào khoản app đã ghi" → không thêm dòng
    { await A.showFor('#f'); await A.click('#tOut'); await A.fill('#amt', '123456'); await A.click('#cats [data-c="Đi lại"]'); await A.fill('#note', 'grab di lam'); await A.click('#save'); await A.waitForTimeout(300);
      ok(await A.isVisible('#dupBox') && /App đã tự ghi khoản giống vậy từ tin BIDV/.test(await text(A, '#dupBox')), '#72 ghi tay trùng khoản app tự ghi → hiện "App đã tự ghi khoản giống vậy…"');
      await A.click('#dupBox [data-dup="into"]');
      let d2 = {}; for (let i = 0; i < 20; i++) { await A.waitForTimeout(400); d2 = (await fsDoc(`books/${bk}/tx/smsT1`)).fields || {}; if (d2.cat && d2.cat.stringValue === 'Đi lại') break; }
      ok(d2.cat.stringValue === 'Đi lại' && d2.note.stringValue === 'grab di lam' && d2.auto.stringValue === 'sms' && /Đã cập nhật vào khoản app tự ghi/.test(await text(A, '#tMsg')), '#72 "Cập nhật vào khoản app đã ghi" → sửa đúng khoản đó (danh mục, nội dung), vẫn là khoản tự ghi'); }
    // #72 Cài đặt › Số dư: số dư tài khoản ngân hàng theo tin nhắn
    await A.showFor('#bkBox'); await A.waitForFunction(() => /BIDV …8294/.test(document.querySelector('#bkBox').textContent), null, { timeout: 10000 }).catch(() => {});
    ok(/BIDV …8294/.test(await text(A, '#bkBox')) && /5\.000\.000/.test(await text(A, '#bkBox')), '#72 Cài đặt › Số dư: "Tài khoản ngân hàng (theo tin nhắn)" BIDV …8294 5.000.000');
    // Cài đặt › Ghi nhanh: công tắc "Tự ghi từ tin nhắn ngân hàng" (APK cũ → nhắc cài bản mới; APK mới → bật/tắt + quyền Truy cập thông báo)
    await A.showFor('#smsBox');
    ok(await A.isDisabled('#smsOn') && /Cần cài bản app mới \(2\.9\.7\)/.test(await text(A, '#smsBox')), 'APK cũ (chưa có chức năng) → công tắc mờ, nhắc cài bản app 2.9.7');
    await A.evaluate(() => { window.__sms = true; window.Android.setSmsAuto = v => { window.__sms = v; return JSON.stringify({ smsAuto: v, noti: true, smsLast: v ? '−123.456 ₫ · BIDV · 10:08 12/12' : '' }); }; window.Android.getConfig = () => JSON.stringify({ smsAuto: window.__sms, noti: true, smsLast: '−123.456 ₫ · BIDV · 10:08 12/12' }); });
    await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await A.waitForTimeout(700);
    ok(!(await A.isDisabled('#smsOn')) && await A.isChecked('#smsOn') && /Lần tự ghi gần nhất: −123\.456 ₫ · BIDV/.test(await text(A, '#smsBox')), 'APK 2.9.7: công tắc bật sẵn, hiện quyền Truy cập thông báo + lần tự ghi gần nhất');
    await A.uncheck('#smsOn'); ok(await A.evaluate(() => window.__sms) === false && /Đã tắt tự ghi/.test(await text(A, '#tMsg')), 'tắt công tắc → app ngừng tự ghi');
    await A.check('#smsOn'); ok(await A.evaluate(() => window.__sms) === true, 'bật lại');
    ok(/cần cài bản app mới \(2\.9\.9\)/.test(await text(A, '#smsBox')), '#72 APK 2.9.8 → nhắc cài bản 2.9.9 để quét tin nhắn cũ');
    await A.evaluate(() => { let st = ''; window.Android.scanSms = d => { st = 'Đang quét tin nhắn ' + d + ' ngày qua…'; setTimeout(() => { st = 'Đã quét ' + d + ' ngày: đọc được 4 tin ngân hàng · ghi thêm 1 khoản · 3 khoản đã có nên bỏ qua.' }, 1500); return window.Android.getConfig(); };
      const g = window.Android.getConfig; window.Android.getConfig = () => JSON.stringify({ ...JSON.parse(g()), smsScan: st }); });
    await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await A.waitForTimeout(500);
    await A.click('#smsBox [data-scan="7"]'); await A.waitForTimeout(4000);
    ok(/Đã quét 7 ngày: đọc được 4 tin ngân hàng · ghi thêm 1 khoản/.test(await text(A, '#smsBox')), '#72 APK 2.9.9: bấm "Quét 7 ngày qua" → hiện kết quả quét');
    for (const id of ['smsT1', 'smsY1', 'smsO1']) await fsDoc(`books/${bk}/tx/${id}`, 'DELETE');
    // #74 ô Giờ ở Ghi chép: chọn 00:19 → lưu đúng ngày + giờ đó (tset); bỏ trống → lúc bấm Lưu như cũ
    { await A.showFor('#f'); await A.click('#tOut'); await A.fill('#amt', '4321'); await A.click('#cats [data-c="Ăn uống"]'); await A.fill('#time', '00:19'); await A.dispatchEvent('#time', 'input');
      ok(/^Lưu đúng 00:19 ngày \d\d\/\d\d\/\d{4}$/.test(await text(A, '#timeH')) && await A.isVisible('#timeX'), '#74 chọn giờ 00:19 → ghi rõ "Lưu đúng 00:19 ngày …", có nút "Bỏ giờ đã chọn"');
      await A.click('#save');
      const want = await A.evaluate(d => new Date(d + 'T00:19:00').toISOString(), dT);
      let hit = null; for (let i = 0; i < 20 && !hit; i++) { await A.waitForTimeout(400); const ls = await fsDoc(`books/${bk}/tx?pageSize=500`); hit = (ls.documents || []).find(d => d.fields && d.fields.amount && Number(d.fields.amount.integerValue) === 4321); }
      ok(hit && hit.fields.at.stringValue === want && hit.fields.tset && hit.fields.tset.booleanValue === true && (await A.inputValue('#time')) === '', '#74 lưu đúng giờ đã chọn (' + want + '), ô Giờ trống lại sau khi lưu: ' + (hit && hit.fields.at.stringValue));
      if (hit) await fetch(`http://${EMU.firestore}/v1/${hit.name}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }); }
    await A.selectOption('#hRng select', 'month'); await A.showFor('#list');
    await A.waitForFunction(() => !document.querySelector('#list .tx[data-id^="sms"]'), null, { timeout: 15000 }).catch(() => {});
    await A.showFor('#trend'); }
  // Xu hướng lọc theo người (Bố Tuấn ghi 200k Đi lại + 77k Mua sắm tháng này)
  await A.waitForTimeout(800);
  ok((await A.inputValue('#trWho')) === '' && await A.locator('#trWho option', { hasText: 'Bố Tuấn' }).count() === 1, 'Xu hướng có ô lọc theo người, mặc định "Mọi người"');
  await A.selectOption('#trWho', 'Bố Tuấn');
  ok(/gần nhất · Bố Tuấn: .*tổng chi 277\.000/.test(await text(A, '#trSum')), 'lọc "Bố Tuấn" → chỉ tính khoản của Bố (200.000 + 77.000): ' + (await text(A, '#trSum')).slice(0, 90));
  await A.click('#trMode [data-m=nhom]');
  ok((await text(A, '#trLeg')).includes('Đi lại') && !(await text(A, '#trLeg')).includes('Tiết kiệm'), 'Theo nhóm khi lọc Bố chỉ có danh mục của Bố (Đi lại, Mua sắm), không có Tiết kiệm của Mẹ');
  await A.click('#trMode [data-m=tong]');
  await A.selectOption('#trWho', '');
  ok((await text(A, '#trSum')).includes('tổng chi 822.000') && !(await text(A, '#trSum')).includes('Bố Tuấn'), 'chọn lại "Mọi người" → như cũ');

  console.log('G9. Số dư: Tiền chi tiêu + Tiết kiệm');
  {
    const num = t => Number(String(t || '').replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')) || 0;
    await A.showFor('#fundG');
    ok(/Chưa nhập/.test(await text(A, '#fundG')) && await A.isHidden('#fundS'), 'chưa nhập số dư → Ghi chép có ô "Nhập số dư", Sổ ghi chưa hiện số dư');
    await A.locator('#fundG [data-fund]').click();
    ok(await A.isVisible('#fdSpend') && await A.isHidden('#mvBox'), 'bấm "Nhập số dư ›" → mở Cài đặt › Số dư (chưa có Chuyển quỹ)');
    await A.locator('#fdSpend').pressSequentially('3045228'); await A.locator('#fdSave').pressSequentially('22467764');
    ok((await A.inputValue('#fdSpend')) === '3.045.228', 'ô số dư tự chấm nghìn: 3.045.228');
    await A.click('#fdSet');
    await waitText(A, '#fdSpendG', /3\.045\.228/).catch(async e => { console.log('    [debug] toast=' + await text(A, '#tMsg') + ' | fundG=' + await text(A, '#fundG') + ' | funds=' + await A.evaluate(() => document.querySelector('#fdInfo').textContent + ' set=' + document.querySelector('#fdSet').textContent) + ' | errs=' + A._errs.join(' || ')); await A.screenshot({ path: SHOTS + '/14-loi-so-du.png' }); throw e; });
    ok(/22\.467\.764/.test(await text(A, '#fdSaveG')), 'lưu số dư → Tiền chi tiêu 3.045.228 ₫, Tiết kiệm 22.467.764 ₫; các khoản đã ghi trước đó KHÔNG cộng trừ thêm');
    await waitText(B, '#fdSpendG', /3\.045\.228/);
    ok(true, 'sổ chung: máy Bố cũng thấy đúng số dư');
    const add = async (type, amount, cat, note) => { await A.showFor('#amt'); await A.click(type === 'thu' ? '#tIn' : '#tOut'); await A.fill('#amt', amount); await A.click(`#cats [data-c="${cat}"]`); await A.fill('#note', note); await A.click('#save'); };
    await add('thu', '500000', 'Lương', 'hoa hong sd');
    await add('chi', '50000', 'Ăn uống', 'an trua sd');
    await waitText(A, '#fdSpendG', /3\.495\.228/);
    ok(/22\.467\.764/.test(await text(A, '#fdSaveG')), 'ghi Thu 500.000 + Chi 50.000 → Tiền chi tiêu 3.495.228, Tiết kiệm KHÔNG đổi');
    await add('chi', '1000000', 'Tiết kiệm', 'bo tiet kiem sd');
    await waitText(A, '#fdSpendG', /2\.495\.228/);
    ok(/23\.467\.764/.test(await text(A, '#fdSaveG')), 'ghi Chi "Tiết kiệm" 1.000.000 → Tiền chi tiêu 2.495.228, Tiết kiệm 23.467.764');
    // sửa khoản ghi sau lúc chốt → số dư tính lại; lúc tạo khoản giữ nguyên
    await A.showFor('#list'); const row = () => A.locator('#list .tx', { hasText: 'an trua sd' });
    await A.waitForTimeout(400); await row().scrollIntoViewIfNeeded(); const bx = await row().boundingBox();
    await A.mouse.move(bx.x + 40, bx.y + bx.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up(); await A.waitForTimeout(300);
    await row().locator('[data-edit]').click(); await A.fill('#amt', '80000'); await A.click('#save');
    await waitText(A, '#fdSpendG', /2\.465\.228/);
    ok(true, 'sửa khoản chi 50.000 → 80.000 → Tiền chi tiêu tự tính lại 2.465.228');
    await A.showFor('#fundS');
    ok(await A.isVisible('#fundS') && /2\.465\.228/.test(await text(A, '#fundS')) && /mỗi ngày/.test(await text(A, '#fundS')), 'Sổ ghi hiện số dư ở đầu + mức nên tiêu mỗi ngày đến hết tháng');
    await A.showFor('#mvBox');
    ok(await A.isVisible('#mvBox') && (await A.textContent('#fdSet')) === 'Chỉnh số dư', 'đã có số dư → có Chuyển quỹ, nút đổi thành "Chỉnh số dư"');
    await A.selectOption('#mvDir', 'save'); await A.fill('#mvAmt', '200000'); await A.click('#mvBtn');
    await waitText(A, '#fdSpendG', /2\.665\.228/);
    ok(/23\.267\.764/.test(await text(A, '#fdSaveG')) && /Tiết kiệm → Chi tiêu/.test(await text(A, '#mvList')), 'Chuyển quỹ 200.000 từ Tiết kiệm → Tiền chi tiêu 2.665.228, Tiết kiệm 23.267.764, có dòng lịch sử');
    const sOut = await text(A, '#sOut');
    await A.fill('#fdSpend', '1.000.000'); await A.click('#fdSet');
    await waitText(A, '#fdSpendG', /^1\.000\.000/);
    ok(/23\.267\.764/.test(await text(A, '#fdSaveG')) && (await text(A, '#sOut')) === sOut, 'Chỉnh số dư Tiền chi tiêu = 1.000.000 → Tiết kiệm giữ nguyên, Tổng chi tháng không đổi');
    await add('chi', '30000', 'Ăn uống', 'sau chinh sd');
    await waitText(A, '#fdSpendG', /^970\.000/);
    ok(true, 'sau khi chỉnh, khoản chi mới 30.000 → Tiền chi tiêu 970.000 (khoản cũ không tính lại)');
    // #56 Sổ ghi: chạm 1 khoản → "Số dư ngay sau khoản này" (tính lùi từ số dư hiện tại: bỏ các khoản + chuyển quỹ đứng sau nó)
    await A.showFor('#list'); await A.waitForTimeout(400);
    const tr = n => A.locator('#list .tx', { hasText: n }).first();
    const balOf = async () => { await waitText(A, '#list .balat', /Tổng/, 15000).catch(async e => { console.log('    [debug] balat=' + await text(A, '#list .balat') + ' | balon=' + await A.locator('#list .tx.balon').count() + ' | armed=' + await A.locator('#list .tx.armed').count() + ' | toast=' + await text(A, '#tMsg') + ' | gs=' + await text(A, '#gsStatus') + ' | errs=' + A._errs.join(' || ')); throw e; }); const t = await text(A, '#list .balat'), g = re => num((t.match(re) || [])[1]);
      return { t, sp: g(/Tiền chi tiêu\s*([−-]?[\d.,]+)/), sv: g(/Tiết kiệm\s*([−-]?[\d.,]+)/), tot: g(/Tổng\s*([−-]?[\d.,]+)/) }; };
    await tr('sau chinh sd').locator('.t').click();
    const b1 = await balOf();
    ok(b1.sp > 0 && b1.sv > 0 && Math.abs(b1.tot - b1.sp - b1.sv) < 1 && await A.locator('#list .balat').count() === 1 && /sau chinh sd/.test(await text(A, '#list .tx.balon')), 'chạm khoản "sau chinh sd" → dưới khoản hiện "Số dư ngay sau khoản này": Tiền chi tiêu · Tiết kiệm · Tổng: ' + b1.t);
    await tr('bo tiet kiem sd').locator('.t').click(); await A.waitForTimeout(300);
    const b2 = await balOf();
    ok(Math.abs(b2.sp - (b1.sp + 30000 - 200000)) < 1 && Math.abs(b2.sv - (b1.sv + 200000)) < 1 && await A.locator('#list .balat').count() === 1 && /bo tiet kiem sd/.test(await text(A, '#list .tx.balon')),
      'chạm "bo tiet kiem sd" (trước đó 1 khoản) → bỏ thêm khoản chi 30.000 và lần Chuyển quỹ 200.000 Tiết kiệm → Chi tiêu ở giữa (dù đã Chỉnh số dư sau đó): Tiền chi tiêu −170.000, Tiết kiệm +200.000; chỉ mở 1 khoản: ' + b2.t);
    await tr('bo tiet kiem sd').locator('.t').click(); await A.waitForTimeout(300);
    ok(await A.locator('#list .balat').count() === 0, 'chạm lại khoản đó → ẩn số dư');
    // #58 số dư sau từng khoản hiện nhỏ dưới số tiền (khớp với khung chạm ở trên)
    await tr('sau chinh sd').locator('.rb').first().waitFor({ timeout: 8000 });
    const rb1 = (await tr('sau chinh sd').locator('.rb').allTextContents()).join(' | '), rb2 = (await tr('bo tiet kiem sd').locator('.rb').allTextContents()).join(' | ');
    ok(num(rb1) === b1.sp && /^còn /.test(rb1) && /^còn /.test(rb2) && num(rb2.split('|')[0]) === b2.sp && /TK /.test(rb2) && num(rb2.split('|')[1]) === b2.sv,
      'dưới số tiền mỗi khoản có số nhỏ "còn …" = Tiền chi tiêu ngay sau khoản đó (khớp khung chạm); khoản Tiết kiệm có thêm "TK …": ' + rb1 + ' / ' + rb2);
    const ba = await A.evaluate(() => { const L = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString();
      return DB.balanceAfter({ since: L(2026, 1, 1), spend: 0, save: 0, moves: [{ from: 'save', amount: 100, at: L(2026, 3, 5, 10) }], hist: [{ from: 'spend', amount: 10, at: L(2026, 3, 5, 11) }, { from: 'interest', amount: 7, at: L(2026, 3, 6) }, { from: 'spend', amount: 999, at: L(2026, 3, 5, 8) }] }, { spend: 1000, save: 500 },
        [{ id: 'a', type: 'chi', amount: 50, cat: 'Ăn uống', date: '2026-03-05', at: L(2026, 3, 5, 9) }, { id: 'b', type: 'chi', amount: 30, cat: 'Tiết kiệm', date: '2026-03-06', at: L(2026, 3, 6, 9) }, { id: 'c', type: 'thu', amount: 200, cat: 'Lương', date: '2026-03-04', at: L(2026, 3, 7, 9) }],
        { id: 'a', date: '2026-03-05', at: L(2026, 3, 5, 9) }); });
    ok(ba.spend === 940 && ba.save === 553 && ba.total === 1493 && ba.interest === 7, 'tính lùi theo ngày + lúc tạo: bỏ khoản ngày sau (bỏ tiết kiệm 30), chuyển quỹ sau đó (kể cả trước lần chốt lại: 10) và lãi sau đó (7); giữ khoản ghi sau nhưng ngày trước (thu 200) và chuyển quỹ trước khoản (999): ' + JSON.stringify(ba));
    // "Còn lại tháng này" khớp Tiền chi tiêu khi đã nhập Số dư (yêu cầu #49); xem tháng khác vẫn là Thu − Chi như cũ
    await A.click('#mLbl'); await A.click('#mpNow'); await A.showFor('#bal'); await A.waitForTimeout(500);
    ok(/^970\.000/.test(await text(A, '#bal')) && /Thu − Chi trong tháng/.test(await text(A, '#balNet')), '"Còn lại tháng này" = Tiền chi tiêu 970.000 (khớp Số dư); dòng nhỏ vẫn ghi Thu − Chi trong tháng: ' + (await text(A, '#balNet')));
    await A.click('#mPrev'); await A.waitForTimeout(800);
    ok(await A.isHidden('#balNet') && !/^970\.000/.test(await text(A, '#bal')), 'xem tháng trước → "Còn lại" là Thu − Chi của tháng đó như cũ (' + (await text(A, '#bal')) + ')');
    await A.click('#mNext'); await A.waitForTimeout(500);
    // #57 lãi tiết kiệm hằng ngày: ô lãi suất %/năm ở Cài đặt › Số dư
    await A.showFor('#fundG'); await A.locator('#fundG [data-fund]').click(); await A.showFor('#rtBox');
    ok(await A.isVisible('#rtBox') && /Chưa tính lãi/.test(await text(A, '#rtInfo')), 'Cài đặt › Số dư có ô "Lãi suất (%/năm)", chưa tính lãi');
    await A.fill('#rtVal', '4,5'); await A.click('#rtSet');
    await waitText(A, '#rtInfo', /Đang tính 4,5%\/năm/, 8000);
    ok(/23\.267\.764/.test(await text(A, '#fdSaveG')), 'lưu lãi suất 4,5%/năm → "Đang tính 4,5%/năm"; lãi hôm nay trả sáng mai nên Tiết kiệm chưa đổi (23.267.764)');
    // thứ 2 05/01/2026 → thứ 5 08/01
    const it = await A.evaluate(() => { const L = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString(), now = new Date(2026, 0, 8, 12).getTime();
      const f = { since: L(2026, 1, 5, 12), spend: 0, save: 1000000, rates: [{ at: L(2026, 1, 5, 12), r: 3.65 }] };
      const dep = { id: 'd', type: 'chi', cat: 'Tiết kiệm', amount: 1000000, date: '2026-01-06', at: L(2026, 1, 6, 5) };
      const a = DB.fundBalances(f, [], now), c = DB.fundBalances({ ...f, rates: [...f.rates, { at: L(2026, 1, 7, 6), r: 0 }] }, [], now), b = DB.fundBalances(f, [dep], now);
      const w = DB.fundBalances({ ...f, moves: [{ from: 'save', amount: 500000, at: L(2026, 1, 6, 13) }] }, [dep], now);
      return { a: a.ev.map(e => e.amount), as: a.save, c: c.ev.map(e => e.amount), b: b.ev.map(e => e.amount), ba: DB.balanceAfter(f, b, [dep], dep).save, w: w.ev.map(e => e.amount) }; });
    ok(JSON.stringify(it) === '{"a":[100,101,101],"as":1000302,"c":[100,101],"b":[100,101,201],"ba":2000100,"w":[100,51,151]}',
      'tính lãi theo ngày: 1.000.000 × 3,65%/năm → 100 · 101 · 101 (nhập gốc, làm tròn lên); đổi 0% từ ngày 3 → ngày đó không lãi; bỏ thêm 1.000.000 thứ 3 → có lãi từ thứ 4; rút 500.000 cùng ngày → trừ vào phần đang có lãi: ' + JSON.stringify(it));
    // #80 lịch sử "Tiền lời" thật 07–16/12/2026: nạp T7, CN chỉ có lãi từ thứ 2
    const real = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), m = (from, amount, at) => ({ from, amount, at }), rates = [{ at: L(7), r: 4.8 }];
      const moves = [m('spend', 11000000, L(8, 9, 24)), m('spend', 1500000, L(9, 0, 23)), m('spend', 4088024, L(9, 13, 33)), m('save', 4069800, L(9, 14, 53)), m('spend', 44988, L(10, 8, 38)), m('spend', 1000000, L(12, 10)), m('spend', 2000000, L(12, 18, 9)),
        m('spend', 700000, L(13, 12, 19)), m('save', 2000000, L(14, 12, 22)), m('spend', 1500000, L(15, 13, 24)), m('spend', 500000, L(16, 18, 38)), m('save', 130000, L(16, 23, 21)), m('spend', 130000, L(16, 23, 21))];
      const b = DB.fundBalances({ since: L(7), spend: 0, save: 3837764, rates, moves }, [], new Date(2026, 11, 17, 14).getTime());
      const cn = DB.fundBalances({ since: L(13, 20), spend: 0, save: 20109870, rates, moves: [], hist: [m('spend', 700000, L(13, 12, 19))] }, [{ id: 'x', type: 'chi', cat: 'Tiết kiệm', amount: 3000000, date: '2026-12-12', at: L(12, 10) }], new Date(2026, 11, 15, 9).getTime());
      const ef = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-31'].map(x => new Date(DB.earnFrom(new Date(x + 'T12:00').getTime())).getDate());
      return { lai: b.ev.map(e => e.amount), save: b.save, cn: cn.ev.map(e => e.amount), ef }; });
    const that = [505, 505, 1417, 2151, 2158, 2158, 2159, 2382, 2383, 2564];
    ok(real.lai.length === 10 && real.lai.every((x, i) => Math.abs(x - that[i]) <= 1) && real.lai.filter((x, i) => x === that[i]).length === 8 && real.save === 20119358, '#80 khớp "Tiền lời" thật 10 ngày (lệch tối đa 1 ₫, số dư cuối đúng 20.119.358): ' + JSON.stringify(real));
    ok(JSON.stringify(real.cn) === '[2159,2645]' && JSON.stringify(real.ef) === '[18,21,21,21,4]', '#80 chốt số dư tối CN sau khi nạp T7, CN → lãi CN chưa tính 3.700.000, thứ 2 mới tính; ngày có lãi: T5→T6, T6/T7/CN→T2, 31/12→04/01: ' + JSON.stringify(real));
    // #82 ghi bù khoản nạp hôm trước + chỉnh số dư 1 sổ: sáng hôm sau lãi vẫn đúng như ví
    const bu = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), now = new Date(2026, 11, 18, 9).getTime();
      const f = { since: L(15, 9), spend: 2000000, save: 18114411, rates: [{ at: L(15, 9), r: 4.8 }], moves: [{ from: 'spend', amount: 1500000, at: L(15, 13, 24) }] };
      const thu = { id: 't', type: 'thu', cat: 'Tiết kiệm', amount: 500000, date: '2026-12-16', at: L(17, 15) };
      const a = DB.fundBalances(f, [thu], now), b = DB.fundBalances({ ...f, moves: [...f.moves, { adj: true, amount: 499984, at: L(17, 15) }] }, [], now);
      const c = DB.fundBalances({ ...f, since: L(16, 9) }, [{ ...thu, date: '2026-12-12' }], now);
      return { a: [a.ev.map(e => e.amount), a.save, a.spend], b: [b.ev.map(e => e.amount), b.save], c: c.save > 0 && c.ev.length }; });
    ok(JSON.stringify(bu) === '{"a":[[2383,2580,2646],20122020,500000],"b":[[2383,2580,2646],20122004],"c":2}', '#82 ghi bù 500.000 nạp hôm trước / Chỉnh số dư 1 sổ → lãi hôm nay 2.646 như ví: ' + JSON.stringify(bu));
    // #66 chi "Tiết kiệm" luôn có ô chọn sổ (kể cả mới có 1 sổ), có nút "Mở sổ mới"
    await A.showFor('#amt'); await A.click('#tOut'); await A.click('#cats [data-c="Tiết kiệm"]');
    ok(await A.isVisible('#pkRow') && (await A.locator('#pkSel option').allTextContents()).length === 1 && /^Tiết kiệm chung/.test((await A.locator('#pkSel option').allTextContents())[0]) && /Mới có 1 sổ/.test(await text(A, '#pkNote')) && await A.isVisible('#pkGo'),
      'mới có 1 sổ: chọn danh mục Tiết kiệm vẫn hiện ô "Vào sổ tiết kiệm" (Tiết kiệm chung + số dư) và nút "Mở sổ mới"');
    await A.click('#cats [data-c="Ăn uống"]'); ok(await A.isHidden('#pkRow'), 'danh mục khác → không có ô chọn sổ');
    // #62 nhiều sổ tiết kiệm, mỗi sổ một lãi suất riêng: lãi hằng ngày (ví) hoặc có kỳ hạn (đến hạn tự gửi tiếp cả gốc lẫn lãi)
    await A.showFor('#pkBox');
    ok(await A.isVisible('#pkBox') && (await A.locator('#pkList .pkr').count()) === 1 && /Tiết kiệm chung/.test(await text(A, '#pkList')) && await A.isHidden('#mvPkW'), 'Cài đặt › Số dư có mục "Sổ tiết kiệm": mới có sổ chung; Chuyển quỹ chưa có ô chọn sổ');
    await A.click('#pkNew'); await A.fill('#pkName', 'Ví sinh lời'); await A.fill('#pkRate', '4,8'); await A.fill('#pkAmt', '500000'); await A.selectOption('#pkSrc', 'spend'); await A.click('#pkSave');
    await waitText(A, '#fdSpendG', /^470\.000/);
    ok(/23\.767\.764/.test(await text(A, '#fdSaveG')) && /Ví sinh lời/.test(await text(A, '#pkList')) && /4,8%\/năm/.test(await text(A, '#pkList')), 'mở sổ "Ví sinh lời" 4,8%/năm 500.000 lấy từ Tiền chi tiêu → Tiền chi tiêu 470.000, Tiết kiệm (tổng các sổ) 23.767.764');
    const st = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 10); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await A.click('#pkNew'); await A.fill('#pkName', 'Sổ VCB 6 tháng'); await A.selectOption('#pkKind', 'term');
    ok(await A.isVisible('#pkTerm') && await A.isVisible('#pkStart'), 'chọn loại "Có kỳ hạn" → hiện ô Kỳ hạn + Ngày gửi');
    await A.fill('#pkRate', '5,5'); await A.selectOption('#pkTerm', '6'); await A.fill('#pkAmt', '10000000'); await A.fill('#pkStart', st); await A.selectOption('#pkSrc', 'have'); await A.click('#pkSave');
    await waitText(A, '#fdSaveG', /33\.767\.764/);
    const vcb = await text(A, '#pkList');
    ok(/^470\.000/.test(await text(A, '#fdSpendG')) && /Có kỳ hạn 6 tháng · 5,5%\/năm/.test(vcb) && /đến hạn \d\d\/\d\d\/\d{4}/.test(vcb) && /lãi đến hạn ≈ \+2\d\d\.\d{3}/.test(vcb) && /tự gửi tiếp cả gốc lẫn lãi/.test(vcb) && /3 sổ/.test(await text(A, '#fundG')),
      'mở sổ kỳ hạn 6 tháng 5,5% 10.000.000 tiền có sẵn → Tiền chi tiêu giữ nguyên, Tiết kiệm 33.767.764; hiện ngày đến hạn + lãi đến hạn (~274 nghìn) + "tự gửi tiếp"; ô số dư ghi "3 sổ"');
    await waitText(B, '#fdSaveG', /33\.767\.764/);
    ok(true, 'máy Bố cũng thấy các sổ mới (Tiết kiệm 33.767.764)');
    { const fg = await text(A, '#fundG .pkls'); ok(/Tiết kiệm chung[\s\S]*23\.267\.764[\s\S]*Ví sinh lời[\s\S]*lãi 4,8%\/năm[\s\S]*500\.000[\s\S]*Sổ VCB 6 tháng[\s\S]*kỳ hạn 6 tháng · đến hạn \d\d\/\d\d\/\d{4}[\s\S]*10\.000\.000/.test(fg) && /tổng 3 sổ/.test(await text(A, '#fundG')),
      'ô Số dư (Ghi chép/Sổ ghi): Tiết kiệm hiện tổng + từng sổ (tên, lãi suất / kỳ hạn, số tiền): ' + fg.replace(/\s+/g, ' ').slice(0, 120)); }
    await A.showFor('#amt'); await A.click('#tOut'); await A.fill('#amt', '300000'); await A.click('#cats [data-c="Tiết kiệm"]');
    ok(await A.isVisible('#pkRow') && /^Tiết kiệm chung( · 4,5%\/năm)? · [\d.]+ ₫\|Ví sinh lời · 4,8%\/năm · 500\.000 ₫$/.test((await A.locator('#pkSel option').allTextContents()).join('|')) && /Sổ có kỳ hạn \(Sổ VCB 6 tháng\) không gửi thêm/.test(await text(A, '#pkNote')), 'ghi Chi "Tiết kiệm" → có ô "Vào sổ tiết kiệm" (chỉ sổ lãi hằng ngày; sổ kỳ hạn không bỏ thêm được)');
    await A.selectOption('#pkSel', await A.evaluate(() => [...document.querySelectorAll('#pkSel option')].find(o => /Ví sinh lời/.test(o.textContent)).value)); await A.fill('#note', 'bo vi sinh loi'); await A.click('#save');
    await waitText(A, '#fdSpendG', /^170\.000/);
    await A.showFor('#pkList'); await waitText(A, '#pkList', /800\.000/);
    ok(/34\.067\.764/.test(await text(A, '#fdSaveG')), 'chi "Tiết kiệm" 300.000 vào Ví sinh lời → sổ đó 800.000, Tiền chi tiêu 170.000, tổng Tiết kiệm 34.067.764');
    ok(await A.isVisible('#mvPkW'), 'có ≥ 2 sổ lãi hằng ngày → Chuyển quỹ có ô chọn sổ');
    const vid = await A.evaluate(() => [...document.querySelectorAll('#mvPk option')].find(o => /Ví sinh lời/.test(o.textContent)).value);
    await A.selectOption('#mvDir', 'save'); await A.selectOption('#mvPk', vid); await A.fill('#mvAmt', '100000'); await A.click('#mvBtn');
    await waitText(A, '#fdSpendG', /^270\.000/);
    await waitText(A, '#pkList', /700\.000/);
    ok(/\(Ví sinh lời\)/.test(await text(A, '#mvList')) && /Mở sổ Ví sinh lời/.test(await text(A, '#mvList')), 'Chuyển quỹ 100.000 từ Ví sinh lời → Tiền chi tiêu 270.000, sổ còn 700.000; lịch sử ghi tên sổ + dòng "Mở sổ"');
    const tid = await A.evaluate(() => [...document.querySelectorAll('#pkList .pkr')].find(r => /VCB/.test(r.textContent)).dataset.pk);
    // #63 rút tiết kiệm phải chọn sổ rút: Chuyển quỹ "Rút từ sổ" có cả sổ kỳ hạn (rút bớt); nút "Rút bớt" ở từng sổ
    await A.selectOption('#mvDir', 'spend');
    ok(!(await A.locator('#mvPk option').allTextContents()).some(t => /VCB/.test(t)) && (await text(A, '#mvPkL')) === 'Bỏ vào sổ', 'Chuyển quỹ chiều bỏ vào: ô "Bỏ vào sổ" chỉ có sổ lãi hằng ngày');
    await A.click(`[data-pk-out="${tid}"]`); await A.waitForTimeout(500);
    ok((await A.inputValue('#mvDir')) === 'save' && (await A.inputValue('#mvPk')) === tid && (await text(A, '#mvPkL')) === 'Rút từ sổ' && await A.isVisible('#mvPkHint') && /phần còn lại vẫn gửi tiếp/.test(await text(A, '#mvPkHint')),
      'bấm "Rút bớt" ở sổ VCB → Chuyển quỹ tự chọn "Tiết kiệm → Tiền chi tiêu" + "Rút từ sổ: Sổ VCB…" + nhắc phần còn lại vẫn gửi kỳ hạn');
    await A.fill('#mvAmt', '20000000'); await A.click('#mvBtn');
    ok(/chỉ có 10\.000\.000/.test(await text(A, '#tMsg')), 'rút quá số trong sổ → nhắc, không chuyển');
    await A.fill('#mvAmt', '1000000'); await A.click('#mvBtn');
    await waitText(A, '#fdSpendG', /^1\.270\.000/);
    await waitText(A, '#pkList', /9\.000\.000/);
    ok(/32\.967\.764/.test(await text(A, '#fdSaveG')) && /lãi đến hạn ≈ \+\d{3}\.\d{3}/.test(await text(A, '#pkList')) && /\(Sổ VCB 6 tháng\)/.test(await text(A, '#mvList')),
      'rút bớt 1.000.000 từ sổ VCB → sổ còn 9.000.000 (vẫn kỳ hạn, lãi tính trên gốc còn lại), Tiền chi tiêu 1.270.000, Tiết kiệm 32.967.764; lịch sử ghi tên sổ');
    await A.click(`[data-pk-close="${tid}"]`);
    ok((await A.inputValue('#pkGot')) === '9.000.000', 'bấm "Rút & đóng sổ" → ô số tiền nhận về điền sẵn số trong sổ');
    await A.fill('#pkGot', '9.010.000'); await A.click(`[data-pk-ok="${tid}"]`);
    await waitText(A, '#fdSpendG', /^10\.280\.000/);
    ok(/23\.967\.764/.test(await text(A, '#fdSaveG')) && /Đã đóng: Sổ VCB 6 tháng/.test(await text(A, '#pkList')) && /2 sổ/.test(await text(A, '#fundG')), 'rút bớt 1.000.000 rồi đóng sổ VCB nhận về 9.010.000 → Tiền chi tiêu 10.280.000, Tiết kiệm còn 23.967.764 (sổ chung + Ví 700.000), sổ hiện ở "Đã đóng"');
    const vid2 = await A.evaluate(() => [...document.querySelectorAll('#pkList .pkr')].find(r => /Ví sinh lời/.test(r.textContent)).dataset.pk);
    await A.click(`[data-pk-edit="${vid2}"]`); ok(await A.isHidden('#pkKindW') && (await A.inputValue('#pkRate')) === '4,8', 'Sửa sổ → chỉ đổi tên + lãi suất');
    await A.fill('#pkRate', '5'); await A.click('#pkSave'); await waitText(A, '#pkList', /5%\/năm/);
    ok(/Ví sinh lời/.test(await text(A, '#pkList')), 'đổi lãi suất Ví sinh lời → 5%/năm (tính từ hôm nay)');
    ok((await text(A, 'label[for=fdSave]')) === 'Tiết kiệm – Tiết kiệm chung' && (await A.inputValue('#fdSave')) === '23.267.764', 'có nhiều sổ → ô Chỉnh số dư "Tiết kiệm – Tiết kiệm chung" là số của sổ chung');
    await A.fill('#fdSave', '23.000.000'); await A.click('#fdSet');
    await waitText(A, '#fdSaveG', /23\.700\.000/);
    ok(/Ví sinh lời/.test(await text(A, '#pkList')) && /700\.000/.test(await text(A, '#pkList')) && /^10\.280\.000/.test(await text(A, '#fdSpendG')), 'Chỉnh số dư sổ chung = 23.000.000 → Ví sinh lời giữ nguyên 700.000, tổng 23.700.000; sổ đã đóng bỏ khỏi danh sách');
    // #67 Gộp vào sổ khác: Ví sinh lời (700.000) gộp vào Tiết kiệm chung → Ví đóng, sổ chung +700.000, tổng Tiết kiệm và Tiền chi tiêu không đổi
    { const vid3 = await A.evaluate(() => [...document.querySelectorAll('#pkList .pkr')].find(r => /Ví sinh lời/.test(r.textContent)).dataset.pk);
      await A.click(`[data-pk-merge="${vid3}"]`);
      ok((await A.locator('#pkMgTo option').allTextContents()).join('|').startsWith('Tiết kiệm chung · 23.000.000') && (await A.inputValue('#pkMgAmt')) === '700.000' && /sẽ đóng sau khi gộp/.test(await text(A, '#pkList')),
        'bấm "Gộp vào sổ khác" ở Ví sinh lời → chọn sổ nhận (Tiết kiệm chung), số tiền điền sẵn 700.000, nhắc sổ sẽ đóng');
      await A.click(`[data-pk-mgok="${vid3}"]`);
      await waitText(A, '#pkList', /Đã đóng: .*Ví sinh lời/);
      ok(/23\.700\.000/.test(await text(A, '#pkList')) && /23\.700\.000/.test(await text(A, '#fdSaveG')) && /^10\.280\.000/.test(await text(A, '#fdSpendG')) && /Gộp Ví sinh lời vào Tiết kiệm chung/.test(await text(A, '#mvList')) && (await A.locator('#mvList > div', { hasText: 'Gộp Ví sinh lời' }).count()) === 1 && await A.locator('[data-pk-merge]').count() === 0,
        'gộp xong: Ví sinh lời đóng, Tiết kiệm chung 23.700.000, tổng Tiết kiệm và Tiền chi tiêu (10.280.000) không đổi, lịch sử 1 dòng "Gộp Ví sinh lời vào Tiết kiệm chung", không tính thu/chi');
      const pm = await A.evaluate(() => { const L = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString(), now = new Date(2026, 0, 10, 12).getTime();
        const f = { since: L(2026, 1, 1), spend: 1000000, save: 2000000, pockets: [{ id: 'b', name: 'Ví', kind: 'daily', since: L(2026, 1, 1), bal: 500000, rates: [] }],
          moves: [{ id: 'm1', from: 'save', amount: 300000, note: 'Gộp Tiết kiệm chung vào Ví', at: L(2026, 1, 5, 9), mg: 'b' }, { id: 'm2', from: 'spend', pk: 'b', amount: 300000, note: 'Gộp Tiết kiệm chung vào Ví', at: L(2026, 1, 5, 9), mg: 'main' }] };
        const r = DB.fundBalances(f, [], now); return [r.spend, r.save, r.pockets[0].bal, r.pockets[1].bal]; });
      ok(JSON.stringify(pm) === '[1000000,2500000,1700000,800000]', 'gộp 300.000 từ sổ chung sang Ví: sổ chung −300.000, Ví +300.000, Tiền chi tiêu không đổi: ' + JSON.stringify(pm)); }
    // #72 Chỉnh số dư 1 sổ: Tiết kiệm chung 23.700.000 → 23.650.000 (ngân hàng trừ phí) → chỉ sổ đó đổi, Tiền chi tiêu giữ nguyên, không tính thu chi
    { await A.click('[data-pk-adj=""]');
      ok((await A.inputValue('#pkAdjV')) === '23.700.000' && /Chỉ đổi số trong sổ này/.test(await text(A, '#pkList')), '#72 bấm "Chỉnh số dư" ở Tiết kiệm chung → ô số tiền thật điền sẵn 23.700.000');
      await A.fill('#pkAdjV', '23.650.000'); await A.click('[data-pk-adjok=""]');
      await waitText(A, '#fdSaveG', /23\.650\.000/);
      ok(/23\.650\.000/.test(await text(A, '#pkList')) && /^10\.280\.000/.test(await text(A, '#fdSpendG')) && /Chỉnh số dư Tiết kiệm chung −50\.000/.test(await text(A, '#mvList')),
        '#72 chỉnh xong: Tiết kiệm chung 23.650.000, Tiền chi tiêu vẫn 10.280.000, lịch sử có "Chỉnh số dư Tiết kiệm chung −50.000"');
      const aj = await A.evaluate(() => { const L = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString(), now = new Date(2026, 0, 20, 12).getTime();
        const f = { since: L(2026, 1, 1), spend: 1000000, save: 2000000, pockets: [{ id: 'v', name: 'Ví', kind: 'daily', since: L(2026, 1, 1), bal: 500000, rates: [] }],
          moves: [{ id: 'a', adj: true, amount: -20000, pk: 'v', at: L(2026, 1, 10) }, { id: 'b', adj: true, amount: 15000, at: L(2026, 1, 11) }] };
        const r = DB.fundBalances(f, [], now), bb = DB.bankBalances([{ id: 'x', auto: 'sms', bank: 'BIDV', acct: '…8294', bankBal: 7, at: L(2026, 1, 3) }, { id: 'y', auto: 'sms', bank: 'BIDV', acct: '…8294', bankBal: 9, at: L(2026, 1, 4) }]);
        return [r.spend, r.pockets[0].bal, r.pockets[1].bal, bb.length, bb[0].bal]; });
      // #73 mỗi lần cộng lãi: ngày · số trong sổ trước + lãi = sau (tiền bỏ vào 0:19 nằm trong "trước" của lần cộng 3 giờ sáng hôm đó)
      const ie = await A.evaluate(() => { const L = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).toISOString();
        const f = { since: L(2026, 1, 1), spend: 0, save: 10000000, rates: [{ at: L(2026, 1, 1), r: 4.8 }], moves: [{ id: 'm', from: 'spend', amount: 1000000, at: L(2026, 1, 3, 0, 19) }] };
        return DB.intEvents(f, DB.fundBalances(f, [], new Date(2026, 0, 6, 12).getTime())).reverse().map(e => [e.date, e.b0, e.amount, e.b1, e.day, e.name]); });
      ok(ie.length === 5 && JSON.stringify(ie[0]) === '["2026-01-02",10000000,1316,10001316,"2026-01-01","Tiết kiệm chung"]' && ie[1][1] === 11001316 && ie.every(x => x[1] + x[2] === x[3]),
        '#73 lịch sử tiền lãi: 02/01 Tiết kiệm chung 10.000.000 + 1.316 = 10.001.316 (lãi ngày 01/01); 03/01 trước = 11.001.316 (gồm 1.000.000 bỏ vào 0:19): ' + JSON.stringify(ie.slice(0, 2)));
      // #76 chốt số dư buổi tối sau khi đã nạp 3.000.000 vào ví trong ngày: lãi ngày chốt tính trên số lúc 0 giờ (như ZaloPay), không tính trên số chốt
      const fx = await A.evaluate(() => { const L = (d, h, mi = 0) => new Date(2026, 11, d, h, mi).toISOString();
        const f = { since: L(12, 21), spend: 2931872, save: 19407712, rates: [{ at: L(11, 9), r: 4.8 }], moves: [] };
        const pre = [{ id: 'a', type: 'chi', cat: 'Tiết kiệm', amount: 2000000, date: '2026-12-12', at: L(12, 8, 31) }, { id: 'b', type: 'chi', cat: 'Tiết kiệm', amount: 1000000, date: '2026-12-12', at: L(12, 9, 5) }, { id: 'o', type: 'chi', cat: 'Tiết kiệm', amount: 500000, date: '2026-12-10', at: L(10, 22) }];
        const cur = [{ id: 'c', type: 'thu', cat: 'Kinh doanh', amount: 700000, date: '2026-12-13', at: L(13, 0, 19) }, { id: 'd', type: 'chi', cat: 'Tiết kiệm', amount: 700000, date: '2026-12-13', at: L(13, 0, 20) }];
        const now = new Date(2026, 11, 13, 14, 30).getTime(), a = DB.fundBalances(f, [...pre, ...cur], now), b = DB.fundBalances(f, [...pre, ...cur], new Date(2026, 11, 15, 4).getTime());
        return [a.save, a.spend, a.interest, b.save]; });
      ok(JSON.stringify(fx) === '[20109870,2931872,2158,20114674]', '#76 chốt tối 12/12 (19.407.712, đã nạp 3.000.000 trong ngày) + 700.000 lúc 0:19 → sáng 13/12 lãi 2.158 như ZaloPay, Tiết kiệm 20.109.870; 15/12: ' + JSON.stringify(fx));
      // #77 Thu danh mục "Tiết kiệm" → tiền vào thẳng sổ (không qua Tiền chi tiêu); số dư sau khoản (balanceAfter) khớp
      const t77 = await A.evaluate(() => { const L = (d, h, mi = 0) => new Date(2026, 11, d, h, mi).toISOString();
        const f = { since: L(12, 21), spend: 2931872, save: 19407712, rates: [{ at: L(11, 9), r: 4.8 }], moves: [], pockets: [{ id: 'v', name: 'Ví', kind: 'daily', since: L(12, 21), bal: 1000000, rates: [{ at: L(12, 21), r: 0 }], src: 'have' }] };
        const pre = [{ id: 'a', type: 'thu', cat: 'Tiết kiệm', amount: 3000000, date: '2026-12-12', at: L(12, 8, 31) }];
        const x = { id: 'x', type: 'thu', cat: 'Tiết kiệm', amount: 700000, date: '2026-12-13', at: L(13, 0, 19) }, y = { id: 'y', type: 'thu', cat: 'Tiết kiệm', pk: 'v', amount: 50000, date: '2026-12-13', at: L(13, 9) };
        const now = new Date(2026, 11, 13, 14, 30).getTime(), a = DB.fundBalances(f, [...pre, x, y], now), ba = DB.balanceAfter(f, a, [x, y], x);
        return [a.spend, a.pockets[0].bal, a.pockets[1].bal, a.interest, ba.spend, ba.save]; });
      ok(JSON.stringify(t77) === '[2931872,20109870,1050000,2158,2931872,21107712]', '#77 Thu "Tiết kiệm" 700.000 → vào thẳng sổ chung, 50.000 chọn sổ Ví → vào sổ Ví; Tiền chi tiêu giữ nguyên; nạp bằng Thu trước lúc chốt cũng chưa có lãi ngày đó; ngay sau khoản 0:19 Tiết kiệm 21.107.712 (lãi 3 giờ sáng chưa cộng): ' + JSON.stringify(t77));
      // #79 Chi danh mục "Rút tiền tiết kiệm cho mượn" (có chữ "rút") là khoản chi thường, không cộng vào Tiết kiệm; rút thật bằng Chuyển quỹ
      const t79 = await A.evaluate(() => { const L = (d, h, mi = 0) => new Date(2026, 11, d, h, mi).toISOString();
        const f = { since: L(12, 21), spend: 2931872, save: 19407712, rates: [{ at: L(11, 9), r: 4.8 }], moves: [{ id: 'm', from: 'save', amount: 4000000, at: L(14, 12, 30) }] };
        const rows = [{ id: 'p1', type: 'chi', cat: 'Tiết kiệm', amount: 2000000, date: '2026-12-12', at: L(12, 8, 31) }, { id: 'p2', type: 'chi', cat: 'Tiết kiệm', amount: 1000000, date: '2026-12-12', at: L(12, 9, 5) },
          { id: 'k', type: 'chi', cat: 'Kinh doanh', amount: 700000, date: '2026-12-13', at: L(13, 13, 40) }, { id: 't', type: 'thu', cat: 'Tiết kiệm', amount: 700000, date: '2026-12-13', at: L(13, 13, 41) },
          { id: 'q', type: 'thu', cat: 'Kinh doanh', amount: 6231000, date: '2026-12-13', at: L(13, 15) }, { id: 'h', type: 'chi', cat: 'Tiền hàng', amount: 6080000, date: '2026-12-13', at: L(13, 16) }, { id: 'c', type: 'chi', cat: 'Cho mượn', amount: 500000, date: '2026-12-13', at: L(13, 19, 44) },
          { id: 'r', type: 'chi', cat: 'Rút tiền tiết kiệm cho mượn', amount: 2000000, date: '2026-12-14', at: L(14, 0, 22) }, { id: 'c2', type: 'chi', cat: 'Cho mượn', amount: 2000000, date: '2026-12-14', at: L(14, 2, 28) }];
        const a = DB.fundBalances(f, rows, new Date(2026, 11, 14, 12, 40).getTime()), ev = DB.intEvents(f, a)[0];
        return [a.spend, a.save, ev.b0, ev.b1, DB.isSaveCat('Rút tiền tiết kiệm cho mượn'), DB.isSaveCat('Tiết kiệm'), DB.isSaveCat('Tiết kiệm trả trước')]; });
      ok(JSON.stringify(t79) === '[1882872,16112029,20109870,20112029,false,true,true]', '#79 "Rút tiền tiết kiệm cho mượn" không cộng vào Tiết kiệm: lãi 14/12 20.109.870 + 2.159 (tiền nạp T7, CN chưa có lãi, đúng như ví), rút 4.000.000 → Tiết kiệm 16.112.029, Tiền chi tiêu 1.882.872: ' + JSON.stringify(t79));
      // #83 chuyển quỹ chọn ngày giờ; chỉnh số dư 1 sổ giữ số thật khi ghi bù khoản trước đó
      const t83 = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), now = new Date(2026, 11, 24, 9).getTime();
        const f = { since: L(17, 15), spend: 1000000, save: 20119358, rates: [{ at: L(1), r: 4.8 }], moves: [] }, go = (moves, rows = []) => DB.fundBalances({ ...f, moves }, rows, now);
        const mv = at => [{ id: 'm', from: 'save', amount: 1000000, at }], aj = [{ id: 'a', adj: true, amount: 500000, real: 20627297, at: L(20, 9) }];
        const bu = { id: 't', type: 'thu', cat: 'Tiết kiệm', amount: 500000, date: '2026-12-18', at: L(18, 10), tset: true };
        const r = go(mv(L(18, 10))), o = go(mv(L(16, 10))), x = go(aj), y = go(aj, [bu]), k = go([]);
        return { rut: [r.spend, r.ev.map(e => e.amount)], cu: [o.spend === k.spend, o.save === k.save], aj: [x.adjs.a, y.adjs.a, x.save - y.save], ba: DB.balanceAfter({ ...f, moves: aj }, y, [bu], bu).save }; });
      ok(JSON.stringify(t83) === '{"rut":[2000000,[2646,2515,2516,2516,2516,2516,2517]],"cu":[true,true],"aj":[499999,-1,66],"ba":20622004}', '#83 rút tiết kiệm ghi bù đúng lúc 18/12 → lãi từ 18/12 giảm theo; chuyển trước lúc chốt không cộng trừ; chỉnh 1 sổ rồi ghi bù 500.000 không bị cộng 2 lần: ' + JSON.stringify(t83));
      // #85 sao kê Infina 01–14/12/2026 (đủ từng giao dịch): luật hiện tại khớp 11/13 ngày, 2 ngày còn lại lệch 1 ₫ và bù trừ nhau
      const t85 = await A.evaluate(() => { const L = (d, h, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), mv = [];
        const T = { 1: [[10, 26, -2e6], [11, 52, -2e6], [12, 28, -3e4], [13, 10, 55e3], [19, 13, -248709]], 2: [[11, 2, -34417], [14, 59, 4e6], [17, 1, -97391], [17, 2, 300], [18, 33, -44961], [20, 25, -49300]],
          3: [[8, 38, -1e6], [12, 31, 1e6], [12, 34, -3e4], [13, 46, -96e3], [18, 2, 12e5], [18, 42, -5e3], [22, 18, 123e4]], 4: [[11, 4, 6292e3], [18, 44, -39e3], [19, 38, -651900], [22, 39, 876e3], [23, 3, -865050]],
          5: [[12, 43, -18e4], [13, 57, -200751], [14, 0, -1e6], [19, 53, -7e4], [21, 42, 1555840]], 6: [[13, 8, 12e6], [13, 11, -1197e4], [14, 56, -15e6], [15, 1, 16e6], [15, 2, -3e6], [20, 28, -1051e4], [20, 32, 4e6], [20, 35, -1212e4]],
          8: [[9, 24, 11e6]], 9: [[0, 23, 15e5], [13, 33, 4088024], [14, 53, -4069800]], 10: [[8, 38, 44988]], 12: [[10, 40, 1e6], [18, 9, 2e6]], 13: [[12, 19, 7e5]] };
        for (const d in T) for (const [h, mi, a] of T[d]) mv.push({ id: d + '_' + h + mi, from: a > 0 ? 'spend' : 'save', amount: Math.abs(a), at: L(+d, h, mi) });
        const b = DB.fundBalances({ since: L(1, 0, 48), spend: 0, save: 16861480, rates: [{ at: L(1, 0), r: 4.8 }], moves: mv }, [], new Date(2026, 11, 14, 12).getTime());
        return { lai: b.ev.map(e => e.amount), save: b.save }; });
      const sk = [1655, 1633, 2011, 2257, 2067, 505, 505, 1417, 2151, 2158, 2158, 2159];
      ok(t85.lai.length === 12 && t85.lai.filter((x, i) => x === sk[i]).length === 10 && t85.lai.every((x, i) => Math.abs(x - sk[i]) <= 1) && t85.lai.reduce((a, x) => a + x, 0) === sk.reduce((a, x) => a + x, 0) && t85.save === 20112029,
        '#85 sao kê 01–14/12: CN 06/12 rút hết phần có lãi → 0 ₫; nạp T6 04/12 có lãi từ T2; số dư cuối 20.112.029 đúng sao kê: ' + JSON.stringify(t85));
      // #84 mốc số dư: lãi các đoạn trước được tính lại (không đóng băng), ghi bù vào đoạn cũ tự sửa lịch sử, số dư hiện tại vẫn là số thật
      const t84 = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), m = (id, from, amount, at) => ({ id, from, amount, at }), rates = [{ at: L(7), r: 4.8 }];
        const mv = [m('a', 'spend', 11e6, L(8, 9, 24)), m('b', 'spend', 15e5, L(9, 0, 23)), m('c', 'spend', 4088024, L(9, 13, 33)), m('d', 'save', 4069800, L(9, 14, 53)), m('e', 'spend', 44988, L(10, 8, 38)), m('f', 'spend', 1e6, L(12, 10)), m('g', 'spend', 2e6, L(12, 18, 9)),
          m('h', 'spend', 7e5, L(13, 12, 19)), m('i', 'save', 2e6, L(14, 12, 22)), m('j', 'spend', 15e5, L(15, 13, 24)), m('k', 'spend', 5e5, L(16, 18, 38)), m('l', 'save', 13e4, L(16, 23, 21)), m('n', 'spend', 13e4, L(16, 23, 21))];
        const now = new Date(2026, 11, 18, 11).getTime(), full = { since: L(7), spend: 0, save: 3837764, rates, moves: mv }, at = t => DB.fundBalances(full, [], Date.parse(t)).save;
        const cur = { since: L(15, 9), spend: 0, save: at(L(15, 9)), rates, anchors: [{ since: L(7), spend: 0, save: 3837764, rates }, { since: L(12, 12), spend: 0, save: at(L(12, 12)), rates }],
          hist: [...mv.filter(x => x.at <= L(15, 9)), { from: 'interest', amount: 999, at: L(14, 3), b0: 1, b1: 2 }], moves: mv.filter(x => x.at > L(15, 9)) };
        const b = DB.fundBalances(cur, [], now), c = { ...cur, hist: [...cur.hist, m('z', 'save', 1e6, L(13, 15))] }, b2 = DB.fundBalances(c, [], now);
        return { lai: DB.intEvents(cur, b).reverse().map(e => e.amount).join(), save: b.save, tong: DB.interestIn(cur, b, '', ''), bu: DB.intEvents(c, b2).reverse().map(e => e.amount).slice(6, 8).join(), save2: b2.save }; });
      ok(JSON.stringify(t84) === '{"lai":"505,505,1417,2152,2158,2158,2159,2382,2383,2563,2646","save":20122004,"tong":21028,"bu":"2027,2251","save2":20122004}', '#84 3 lần chỉnh số dư: lịch sử lãi tính lại đúng chuỗi thật (bỏ số cũ sai 999), ghi bù rút 1tr ngày 13/12 → lãi 14–15/12 tự giảm, số dư hiện tại giữ 20.122.004: ' + JSON.stringify(t84));
      // #87 ghi bù / sửa về ngày trước lần chốt mà để trống Giờ, chuyển quỹ ghi bù: lãi ngày cũ tự tính lại, số dư hiện tại giữ nguyên
      const t87 = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), rates = [{ at: L(1), r: 4.8 }], now = new Date(2026, 11, 27, 14, 55).getTime();
        const f = { since: L(26, 20, 5), spend: 72, save: 24975078, rates, moves: [], hist: [], anchors: [{ since: L(18, 11), spend: 0, save: 20122004, rates }] };
        const rut = (d, amt, at, cat = 'Rút từ tiết kiệm') => ({ id: d + at, type: 'chi', cat, amount: amt, date: '2026-12-' + d, at });
        const run = (rows, moves = []) => { const b = DB.fundBalances({ ...f, moves }, rows, now); return [b.save, b.spend, DB.intEvents({ ...f, moves }, b).reverse().filter(e => e.day >= '2026-12-22').map(e => e.amount).join()].join(' '); };
        return { goc: run([]), gio: run([rut(23, 1e6, L(23, 10))]), trong: run([rut(23, 1e6, L(27, 14, 50))]), sua: run([rut(23, 1e6, L(25, 10))]), quy: run([], [{ id: 'm', from: 'save', amount: 1e6, at: L(23, 10) }]),
          chi: run([rut(23, 5e4, L(27, 14), 'Ăn uống')]), dung: run([rut(26, 52000, L(27, 14, 50))]), toi: run([rut(27, 1e6, L(24, 10))]) }; });
      const g87 = '24978363 72 2648,2517,2517,2518,3285';
      ok(t87.goc === '24978363 72 2648,2648,2649,2649,3285' && [t87.gio, t87.trong, t87.sua, t87.quy].every(x => x === g87), '#87 ghi bù 23/12 (chọn Giờ / trống Giờ / sửa ngày / chuyển quỹ) đều ra 1 kết quả: lãi từ 23/12 giảm, số dư hiện tại giữ nguyên: ' + JSON.stringify(t87));
      ok(t87.chi === t87.goc && t87.dung === '24926356 72 2648,2648,2649,2649,3278' && t87.toi === '23978363 72 2648,2648,2649,2649,3285', '#87 khoản chi cũ không trừ lại Tiền chi tiêu; đúng ngày chốt để trống Giờ vẫn trừ + lãi 3.285 → 3.278; sửa ngày tới sau lúc chốt thì tính vào số dư');
      // #88 sửa ngày của khoản trong app hoặc trong Google Sheet → ngày mới được giữ và lãi tính theo ngày mới, 2 cách ra cùng kết quả
      const t88 = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), rates = [{ at: L(1), r: 4.8 }], now = new Date(2026, 11, 28, 9).getTime();
        const f = { since: L(26, 20, 5), spend: 72, save: 24975078, rates, moves: [], hist: [], anchors: [{ since: L(18, 11), spend: 0, save: 20122004, rates }] };
        const run = r => { const b = DB.fundBalances(f, [r], now); return b.save + ' ' + DB.intEvents(f, b).reverse().filter(e => e.day >= '2026-12-23').map(e => e.amount).join(); };
        const e = { id: 'x', type: 'chi', cat: 'Rút từ tiết kiệm', amount: 1e6, note: '', method: '', who: '', date: '2026-12-27', at: L(27, 14, 50) }, g = { ...e, at: L(27, 8, 15), tset: true };
        const sheet = (r, d) => EXP.mergeSheet([r], [{ ...r, date: d, line: 2 }], { x: EXP.sheetSig(r) }, { now }).upd[0];
        const keep = EXP.mergeSheet([{ ...e, date: '2026-12-23' }], [{ ...e, line: 2 }], { x: EXP.sheetSig(e) }, { now }).upd.length;
        return { goc: run(e), app: run({ ...e, date: '2026-12-23' }), sheet: run(sheet(e, '2026-12-23')), chot: run(sheet(e, '2026-12-26')) === run({ ...e, date: '2026-12-26' }), gio: sheet(g, '2026-12-26').at === L(26, 8, 15), gioLai: run(sheet(g, '2026-12-26')) === run({ ...g, date: '2026-12-26', at: L(26, 8, 15) }), keep }; });
      ok(JSON.stringify(t88) === '{"goc":"23981517 2648,2649,2649,3285,3154","app":"24981648 2517,2517,2518,3285,3285","sheet":"24981648 2517,2517,2518,3285,3285","chot":true,"gio":true,"gioLai":true,"keep":0}', '#88 sửa ngày trong app / trong Google Sheet → lãi theo ngày mới, khoản có Giờ giữ giờ ở ngày mới, app không bị file ghi lại ngày cũ: ' + JSON.stringify(t88));
      await A.showFor('#date'); await A.evaluate(() => { const d = new Date(Date.now() - 5 * 864e5), e = document.getElementById('date'); e.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); e.dispatchEvent(new Event('change')); });
      ok(/Số dư giữ nguyên, tiền lãi các ngày cũ tự tính lại/.test(await text(A, '#timeN')), '#87 chọn ngày trước lần chốt → nhắc số dư giữ nguyên, lãi tự tính lại');
      const n87 = await A.evaluate(() => { const d = new Date(Date.now() - 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }), sp87 = await text(A, '#fdSpendG'), sv87 = await text(A, '#fdSaveG');
      await A.click('#tOut'); await A.fill('#amt', '1234'); await A.click('#cats [data-c="Ăn uống"]'); await A.fill('#note', 'bu tam bay'); await A.fill('#date', n87); await A.click('#save');
      const r87 = () => A.locator('#list .tx', { hasText: 'bu tam bay' }); await A.showFor('#list'); await A.selectOption('#hRng select', 'all'); await r87().waitFor({ timeout: 8000 }); await A.waitForTimeout(600);
      ok((await text(A, '#fdSpendG')) === sp87 && (await text(A, '#fdSaveG')) === sv87, '#87 ghi bù khoản hôm qua (trước ngày chốt), trống Giờ → Số dư giữ nguyên ' + sp87);
      await holdRow(r87); await r87().locator('[data-del]').click(); await A.waitForTimeout(500); await A.selectOption('#hRng select', 'month');
      await A.showFor('#mvBox'); ok(/lúc bấm Chuyển/.test(await text(A, '#mvTH')) && await A.isHidden('#mvTN') && await A.isHidden('#mvTX'), '#83 Chuyển quỹ có ô Ngày + Giờ, bỏ trống = lúc bấm Chuyển');
      const hq = await A.evaluate(() => { const d = new Date(Date.now() - 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }), f0 = await text(A, '#fdSpendG');
      await A.fill('#mvDate', hq); await A.fill('#mvTime', '08:15');
      ok(/Tính từ 08:15 ngày/.test(await text(A, '#mvTH')) && /trước lúc chốt Số dư/.test(await text(A, '#mvTN')), '#83 chọn hôm qua 08:15 → báo tính từ lúc đó, nhắc trước lúc chốt');
      await A.selectOption('#mvDir', 'save'); await A.fill('#mvAmt', '1000'); await A.click('#mvBtn'); await waitText(A, '#mvList', /lúc 08:15/);
      ok((await text(A, '#fdSpendG')) === f0 && /trước lúc chốt/.test(await text(A, '#mvList')) && (await A.inputValue('#mvDate')) === '' && (await A.inputValue('#mvTime')) === '', '#83 chuyển quỹ trước lúc chốt: có trong lịch sử, số dư giữ nguyên, 2 ô trống lại');
      const tm2 = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
      await A.fill('#mvDate', tm2); await A.fill('#mvAmt', '1000'); await A.click('#mvBtn');
      ok(/chưa tới/.test(await text(A, '#mvTN')) && (await A.inputValue('#mvAmt')) === '1.000', '#83 ngày chưa tới → nhắc, không chuyển'); await A.click('#mvTX'); await A.fill('#mvAmt', '');
      await A.showFor('#liSvg'); await A.waitForTimeout(300);
      ok(await A.isVisible('#liSvg') && /Chưa có tiền lãi nào|Trung bình \+/.test(await text(A, '#liSum')) && /gần nhất/.test(await text(A, '#liLbl')), '#73 Thống kê › Tiền lãi mở được: ' + (await text(A, '#liLbl')) + ' | ' + (await text(A, '#liSum')).slice(0, 60));
      // #72 Excel có sheet "Số dư" (Tiền chi tiêu, từng sổ, tổng); Google Sheet thêm tab SO_DU
      const xb = await A.evaluate(() => { const b = DB.fundBalances({ since: '2026-01-01T00:00:00.000Z', spend: 1000000, save: 2000000, pockets: [{ id: 'v', name: 'Ví', kind: 'daily', since: '2026-01-01T00:00:00.000Z', bal: 500000, rates: [] }] }, [], Date.parse('2026-01-05T00:00:00Z'));
        return EXP.buildXlsx([{ id: 'a', type: 'chi', amount: 1000, cat: 'Ăn uống', date: '2026-01-02' }], { bookName: 'Sổ', funds: EXP.fundSheet(b, { banks: [{ bank: 'BIDV', acct: '…8294', bal: 777, at: '2026-01-04T03:00:00.000Z' }] }) }); });
      const xw = XLSX.read(xb, { type: 'base64' }), xs = xw.Sheets['Số dư'] ? XLSX.utils.sheet_to_json(xw.Sheets['Số dư'], { header: 1 }) : [];
      ok(xw.SheetNames.join('|') === 'Chi tiết|Tổng hợp|Số dư' && JSON.stringify(xs[3]).includes('Tiền chi tiêu') && xs.some(r => r[0] === 'Ví' && r[3] === 500000) && xs.some(r => r[0] === 'Tổng cộng' && r[3] === 3500000) && xs.some(r => r[0] === 'BIDV' && r[1] === '…8294' && r[3] === 777),
        '#72 Excel có sheet "Số dư": Tiền chi tiêu, từng sổ (Ví 500.000), Tổng cộng 3.500.000, tài khoản BIDV …8294 theo tin nhắn: ' + JSON.stringify(xs.slice(2, 9)));
      ok(JSON.stringify(aj) === '[1000000,2015000,480000,1,9]', '#72 tính: chỉnh sổ Ví −20.000, sổ chung +15.000, Tiền chi tiêu không đổi; số dư ngân hàng lấy tin mới nhất mỗi tài khoản: ' + JSON.stringify(aj)); }
    const tm = await A.evaluate(() => { const L = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString();
      const f = { since: L(2026, 1, 1), spend: 0, save: 0, pockets: [{ id: 'v', name: 'VCB', kind: 'term', since: L(2026, 1, 1), bal: 10000000, start: '2026-01-15', termM: 3, rates: [{ at: L(2026, 1, 1), r: 6 }] }] };
      const b = DB.fundBalances(f, [], new Date(2026, 6, 20, 12).getTime()), p = b.pockets[1];
      return { ev: b.ev.map(e => e.amount), save: b.save, start: p.start, mat: p.maturity, renewed: p.renewed }; });
    ok(JSON.stringify(tm.ev) === '[147945,151802]' && tm.save === 10299747 && tm.start === '2026-07-15' && tm.mat === '2026-10-15' && tm.renewed === 2,
      'sổ kỳ hạn 3 tháng 6%/năm 10.000.000 gửi 15/01: đến hạn 15/04 lãi 147.945 (90 ngày) tự gửi tiếp cả gốc lẫn lãi → 15/07 lãi 151.802 (91 ngày) → đang gửi kỳ 15/07–15/10: ' + JSON.stringify(tm));
    const tw = await A.evaluate(() => { const L = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString(), now = new Date(2026, 6, 20, 12).getTime();
      const f = { since: L(2026, 1, 1), spend: 0, save: 0, pockets: [{ id: 'v', name: 'VCB', kind: 'term', since: L(2026, 1, 1), bal: 10000000, start: '2026-01-15', termM: 3, rates: [{ at: L(2026, 1, 1), r: 6 }] }] };
      const a = DB.fundBalances({ ...f, moves: [{ id: 'm', from: 'save', pk: 'v', amount: 2000000, at: L(2026, 2, 10, 9) }] }, [], now);
      const c = DB.fundBalances({ ...f, moves: [{ id: 'm', from: 'save', pk: 'v', amount: 1000000, at: L(2026, 7, 18, 9) }] }, [], now);
      return { a: [a.ev.map(e => e.amount), a.save, a.spend, a.pockets[0].bal], c: [c.ev.map(e => e.amount), c.pockets[1].cur, c.pockets[1].atMaturity] }; });
    ok(JSON.stringify(tw.a) === '[[118356,121442],8239798,2000000,0]' && JSON.stringify(tw.c) === '[[147945,151802],9299747,140643]',
      'rút bớt sổ kỳ hạn: rút 2.000.000 ngày 10/02 → kỳ đó lãi trên 8.000.000 (118.356), kỳ sau 121.442, sổ chung không bị trừ; rút 1.000.000 trong kỳ đang gửi → gốc còn 9.299.747, lãi đến hạn 140.643: ' + JSON.stringify(tw));
    // #86 Chi "Rút từ tiết kiệm" = tiêu thẳng từ tiết kiệm: trừ sổ tiết kiệm, Tiền chi tiêu giữ nguyên
    const t86 = await A.evaluate(() => { const L = (d, h = 0, mi = 0) => new Date(2026, 11, d, h, mi).toISOString(), now = new Date(2026, 11, 24, 13).getTime();
      const f = { since: L(18, 12), spend: 1000000, save: 20000000, rates: [], moves: [], pockets: [{ id: 'v', name: 'Ví', kind: 'daily', since: L(18, 12), bal: 1000000, rates: [], src: 'have' }, { id: 'k', name: 'KH', kind: 'term', since: L(18, 12), bal: 5000000, rates: [], start: '2026-12-01', termM: 3, src: 'have' }] };
      const R = o => ({ id: 'x', type: 'chi', cat: 'Rút từ tiết kiệm', amount: 467137, date: '2026-12-24', at: L(24, 12, 50), ...o }), go = rows => DB.fundBalances(f, rows, now), p = b => [b.spend, ...b.pockets.map(x => x.bal)];
      const x = R(), y = R({ id: 'y', cat: 'Ăn uống', amount: 20000, at: L(24, 11) }), b = go([y, x]), rb = DB.runningBalances(f, b, [y, x]);
      return { chung: p(go([x])), vi: p(go([R({ pk: 'v' })])), kh: p(go([R({ pk: 'k' })])), lui: [DB.balanceAfter(f, b, [y, x], y).save, rb.y.save, rb.y.spend, rb.x.save],
        la: [DB.isDraw(R({ cat: 'Rút tiền tiết kiệm cho mượn', at: L(14, 0, 22) })), DB.isDraw(R({ cat: 'Tiết kiệm' })), DB.isDraw(R({ cat: 'Rút tiền mặt' })), DB.isDraw(R({ type: 'thu' }))] }; });
    ok(JSON.stringify(t86) === '{"chung":[1000000,19532863,1000000,5000000],"vi":[1000000,20000000,532863,5000000],"kh":[1000000,20000000,1000000,4532863],"lui":[26000000,26000000,980000,25532863],"la":[false,false,false,false]}',
      '#86 Chi "Rút từ tiết kiệm" 467.137 → trừ đúng sổ (chung / Ví / kỳ hạn), Tiền chi tiêu 1.000.000 giữ nguyên, tính lùi đúng; khoản cũ 14/12 giữ cách cũ: ' + JSON.stringify(t86));
    { const sp0 = await text(A, '#fdSpendG'), sv0 = num(await text(A, '#fdSaveG'));
      await A.showFor('#amt'); await A.click('#tOut'); await A.fill('#amt', '12345'); await A.click('#cats [data-c="Khác"]'); await A.fill('#newCat', 'Rút từ tiết kiệm'); await A.fill('#note', 'chi tu tk 86');
      ok(await A.isVisible('#pkRow') && (await text(A, '#pkLbl')) === 'Trừ từ sổ tiết kiệm' && await A.isHidden('#pkGo') && /trừ thẳng vào sổ tiết kiệm, Tiền chi tiêu giữ nguyên/.test(await text(A, '#pkNote')), '#86 chọn danh mục "Rút từ tiết kiệm" → ô "Trừ từ sổ tiết kiệm" + ghi rõ Tiền chi tiêu giữ nguyên');
      await A.selectOption('#pkSel', ''); await A.click('#save');
      await A.waitForFunction(v => Math.abs(Number(document.querySelector('#fdSaveG').textContent.replace(/[^\d,]/g, '').replace(',', '.')) - v) < 1, sv0 - 12345, { timeout: 10000 }).catch(() => {});
      ok(Math.abs(num(await text(A, '#fdSaveG')) - (sv0 - 12345)) < 1 && (await text(A, '#fdSpendG')) === sp0, '#86 lưu Chi "Rút từ tiết kiệm" 12.345 → Tiết kiệm giảm 12.345, Tiền chi tiêu không đổi: ' + (await text(A, '#fdSaveG')) + ' / ' + (await text(A, '#fdSpendG')));
      await A.showFor('#list'); const r86 = A.locator('#list .tx', { hasText: 'chi tu tk 86' }).first(); await r86.locator('.rb.sv').waitFor({ timeout: 10000 }).catch(() => {});
      ok(/trừ sổ Tiết kiệm chung/.test(await r86.textContent()) && /TK /.test(await r86.textContent()) && await r86.locator('.a.sv').count() === 0, '#86 Sổ ghi: "trừ sổ Tiết kiệm chung", có "TK …", số tiền vẫn màu đỏ như khoản chi: ' + (await r86.textContent()).slice(0, 120));
      { // số nhỏ "TK …" của khoản vừa ghi phải bằng Tiết kiệm mới (không giữ số cũ trước khi trừ)
        await A.waitForFunction(v => { const e = [...document.querySelectorAll('#list .tx')].find(x => /chi tu tk 86/.test(x.textContent)), t = e && e.querySelector('.rb.sv'); return t && Math.abs(Number(t.dataset.amt) - v) < 1; }, sv0 - 12345, { timeout: 6000 }).catch(() => {});
        const tk = await r86.locator('.rb.sv').textContent(); ok(Math.abs(num(tk) - (sv0 - 12345)) < 1, '#86 số nhỏ dưới khoản = Tiết kiệm sau khi trừ: ' + tk); }
      const fsv = p => `http://${EMU.firestore}/v1/projects/so-chi-tieu-eb0c0/databases/(default)/documents/${p}`, own = { headers: { Authorization: 'Bearer owner' } };
      const id = await r86.getAttribute('data-id'), b86 = (await (await fetch(fsv('users/' + await A.evaluate(() => window.DB.authUid())), own)).json()).fields.activeBookId.stringValue;
      await fetch(fsv(`books/${b86}/tx/${id}`), { method: 'DELETE', ...own });
      await A.waitForFunction(i => !document.querySelector('#list .tx[data-id="' + i + '"]'), id, { timeout: 10000 }).catch(() => {});
      await A.waitForTimeout(500); ok(Math.abs(num(await text(A, '#fdSaveG')) - sv0) < 1, '#86 xoá khoản đó → Tiết kiệm trở lại như cũ'); }
    await A.showFor('#fundG'); await A.screenshot({ path: SHOTS + '/14-so-du.png' });
  }

  console.log('G10. Chia 1 khoản cho nhiều danh mục');
  {
    const m2 = t => Number(String(t || '').replace(/[^\d,]/g, '').replace(',', '.')) || 0;
    const row = i => '#spRows .sprow:nth-child(' + i + ')';
    await A.showFor('#amt'); await A.click('#tOut'); await A.fill('#amt', '1000000'); await A.click('#cats [data-c="Ăn uống"]');
    const chi0 = m2(await text(A, '#sOut'));
    await A.click('#spOn');
    ok(await A.isVisible('#spBox') && await A.isVisible('#cats') && (await A.getAttribute('#cats [data-c="Ăn uống"]', 'aria-pressed')) === 'true' && await A.isHidden('#spOn') && (await A.inputValue(row(1) + ' .spCat')) === 'Ăn uống' && (await A.inputValue(row(1) + ' .spAmt')) === '1.000.000' && await A.locator('#spRows .sprow').count() === 2,
      'bấm "☑ Chọn nhiều danh mục" → chip vẫn hiện, Ăn uống sáng; phần 1 = Ăn uống 1.000.000 (lấy từ số tiền), thêm phần 2 trống');
    await A.selectOption(row(2) + ' .spCat', '__new'); await A.fill(row(2) + ' .spNew', 'quà tặng');
    await A.locator(row(2) + ' .spAmt').pressSequentially('400000');
    ok((await A.inputValue(row(1) + ' .spAmt')) === '600.000' && /Đã chia đủ 1\.000\.000/.test(await text(A, '#spLeft')), 'phần 2 "Quà tặng" 400.000 → phần 1 tự còn 600.000, báo "Đã chia đủ"');
    await A.fill('#note', 'mua vang chia');
    await A.click('#save'); await A.waitForTimeout(600);
    ok(/chia 2 danh mục: Ăn uống 600\.000 ₫ · Quà tặng 400\.000 ₫/.test(await text(A, '#tMsg')) && await A.isHidden('#spBox') && await A.isVisible('#cats'), 'lưu → báo đã chia 2 danh mục, ô nhập trở lại 1 danh mục');
    const g = () => A.locator('#list .tx', { hasText: 'mua vang chia' });
    await A.showFor('#list'); await g().nth(1).waitFor({ timeout: 8000 });
    const all = (await g().allTextContents()).join(' | ');
    ok(await g().count() === 2 && /Ăn uống.*Chia \d\/2 của 1\.000\.000 ₫.*600\.000/.test(all) && /Quà tặng.*Chia \d\/2 của 1\.000\.000 ₫.*400\.000/.test(all), 'Sổ ghi có 2 khoản riêng: Ăn uống 600.000 và Quà tặng 400.000, ghi "Chia …/2 của 1.000.000 ₫": ' + all.slice(0, 140));
    ok(await A.locator('#cats [data-c="Quà tặng"]').count() === 1 && Math.abs(m2(await text(A, '#sOut')) - chi0 - 1000000) < 1, 'danh mục mới "Quà tặng" thêm vào sổ; Tổng chi tăng đúng 1.000.000');
    // #53 chia chưa đủ → vẫn lưu: phần thiếu thành khoản "Chưa chia" cùng nhóm; lọc "Chưa chia đủ" để chia tiếp
    await A.showFor('#amt'); await A.fill('#amt', '500000'); await A.click('#spOn');
    // #54 chọn nhiều bằng chạm chip: chạm "Đi lại" → thêm phần; chạm lại → bỏ; chạm "Quà tặng" → phần 2 = Quà tặng
    await A.click('#cats [data-c="Đi lại"]');
    ok((await A.inputValue(row(2) + ' .spCat')) === 'Đi lại' && (await A.getAttribute('#cats [data-c="Đi lại"]', 'aria-pressed')) === 'true' && (await A.getAttribute('#cats [data-c="Ăn uống"]', 'aria-pressed')) === 'true', 'đang chọn nhiều: chạm chip "Đi lại" → thêm phần Đi lại, cả Ăn uống và Đi lại cùng sáng');
    await A.click('#cats [data-c="Đi lại"]');
    ok(await A.locator('#spRows .sprow').count() === 1 && (await A.getAttribute('#cats [data-c="Đi lại"]', 'aria-pressed')) === 'false', 'chạm lại chip "Đi lại" → bỏ phần đó');
    await A.click('#cats [data-c="Quà tặng"]'); await A.locator(row(2) + ' .spAmt').pressSequentially('100000');
    ok((await A.inputValue(row(2) + ' .spCat')) === 'Quà tặng', 'chạm chip "Quà tặng" → phần 2 = Quà tặng, gõ ngay số tiền');
    await A.fill(row(1) + ' .spAmt', ''); await A.locator(row(1) + ' .spAmt').pressSequentially('300000');
    ok(/Còn 100\.000 ₫ chưa chia · vẫn lưu được/.test(await text(A, '#spLeft')), 'tự sửa phần 1 = 300.000 → báo "Còn 100.000 ₫ chưa chia · vẫn lưu được"');
    const chi1 = m2(await text(A, '#sOut'));
    await A.fill('#note', 'chia thieu'); await A.click('#save'); await A.waitForTimeout(600);
    ok(/Đã lưu 500\.000 ₫ · còn 100\.000 ₫ chưa chia đủ/.test(await text(A, '#tMsg')) && await A.isHidden('#spBox'), 'chia chưa đủ mà bấm Lưu → vẫn lưu, báo "còn 100.000 ₫ chưa chia đủ"');
    const t = () => A.locator('#list .tx', { hasText: 'chia thieu' });
    await A.showFor('#list'); await t().nth(2).waitFor({ timeout: 8000 });
    const all2 = (await t().allTextContents()).join(' | ');
    ok(await t().count() === 3 && /Chưa chia\s*Chia 3\/3 của 500\.000 ₫ · chưa chọn danh mục/.test(all2) && /Ăn uống\s*Chia 1\/3/.test(all2) && /Quà tặng\s*Chia 2\/3/.test(all2) && Math.abs(m2(await text(A, '#sOut')) - chi1 - 500000) < 1,
      'lưu 3 khoản: Ăn uống 300.000, Quà tặng 100.000, "⚠ Chưa chia" 100.000 (3/3); Tổng chi tăng đủ 500.000: ' + all2.slice(0, 160));
    ok(await A.isVisible('#hLeft') && /1 khoản chưa chia đủ/.test(await text(A, '#hLeft')), 'Sổ ghi hiện nút "⚠ 1 khoản chưa chia đủ · Xem"');
    await A.click('#hLeft'); await A.waitForTimeout(300);
    ok((await A.inputValue('#fType')) === '__left' && await A.locator('#list .tx').count() === 3 && await t().count() === 3 && await A.isHidden('#hLeft'), 'bấm nút → bộ lọc "Chưa chia đủ": chỉ hiện 3 phần của khoản đó');
    const lr = () => A.locator('#list .tx', { hasText: 'chưa chọn danh mục' });
    await lr().evaluate(e => e.scrollIntoView({ block: 'center' })); await A.waitForTimeout(300);
    const lb = await lr().boundingBox();
    await A.mouse.move(lb.x + 40, lb.y + lb.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up(); await A.waitForTimeout(300);
    await lr().locator('[data-edit]').click(); await A.waitForTimeout(300);
    ok((await A.locator('#save').textContent()) === 'Cập nhật' && await A.isVisible('#spOn') && (await A.inputValue('#amt')) === '100.000', 'sửa phần "Chưa chia" → mở 100.000, có nút "☑ Chọn nhiều danh mục"');
    await A.click('#spOn');
    await A.selectOption(row(1) + ' .spCat', 'Ăn uống'); await A.selectOption(row(2) + ' .spCat', 'Quà tặng'); await A.locator(row(2) + ' .spAmt').pressSequentially('40000');
    ok((await A.inputValue(row(1) + ' .spAmt')) === '60.000' && /Đã chia đủ 100\.000/.test(await text(A, '#spLeft')), 'chia tiếp 100.000: Quà tặng 40.000 → Ăn uống tự còn 60.000');
    await A.click('#save'); await A.waitForTimeout(600);
    ok(/Đã chia xong: Ăn uống 60\.000 ₫ · Quà tặng 40\.000 ₫/.test(await text(A, '#tMsg')), 'lưu → báo "Đã chia xong"');
    await A.showFor('#list'); await waitText(A, '#list', /Không còn khoản nào chưa chia đủ/, 8000);
    ok(await A.isHidden('#hLeft'), 'lọc "Chưa chia đủ" giờ trống, nút ⚠ biến mất');
    await A.selectOption('#fType', ''); await t().nth(3).waitFor({ timeout: 8000 });
    const all3 = (await t().allTextContents()).join(' | ');
    ok(await t().count() === 4 && (all3.match(/Chia \d\/4 của 500\.000 ₫/g) || []).length === 4 && !/chưa chọn danh mục/.test(all3) && Math.abs(m2(await text(A, '#sOut')) - chi1 - 500000) < 1,
      'nhóm thành 4 phần "Chia …/4 của 500.000 ₫", không còn "Chưa chia"; Tổng chi vẫn đúng 500.000: ' + all3.slice(0, 160));
    // #54 sửa 1 khoản thường (đã lưu 1 danh mục) rồi chia ra nhiều danh mục
    await A.showFor('#amt'); await A.fill('#amt', '200000'); await A.click('#cats [data-c="Ăn uống"]'); await A.fill('#note', 'vang thu'); await A.click('#save'); await A.waitForTimeout(600);
    const chi2 = m2(await text(A, '#sOut'));
    const v = () => A.locator('#list .tx', { hasText: 'vang thu' });
    await A.showFor('#list'); await v().first().waitFor({ timeout: 8000 });
    await v().first().evaluate(e => e.scrollIntoView({ block: 'center' })); await A.waitForTimeout(300);
    const vb = await v().first().boundingBox();
    await A.mouse.move(vb.x + 40, vb.y + vb.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up(); await A.waitForTimeout(300);
    await v().first().locator('[data-edit]').click(); await A.waitForTimeout(300);
    ok((await A.locator('#save').textContent()) === 'Cập nhật' && await A.isVisible('#spOn'), 'sửa khoản thường (Ăn uống 200.000) → có "☑ Chọn nhiều danh mục"');
    await A.click('#spOn'); await A.click('#cats [data-c="Quà tặng"]'); await A.locator(row(2) + ' .spAmt').pressSequentially('50000');
    ok((await A.inputValue(row(1) + ' .spAmt')) === '150.000' && /Đã chia đủ 200\.000/.test(await text(A, '#spLeft')), 'chạm chip Quà tặng, gõ 50.000 → Ăn uống tự còn 150.000');
    await A.click('#save'); await A.waitForTimeout(600);
    await A.showFor('#list'); await v().nth(1).waitFor({ timeout: 8000 });
    const all4 = (await v().allTextContents()).join(' | ');
    ok(await v().count() === 2 && /Ăn uống\s*Chia 1\/2 của 200\.000 ₫.*150\.000/.test(all4) && /Quà tặng\s*Chia 2\/2 của 200\.000 ₫.*50\.000/.test(all4) && Math.abs(m2(await text(A, '#sOut')) - chi2) < 1,
      'khoản cũ thành 2 khoản "Chia 1/2, 2/2 của 200.000 ₫" (Ăn uống 150.000 + Quà tặng 50.000); Tổng chi không đổi: ' + all4.slice(0, 160));
    // #55 mua chung, không nhớ số tiền từng phần → ghi chung 1 khoản cho nhiều danh mục; nhớ ra thì sửa → chia cụ thể
    await A.showFor('#amt'); await A.fill('#amt', '300000'); await A.click('#cats [data-c="Ăn uống"]'); await A.click('#spOn'); await A.click('#cats [data-c="Mua sắm"]');
    await A.click('#save'); await A.waitForTimeout(400);
    ok(/không nhớ thì tích "Không nhớ số tiền từng phần"/.test(await text(A, '#tMsg')) && await A.isVisible('#spBox'), 'chọn 2 danh mục mà phần 2 chưa có số tiền → nhắc tích "Không nhớ số tiền từng phần", chưa lưu');
    await A.check('#spMix');
    ok(await A.isHidden(row(1) + ' .spAmt') && /Ghi chung 300\.000 ₫ cho 2 danh mục/.test(await text(A, '#spLeft')), 'tích "Không nhớ số tiền từng phần" → ẩn ô số tiền từng phần, ghi "Ghi chung 300.000 ₫ cho 2 danh mục"');
    const chi3 = m2(await text(A, '#sOut'));
    await A.fill('#note', 'qua chung'); await A.click('#save'); await A.waitForTimeout(600);
    ok(/Đã lưu 300\.000 ₫ · ghi chung: Ăn uống \+ Mua sắm/.test(await text(A, '#tMsg')), 'lưu → "Đã lưu 300.000 ₫ · ghi chung: Ăn uống + Mua sắm"');
    const q = () => A.locator('#list .tx', { hasText: 'qua chung' });
    await A.showFor('#list'); await q().first().waitFor({ timeout: 8000 });
    const all5 = (await q().allTextContents()).join(' | ');
    ok(await q().count() === 1 && /Ăn uống \+ Mua sắm\s*ghi chung/.test(all5) && /300\.000/.test(all5) && Math.abs(m2(await text(A, '#sOut')) - chi3 - 300000) < 1, 'Sổ ghi có 1 khoản "Ăn uống + Mua sắm" · ghi chung 300.000; Tổng chi tăng 300.000: ' + all5.slice(0, 120));
    await A.selectOption('#fType', '__mix'); await A.waitForTimeout(300);
    ok(await A.locator('#list .tx').count() === 1 && await q().count() === 1, 'lọc "Ghi chung nhiều danh mục" → chỉ hiện khoản ghi chung');
    await A.selectOption('#fType', ''); await A.waitForTimeout(300);
    await q().first().evaluate(e => e.scrollIntoView({ block: 'center' })); await A.waitForTimeout(300);
    const qb = await q().first().boundingBox();
    await A.mouse.move(qb.x + 40, qb.y + qb.height / 2); await A.mouse.down(); await A.waitForTimeout(1500); await A.mouse.up(); await A.waitForTimeout(300);
    await q().first().locator('[data-edit]').click(); await A.waitForTimeout(300);
    ok(await A.isChecked('#spMix') && await A.locator('#spRows .sprow').count() === 2 && (await A.inputValue(row(2) + ' .spCat')) === 'Mua sắm', 'sửa khoản ghi chung → mở sẵn 2 danh mục, đang tích "ghi chung"');
    await A.uncheck('#spMix'); await A.locator(row(2) + ' .spAmt').pressSequentially('100000');
    ok((await A.inputValue(row(1) + ' .spAmt')) === '200.000', 'nhớ ra: bỏ tích, Mua sắm 100.000 → Ăn uống tự còn 200.000');
    await A.click('#save'); await A.waitForTimeout(600);
    await A.showFor('#list'); await q().nth(1).waitFor({ timeout: 8000 });
    const all6 = (await q().allTextContents()).join(' | ');
    ok(await q().count() === 2 && /Ăn uống\s*Chia 1\/2 của 300\.000 ₫.*200\.000/.test(all6) && /Mua sắm\s*Chia 2\/2 của 300\.000 ₫.*100\.000/.test(all6) && !/ghi chung/.test(all6) && Math.abs(m2(await text(A, '#sOut')) - chi3 - 300000) < 1,
      'khoản ghi chung thành 2 khoản chia cụ thể; Tổng chi không đổi: ' + all6.slice(0, 160));
    const fb = await A.evaluate(() => DB.fundBalances({ since: '2000-01-01T00:00:00.000Z', spend: 1000, save: 0 }, [{ type: 'chi', amount: 100, cat: 'Tiết kiệm + Quà tặng', mix: ['Tiết kiệm', 'Quà tặng'], at: '2026-01-01T00:00:00.000Z' }, { type: 'chi', amount: 50, cat: 'Tiết kiệm', at: '2026-01-01T00:00:00.000Z' }]));
    ok(fb.spend === 850 && fb.save === 50, 'Số dư: khoản ghi chung có Tiết kiệm chỉ trừ Tiền chi tiêu (không biết phần tiết kiệm) — spend 850, save 50: ' + JSON.stringify(fb));
    await A.showFor('#amt'); await A.fill('#amt', '200000'); await A.click('#spOn');
    await A.click('#spOff');
    ok(await A.isHidden('#spBox') && await A.isVisible('#cats'), '"Bỏ chia, về 1 danh mục" → trở lại chọn 1 danh mục như cũ');
    await A.fill('#amt', ''); await A.fill('#note', '');
  }

  console.log('G11. Sửa trong file Google Sheet → "Đồng bộ ngay" lấy về app (không cần dán link)');
  {
    const ssid = Object.keys(GS)[0], CT = () => tab(GS[ssid], 'CHI_TIEU!A2'), CZ = () => tab(GS[ssid], 'CHI_TIEU!Z2');
    await A.showFor('#amt'); await addTx(A, '31000', 'Ăn uống', 'gs sua', 'Mẹ Na'); await A.waitForTimeout(300); await addTx(A, '32000', 'Ăn uống', 'gs xoa', 'Mẹ Na');
    let up = false; for (let i = 0; i < 40 && !up; i++) { await A.waitForTimeout(500); up = CT().some(r => r[4] === 31000) && CT().some(r => r[4] === 32000); }
    await A.waitForTimeout(4000);   // để lượt tự cập nhật xong
    ok(up && (GS[ssid].reads || 0) > 0, 'app tự cập nhật file như cũ (mỗi lần đều đọc file trước để không ghi đè chỗ đã sửa)');
    ok((await text(A, '#gsActions')).includes('Đồng bộ ngay') && /Sửa \/ thêm dòng \/ xoá dòng ngay trong file/.test(await text(A, '#gsInfo')), 'nút "Đồng bộ ngay" + hướng dẫn sửa thẳng trong file, không cần link hay mã');
    // người dùng sửa trong file: đổi số tiền + ghi chú (cột G), xoá 1 dòng, thêm 1 dòng mới (trống cột Z)
    const va = GS[ssid].vals['CHI_TIEU!A2'], vz = GS[ssid].vals['CHI_TIEU!Z2'];
    const iS = va.findIndex(r => r[4] === 31000), iX = va.findIndex(r => r[4] === 32000);
    va[iS][4] = 33000; va[iS][6] = 'sua tren sheet';
    va.splice(iX, 1); vz.splice(iX, 1);
    const td = new Date(), dmy = String(td.getDate()).padStart(2, '0') + '/' + String(td.getMonth() + 1).padStart(2, '0') + '/' + td.getFullYear();
    va.push([dmy, 'Chi', 'Đi lại', 'gs moi', '34.000', 'Tiền mặt', '', 'Mẹ Na']);
    va.push([dmy, 'Chi', 'Đi lại', 'gs hong', '', '', '', '']);
    await A.showFor('#gsNow'); await A.click('#gsNow');
    await waitText(A, '#gsStatus', /Đã lấy từ Google Sheet về sổ: 1 sửa · 1 thêm · 1 xoá\..*Bỏ qua dòng \d+ \(thiếu ngày hoặc số tiền.*Đã cập nhật \d+ khoản lên Google Sheet/, 20000);
    ok(true, 'bấm "Đồng bộ ngay" → "Đã lấy từ Google Sheet về sổ: 1 sửa · 1 thêm · 1 xoá", báo bỏ qua dòng thiếu số tiền, rồi cập nhật lại file');
    await A.showFor('#list'); await waitText(A, '#list', /gs moi/, 10000);
    const L = await text(A, '#list');
    ok(/gs sua · sua tren sheet/.test(L) && /33\.000/.test(L) && /gs moi/.test(L) && /34\.000/.test(L) && !/gs xoa/.test(L) && !/gs hong/.test(L), 'Sổ ghi đổi theo file: 31.000 → 33.000 kèm ghi chú, có khoản mới 34.000 "gs moi" (Đi lại), khoản "gs xoa" đã xoá');
    let fileOk = false; for (let i = 0; i < 30 && !fileOk; i++) { fileOk = CT().some(r => r[4] === 33000 && r[3] === 'gs sua · sua tren sheet' && r[6] === '') && CT().some(r => r[4] === 34000) && !CT().some(r => r[4] === 32000 || r[3] === 'gs hong') && CZ().length === CT().length && CZ().every(z => z[0]); if (!fileOk) await A.waitForTimeout(500); }
    ok(fileOk, 'file Google Sheet được ghi lại khớp sổ: dòng mới có mã app ở cột Z, dòng hỏng bị bỏ, ghi chú gộp vào cột Nội dung');
    // sửa trong app sau đó: lượt tự cập nhật không lấy bản cũ trong file đè lên
    await A.showFor('#amt'); await addTx(A, '35000', 'Ăn uống', 'gs app', 'Mẹ Na');
    let app2 = false; for (let i = 0; i < 40 && !app2; i++) { await A.waitForTimeout(500); app2 = CT().some(r => r[4] === 35000) && CT().some(r => r[4] === 33000); }
    ok(app2 && /33\.000/.test(await text(A, '#list')), 'ghi thêm trong app → file có thêm khoản mới, các sửa đổi từ file vẫn giữ (không bị ghi đè ngược)');
  }

  console.log('H. Mời ra, đăng xuất');
  await A.showFor('#bkMembers');
  const rmBtn = () => A.locator('#bkMembers .mrow', { hasText: 'Bố Tuấn' }).locator('button');
  ok(await A.locator('#bkMembers .mrow', { hasText: 'Mẹ Na' }).locator('button').count() === 0, 'chủ sổ không có nút tự mời mình ra');
  await rmBtn().click();
  await rmBtn().click();
  await waitText(B, '#bookName', /Sổ của Bố Tuấn/, 20000);
  ok(true, 'Mẹ mời Bố ra khỏi sổ → máy Bố tự chuyển về sổ cá nhân');
  ok(!(await text(B, '#list')).includes('120.000'), 'Bố không còn thấy dữ liệu sổ nhà');
  let revoked = false; for (let i = 0; i < 30 && !revoked; i++) { revoked = !GS[ssid].perms.some(p => p.emailAddress === 'botuan@example.com'); if (!revoked) await A.waitForTimeout(500); }
  ok(revoked, 'Bố bị mời ra → file Google Sheet chung tự gỡ quyền xem của Bố');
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
