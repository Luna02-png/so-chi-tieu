// Lớp dữ liệu của app: Firebase (đăng nhập Google + Firestore). Đóng gói thành assets/fb.js bằng esbuild.
// Giao diện (index.html) gọi qua window.DB. Thiết kế để chạy được cả trên điện thoại (WebView) lẫn trong test (emulator).
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence,
  GoogleAuthProvider, signInWithCredential, onAuthStateChanged, signOut, connectAuthEmulator, updateProfile
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager, memoryLocalCache, connectFirestoreEmulator,
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, query, where,
  arrayUnion, arrayRemove, serverTimestamp
} from 'firebase/firestore';

export const CONFIG = {
  apiKey: 'AIzaSyAfPfpBgCIMwTG3Envbi6YoYxeZYc7CuAg',
  authDomain: 'so-chi-tieu-eb0c0.firebaseapp.com',
  projectId: 'so-chi-tieu-eb0c0',
  storageBucket: 'so-chi-tieu-eb0c0.firebasestorage.app',
  messagingSenderId: '358561627164',
  appId: '1:358561627164:web:0ecf526755dfb51cbff3d9'
};
export const DEFAULTS = {
  catsOut: ['Ăn uống', 'Nhà ở', 'Điện nước', 'Đi lại', 'Mua sắm', 'Giải trí', 'Sức khỏe', 'Gia đình', 'Du lịch', 'Hóa đơn', 'Đầu tư', 'Khác'],
  catsIn: ['Lương', 'Thưởng', 'Trading', 'Kinh doanh', 'Đầu tư', 'Khác'],
  methods: ['Tiền mặt', 'Ngân hàng', 'Thẻ tín dụng', 'Ví điện tử', 'Khác']
};
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ 0/O, 1/I cho dễ đọc

let app, auth, fs;
let me = null;               // { uid, name, email }

export function init(opts = {}) {
  if (app) return;
  app = initializeApp(opts.config || CONFIG, opts.name || '[DEFAULT]');
  let persistence = [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence];
  if (opts.memory) persistence = inMemoryPersistence;
  auth = initializeAuth(app, { persistence });
  let cache;
  try { cache = opts.memory ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentSingleTabManager() }); }
  catch (e) { cache = memoryLocalCache(); }
  fs = initializeFirestore(app, { localCache: cache, experimentalAutoDetectLongPolling: true });
  if (opts.emulator) {
    connectAuthEmulator(auth, 'http://' + opts.emulator.auth, { disableWarnings: true });
    const [h, p] = opts.emulator.firestore.split(':');
    connectFirestoreEmulator(fs, h, Number(p));
  }
}

/* ---------------- Đăng nhập ---------------- */
export function onAuth(cb) {
  return onAuthStateChanged(auth, u => {
    me = u ? { uid: u.uid, name: u.displayName || (u.email || '').split('@')[0] || 'Tôi', email: u.email || '' } : null;
    cb(me);
  });
}
export async function signInWithGoogleIdToken(idToken) {
  const cred = GoogleAuthProvider.credential(idToken);
  const r = await signInWithCredential(auth, cred);
  return { uid: r.user.uid, name: r.user.displayName, email: r.user.email };
}
export async function setMyName(name) { if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name }); }
export async function logout() { await signOut(auth); me = null; }
export const currentUser = () => me;
export const authUid = () => (auth && auth.currentUser ? auth.currentUser.uid : null);

/* ---------------- Hồ sơ & sổ ---------------- */
const userRef = () => doc(fs, 'users', me.uid);
const bookRef = b => doc(fs, 'books', b);
const memberRef = (b, uid) => doc(fs, 'books', b, 'members', uid);
const txCol = b => collection(fs, 'books', b, 'tx');

function newCode(n = 8) {
  const a = new Uint32Array(n);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, x => CODE_CHARS[x % CODE_CHARS.length]).join('');
}
export function newId() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/** Lần đầu đăng nhập: tạo hồ sơ + sổ cá nhân. Trả về hồ sơ { bookIds, activeBookId }. */
export async function ensureProfile() {
  const s = await getDoc(userRef());
  let p = s.exists() ? s.data() : null;
  if (!p) {
    await setDoc(userRef(), { name: me.name, email: me.email, bookIds: [], activeBookId: '', createdAt: serverTimestamp() });
    p = { bookIds: [], activeBookId: '' };
  }
  if (!p.bookIds || !p.bookIds.length) {
    const id = await createBook('Sổ của ' + me.name, 'personal');
    p = { ...p, bookIds: [id], activeBookId: id };
  }
  if (!p.activeBookId || !p.bookIds.includes(p.activeBookId)) {
    p.activeBookId = p.bookIds[0];
    await updateDoc(userRef(), { activeBookId: p.activeBookId });
  }
  return p;
}

/** Tạo sổ mới (cá nhân hoặc nhóm). Người tạo là chủ sổ. */
export async function createBook(name, type = 'group', extra = {}) {
  const id = 'b' + newId().slice(1);
  const code = newCode();
  const batch = writeBatch(fs);
  batch.set(bookRef(id), {
    name: String(name).slice(0, 80), type, ownerUid: me.uid, inviteCode: code,
    catsOut: DEFAULTS.catsOut, catsIn: DEFAULTS.catsIn, methods: DEFAULTS.methods,
    budgets: {}, extraPeople: [], sheet: null, createdAt: serverTimestamp(), ...extra
  });
  batch.set(memberRef(id, me.uid), { name: me.name.slice(0, 60), role: 'owner', email: me.email, joinedAt: serverTimestamp() });
  batch.set(doc(fs, 'invites', code), { bookId: id, bookName: String(name).slice(0, 80), createdBy: me.uid });
  batch.set(userRef(), { bookIds: arrayUnion(id), activeBookId: id }, { merge: true });
  await batch.commit();
  return id;
}

export async function setActiveBook(id) { await setDoc(userRef(), { activeBookId: id }, { merge: true }); }

/** Danh sách sổ của tôi (bỏ qua sổ đã bị xoá hoặc đã bị mời ra). */
export async function myBooks() {
  const p = (await getDoc(userRef())).data() || {};
  const out = [];
  for (const id of p.bookIds || []) {
    try {
      const s = await getDoc(bookRef(id));
      if (s.exists()) out.push({ id, ...s.data() });
    } catch (e) { /* không còn quyền: không phải thành viên nữa */ }
  }
  return { books: out, activeBookId: p.activeBookId || '' };
}

/** Tham gia sổ nhóm bằng mã mời. */
export async function joinByCode(raw) {
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6) throw new Error('Mã mời chưa đúng');
  const inv = await getDoc(doc(fs, 'invites', code));
  if (!inv.exists()) throw new Error('Không tìm thấy mã mời này (có thể đã đổi mã)');
  const { bookId, bookName } = inv.data();
  const mine = await getDoc(memberRef(bookId, me.uid)).catch(() => null);
  if (!(mine && mine.exists())) {
    await setDoc(memberRef(bookId, me.uid), { name: me.name.slice(0, 60), role: 'member', code, email: me.email, joinedAt: serverTimestamp() });
  }
  await setDoc(userRef(), { bookIds: arrayUnion(bookId), activeBookId: bookId }, { merge: true });
  return { bookId, bookName };
}

/** Đổi mã mời (mã cũ hết hiệu lực). */
export async function renewInvite(bookId) {
  const b = (await getDoc(bookRef(bookId))).data();
  const code = newCode();
  const batch = writeBatch(fs);
  batch.update(bookRef(bookId), { inviteCode: code });
  batch.set(doc(fs, 'invites', code), { bookId, bookName: b.name, createdBy: me.uid });
  if (b.inviteCode) batch.delete(doc(fs, 'invites', b.inviteCode));
  await batch.commit();
  return code;
}

export async function members(bookId) {
  const s = await getDocs(collection(fs, 'books', bookId, 'members'));
  return s.docs.map(d => ({ uid: d.id, ...d.data() }));
}
export async function removeMember(bookId, uid) { await deleteDoc(memberRef(bookId, uid)); }
export async function leaveBook(bookId) {
  await deleteDoc(memberRef(bookId, me.uid));
  const p = (await getDoc(userRef())).data() || {};
  const rest = (p.bookIds || []).filter(x => x !== bookId);
  await setDoc(userRef(), { bookIds: arrayRemove(bookId), activeBookId: rest[0] || '' }, { merge: true });
}
/** Bỏ sổ khỏi danh sách của tôi (khi đã bị mời ra). */
export async function forgetBook(bookId) {
  const p = (await getDoc(userRef())).data() || {};
  const rest = (p.bookIds || []).filter(x => x !== bookId);
  await setDoc(userRef(), { bookIds: arrayRemove(bookId), activeBookId: p.activeBookId === bookId ? (rest[0] || '') : p.activeBookId }, { merge: true });
}
export async function renameMe(bookId, name) { await updateDoc(memberRef(bookId, me.uid), { name: String(name).slice(0, 60) }); }

export function watchBook(bookId, cb, err) { return onSnapshot(bookRef(bookId), s => cb(s.exists() ? { id: s.id, ...s.data() } : null), err); }
export function watchMembers(bookId, cb, err) {
  return onSnapshot(collection(fs, 'books', bookId, 'members'), s => cb(s.docs.map(d => ({ uid: d.id, ...d.data() }))), err);
}
/** Thêm một danh mục mới vào sổ (chọn "Khác" rồi gõ tên). arrayUnion: hai người cùng thêm cũng không mất của nhau. */
export function addCategory(bookId, type, name) {
  return updateDoc(bookRef(bookId), { [type === 'thu' ? 'catsIn' : 'catsOut']: arrayUnion(String(name).slice(0, 60)) });
}
export async function saveBook(bookId, patch) {
  const allow = ['name', 'catsOut', 'catsIn', 'methods', 'budgets', 'extraPeople', 'sheet', 'gsheet', 'funds'];
  const p = {};
  for (const k of allow) if (k in patch) p[k] = patch[k];
  await updateDoc(bookRef(bookId), p);
}

/* ---------------- Thu chi ---------------- */
function cleanTx(r) {
  const date = String(r.date || '').slice(0, 10);
  return {
    type: r.type === 'thu' ? 'thu' : 'chi', amount: Math.round((Number(r.amount) || 0) * 100) / 100,   // cho phép số lẻ tới 2 chữ số
    cat: String(r.cat || 'Khác').slice(0, 60), note: String(r.note || '').slice(0, 300),
    who: String(r.who || '').slice(0, 60), method: String(r.method || '').slice(0, 40),
    date, month: date.slice(0, 7), by: me ? me.uid : '', at: r.at || new Date().toISOString(), updatedAt: new Date().toISOString(),
    // 1 khoản chia cho nhiều danh mục: mỗi phần là 1 khoản riêng, cùng mã nhóm (Sổ ghi hiện "Chia 1/2 của …")
    ...(r.grp ? { grp: String(r.grp).slice(0, 40), grpI: Number(r.grpI) || 0, grpN: Number(r.grpN) || 0, grpTotal: Math.round((Number(r.grpTotal) || 0) * 100) / 100 } : {}),
    // 1 khoản mua chung cho nhiều danh mục mà không nhớ số tiền từng phần (ghi chung, #55): cat = "A + B", mix = [A, B]
    ...(Array.isArray(r.mix) && r.mix.length > 1 ? { mix: r.mix.slice(0, 8).map(x => String(x).slice(0, 40)) } : {}),
    ...(r.pk ? { pk: String(r.pk).slice(0, 40) } : {}),   // khoản bỏ vào sổ tiết kiệm nào (#62); không có = sổ chung
    // khoản app tự ghi từ tin nhắn ngân hàng (#65): sửa vẫn giữ dấu để Sổ ghi tô màu / lọc được
    ...(r.auto ? { auto: String(r.auto).slice(0, 10), ...(r.bank ? { bank: String(r.bank).slice(0, 40) } : {}),
      // #72 tài khoản (đã che "…8294") + số dư tài khoản sau giao dịch theo tin nhắn
      ...(r.acct ? { acct: String(r.acct).slice(0, 16) } : {}), ...(r.bankBal != null && isFinite(Number(r.bankBal)) ? { bankBal: r2(Number(r.bankBal)) } : {}) } : {}),
    ...(r.auto && r.cg ? { cg: true } : {}),   // #72 app đoán danh mục (sửa lại → bỏ dấu này)
    ...(r.tset ? { tset: true } : {})   // #74 giờ do người dùng chọn (at = ngày + giờ đó), không phải lúc bấm Lưu
  };
}
/** Ghi (thêm hoặc sửa) — không chờ máy chủ: mất mạng vẫn ghi, có mạng tự gửi. */
export function putTx(bookId, r) {
  const id = r.id || newId();
  const d = cleanTx(r);
  if (!(d.amount > 0)) throw new Error('Số tiền không hợp lệ');
  const p = setDoc(doc(txCol(bookId), id), d);
  return { id, row: { id, ...d }, synced: p };
}
export function delTx(bookId, id) { return deleteDoc(doc(txCol(bookId), id)); }
export function watchMonth(bookId, month, cb, err) {
  return onSnapshot(query(txCol(bookId), where('month', '==', month)), { includeMetadataChanges: true },
    s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), _wait: d.metadata.hasPendingWrites })), s.metadata), err);
}
/** Theo dõi mọi khoản của sổ (dùng khi máy này phụ trách cập nhật Google Sheet). */
export function watchAll(bookId, cb, err) {
  return onSnapshot(txCol(bookId), s => cb(s.size, s.metadata), err);
}
/** Theo dõi các khoản trong khoảng ngày (from/to rỗng = toàn bộ sổ) — dùng cho Sổ ghi / Thống kê lọc theo thời gian. */
export function watchRange(bookId, from, to, cb, err) {
  const q = from && to ? query(txCol(bookId), where('date', '>=', from), where('date', '<=', to)) : txCol(bookId);
  return onSnapshot(q, { includeMetadataChanges: true },
    s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), _wait: d.metadata.hasPendingWrites })), s.metadata), err);
}
export async function rangeTx(bookId, from, to) {
  const s = await getDocs(query(txCol(bookId), where('date', '>=', from), where('date', '<=', to)));
  return s.docs.map(d => ({ id: d.id, ...d.data() }));
}
export async function allTx(bookId) { return (await getDocs(txCol(bookId))).docs.map(d => ({ id: d.id, ...d.data() })); }

/** Nhập nhiều khoản (chuyển dữ liệu từ Google Sheet). Giữ nguyên mã dòng để không nhân đôi. */
export async function importTx(bookId, rows, onProgress) {
  let n = 0;
  for (let i = 0; i < rows.length; i += 400) {
    const batch = writeBatch(fs);
    for (const r of rows.slice(i, i + 400)) {
      const d = cleanTx(r);
      if (!(d.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
      batch.set(doc(txCol(bookId), String(r.id || newId())), d);
      n++;
    }
    await batch.commit();
    if (onProgress) onProgress(Math.min(i + 400, rows.length), rows.length);
  }
  return n;
}

/* ---------------- Số dư: Tiền chi tiêu + Tiết kiệm ----------------
 * books/{b}.funds = { since: ISO lúc chốt, spend, save, moves: [{id, from:'save'|'spend', amount, note, at}], rates: [{at, r: %/năm}],
 *   hist: [{from:'save'|'spend'|'interest', amount, at}] (chuyển quỹ + lãi trước lần chốt gần nhất, chỉ để tính lùi #56), by }
 * Lãi tiết kiệm (#57, #61, #80): xem dailyCalc — lãi ngày d = (số trong sổ − tiền nạp chưa tới ngày có lãi) × r/100/365, trả 3 giờ sáng d+1; nạp T6–CN có lãi từ thứ 2.
 *   Lãi suất đầu tiên tính từ lúc chốt; đổi lãi suất → áp dụng từ ngày đổi. r = 0 → thôi tính lãi.
 * Số dư = số chốt + các khoản SAU lúc chốt (theo `at` = lúc tạo khoản / Giờ đã chọn; ngày của khoản khác ngày ghi → theo ngày của khoản, xem effAt #87):
 *   Thu → cộng Tiền chi tiêu · Chi → trừ Tiền chi tiêu · Chi danh mục "Tiết kiệm" → trừ Tiền chi tiêu, cộng Tiết kiệm
 *   Chi danh mục "Rút … tiết kiệm" → trừ thẳng sổ tiết kiệm, Tiền chi tiêu giữ nguyên (#86)
 *   Chuyển quỹ (moves) → chuyển giữa 2 quỹ, không tính thu/chi. "Chỉnh số dư" = chốt lại (since mới, moves rỗng). */
const noDia = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
// danh mục có chữ "tiết kiệm" = bỏ tiền vào tiết kiệm; riêng danh mục có chữ "rút" (VD "Rút tiền tiết kiệm cho mượn") không phải bỏ vào (#79)
// mà là tiêu thẳng từ tiết kiệm → isDraw (#86).
export const isSaveCat = c => { const s = noDia(c); return s.includes('tiet kiem') && !/(^|[^a-z])rut([^a-z]|$)/.test(s); };
const r2 = v => Math.round(v * 100) / 100;
const ISO_AT = /^\d{4}-\d{2}-\d{2}T/;
const sameMix = r => Array.isArray(r.mix) && r.mix.length > 1;
/** #86 Khoản Chi danh mục có chữ "rút" + "tiết kiệm" (VD "Rút từ tiết kiệm") = tiêu thẳng bằng tiền tiết kiệm: trừ sổ tiết kiệm (r.pk, không có = sổ chung),
 *  KHÔNG trừ Tiền chi tiêu; thống kê vẫn là khoản Chi. Khoản ghi trước 15/12/2026 giữ cách cũ (#79: trừ Tiền chi tiêu) vì lúc đó chủ app đã rút riêng bằng Chuyển quỹ. */
const DRAW_FROM = '2026-12-14T17:00:00.000Z';
export const isDrawCat = c => { const s = noDia(c); return s.includes('tiet kiem') && !isSaveCat(c); };
export const isDraw = r => !!r && r.type !== 'thu' && !sameMix(r) && isDrawCat(r.cat) && ISO_AT.test(String(r.at || '')) && String(r.at) >= DRAW_FROM;
const DAY = 864e5;
const midnightOf = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const sortRates = rates => (Array.isArray(rates) ? rates : []).filter(x => x && isFinite(Date.parse(x.at))).slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
const rateFn = rs => t => { let r = rs[0].r; for (const x of rs) if (Date.parse(x.at) <= t) r = x.r; return Number(r) || 0; };
/** Cộng tháng giữ ngày gốc (31/01 + 1 tháng = 28/02, + 2 tháng = 31/03). */
const addMonthsKeep = (t0, n) => { const d = new Date(t0), y = d.getFullYear(), m = d.getMonth() + n, dim = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(d.getDate(), dim)).getTime(); };
const ymdLocal = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

/** Các sổ tiết kiệm (#62): sổ chung (mặc định, mã '' = f.save / f.rates / f.since như trước) + f.pockets[]
 *  pocket = { id, name, kind: 'daily' (lãi hằng ngày như ví) | 'term' (có kỳ hạn), since: ISO lúc mở/chốt, bal: số tiền lúc đó
 *            (sổ kỳ hạn: gốc của kỳ đang gửi), rates: [{at, r: %/năm}], start: 'yyyy-mm-dd' ngày bắt đầu kỳ (sổ kỳ hạn), termM: số tháng,
 *            src: 'spend' (lấy từ Tiền chi tiêu) | 'have' (tiền có sẵn), closed?: ISO lúc đóng sổ } */
export function pocketsOf(f) {
  if (!f) return [];
  return [{ id: '', name: f.mainName || 'Tiết kiệm chung', kind: 'daily', since: f.since, bal: Number(f.save) || 0, rates: f.rates || [] },
    ...(Array.isArray(f.pockets) ? f.pockets.filter(p => p && p.id) : [])];
}
/** Ngày bắt đầu có lãi của tiền nạp ngày t (#80): ngày làm việc kế tiếp — nạp T2–T5 → hôm sau; nạp T6, T7, CN → thứ 2; gặp ngày lễ cố định → ngày làm việc sau lễ.
 *  (Tết âm lịch / Giỗ Tổ đổi ngày mỗi năm nên chưa tính: khi đó lệch thì Chỉnh số dư.) Trả mốc 0 giờ. */
const LE = new Set(['1-1', '4-30', '5-1', '9-2']);
export function earnFrom(t) {
  const d = new Date(midnightOf(t));
  do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6 || LE.has((d.getMonth() + 1) + '-' + d.getDate()));
  return d.getTime();
}
/** Sổ lãi hằng ngày (#61, sửa ở #80 theo lịch sử "Tiền lời" thật 07–16/12/2026): lãi của ngày d, trả ~3 giờ sáng d+1 =
 *  (số trong sổ cuối ngày d — đã trừ tiền rút trong ngày, gồm lãi nhận sáng d — trừ tiền nạp CHƯA TỚI ngày có lãi, không âm) × r/100/365, làm tròn LÊN tới đồng.
 *  Tiền nạp có lãi từ earnFrom(lúc nạp). Rút thì trừ vào phần đang có lãi trước. Chỉnh số dư 1 sổ (adj) = số thật đang có trong ví → tính lãi ngay trong ngày (#82).
 *  adj có `real` (#83) = số thật trong sổ đúng lúc chỉnh: khoản ghi bù TRƯỚC lúc đó đã nằm trong số này nên không cộng thêm (x.d được tính lại).
 *  evs = [{t, d, adj?, real?}] sau lúc chốt; pre = [{t, d}] tiền nạp TRƯỚC lúc chốt (số chốt đã gồm, chỉ dùng để biết phần chưa có lãi — #76). */
function dailyCalc(p, evs, nowMs, pre = []) {
  const rs = sortRates(p.rates), start = Date.parse(p.since), closedAt = p.closed ? Date.parse(p.closed) : Infinity;
  evs = evs.slice().sort((a, b) => a.t - b.t);
  let total = 0, bal = Number(p.bal) || 0, i = 0, guard = 0, paid = 0, day0 = -Infinity;   // paid = lãi hôm trước, trả lúc 3 giờ sáng ngày day0
  const ev = [];
  // chỉnh trước 3 giờ sáng: số thật lúc đó chưa có lãi trả sáng hôm ấy → cộng lại
  const put = x => { if (x.real != null) x.d = r2(x.real + (x.t < day0 + PAY_H ? paid : 0) - bal); bal += x.d; };
  if (rs.length && isFinite(start)) {
    const rateAt = rateFn(rs), nextDay = t => midnightOf(midnightOf(t) + DAY + 3 * 36e5);
    let wait = pre.map(x => ({ s: earnFrom(x.t), d: x.d }));   // tiền đã nằm trong sổ nhưng chưa tới ngày có lãi
    for (let d = midnightOf(start); guard++ < 20000 && d < closedAt; d = nextDay(d)) {
      const e = nextDay(d), pay = e + PAY_H;
      day0 = d;
      if (pay > nowMs) break;
      bal += paid;
      while (i < evs.length && evs[i].t < e) { const x = evs[i++]; put(x); if (x.d > 0 && !x.adj) wait.push({ s: earnFrom(x.t), d: x.d }); }
      wait = wait.filter(x => x.s > d);
      const r = rateAt(e - 1), base = Math.max(0, bal - wait.reduce((a, x) => a + x.d, 0));
      const x = r > 0 ? Math.ceil(base * r / 100 / 365 - 1e-6) : 0;
      paid = x;
      if (x > 0) {   // #73 ghi rõ: số trong sổ ngay trước lúc cộng lãi (3 giờ sáng hôm sau) + lãi = số sau
        let b0 = bal;
        for (let j = i; j < evs.length && evs[j].t < pay; j++) b0 = evs[j].real != null ? evs[j].real : b0 + evs[j].d;
        total += x; ev.push({ at: new Date(pay).toISOString(), amount: x, pk: p.id || '', b0: r2(b0), b1: r2(b0 + x), day: ymdLocal(d) });
      }
    }
  }
  bal += paid;   // lãi đã trả gần nhất + các lần nạp / rút từ ngày đang chạy tới giờ
  while (i < evs.length) { const x = evs[i++]; if (x.t <= nowMs) put(x); }
  return { bal: p.closed ? 0 : r2(bal), interest: total, ev, rate: rs.length ? rateFn(rs)(nowMs) : 0 };
}
/** Sổ có kỳ hạn (#62): lãi trả khi đến hạn = gốc × r/100 × số ngày thực của kỳ / 365, làm tròn tới đồng (đổi lãi suất → áp dụng từ kỳ sau).
 *  Đến hạn mà chưa đóng sổ → tự gửi tiếp kỳ mới cả gốc + lãi (chủ app chọn), ngày đến hạn giữ ngày gốc. Trả thêm kỳ đang gửi, ngày đến hạn,
 *  lãi đã chạy trong kỳ (chưa nhận) và lãi dự kiến khi đến hạn. */
/** Sổ có kỳ hạn. wds = các lần rút bớt [{t, d<0}] (#63): rút trong kỳ → gốc kỳ đó giảm, phần còn lại vẫn hưởng lãi kỳ hạn cả kỳ (như ngân hàng rút gốc một phần). */
function termCalc(p, nowMs, wds = []) {
  const rs = sortRates(p.rates), m = String(p.start || '').match(/^(\d{4})-(\d{2})-(\d{2})/), n = Math.max(1, Math.round(Number(p.termM) || 1));
  const closedAt = p.closed ? Date.parse(p.closed) : Infinity, ev = [];
  let P = Number(p.bal) || 0, total = 0, k = 0;
  if (!m) return { bal: p.closed ? 0 : r2(P), interest: 0, ev, rate: 0, cur: P, start: '', maturity: '', accrued: 0, atMaturity: 0, renewed: 0 };
  const t0 = new Date(+m[1], +m[2] - 1, +m[3]).getTime(), rateAt = rs.length ? rateFn(rs) : () => 0;
  const W = (wds || []).filter(w => isFinite(w.t) && w.t <= Math.min(nowMs, closedAt)).sort((a, b) => a.t - b.t);
  let t = t0, wi = 0;
  const put = x => { if (x.real != null) x.d = r2(x.real - P); P += x.d; };   // #83
  for (let guard = 0; guard++ < 600;) {
    const mat = addMonthsKeep(t0, (k + 1) * n), pay = mat + 3 * 36e5;
    if (pay > nowMs || pay > closedAt) break;
    while (wi < W.length && W[wi].t < pay) put(W[wi++]);   // rút bớt trong kỳ → gốc còn lại
    const x = Math.round(Math.max(0, P) * rateAt(t) / 100 * Math.round((mat - t) / DAY) / 365);
    if (x > 0) { ev.push({ at: new Date(pay).toISOString(), amount: x, pk: p.id || '', b0: r2(P), b1: r2(P + x), pf: ymdLocal(t), pt: ymdLocal(mat) }); P += x; total += x; }   // #73 trước + lãi kỳ = sau
    t = mat; k++;
  }
  while (wi < W.length) put(W[wi++]);
  const next = addMonthsKeep(t0, (k + 1) * n), r = rateAt(t);
  const ran = Math.max(0, Math.floor((Math.min(nowMs, closedAt) - t) / DAY));
  return { bal: p.closed ? 0 : r2(P), interest: total, ev, rate: r, cur: r2(P), start: ymdLocal(t), maturity: ymdLocal(next),
    accrued: Math.round(Math.max(0, P) * r / 100 * ran / 365), atMaturity: Math.round(Math.max(0, P) * r / 100 * Math.round((next - t) / DAY) / 365), renewed: k };
}
/** #82 Lúc tiền thật sự vào sổ: khoản ghi bù cho ngày trước (ngày của khoản < ngày ghi) → lấy trưa ngày đó, không sớm hơn lúc chốt / mở sổ (`min`). */
const noonOf = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12).getTime() : NaN; };
/* #87 ngày của khoản SAU ngày ghi (sửa ngày tới sau) → cũng theo ngày của khoản; ngày chưa tới (`max` = lúc đang tính) → giữ lúc ghi. */
const paidAt = (r, min = 0, max = Infinity) => { const t = Date.parse(r.at), n = noonOf(r.date), dt = ymdLocal(t);
  if (!isFinite(n) || r.date === dt) return t;
  return r.date < dt ? Math.max(min, n) : midnightOf(n) <= max ? Math.max(min, Math.min(n, max)) : t; };
/** #87 Lúc dùng để xếp khoản vào đúng giai đoạn giữa 2 lần chốt số dư (sinces = mọi lúc chốt, cũ → mới). Khoản có ngày trùng ngày ghi (gồm khoản chọn Giờ) → chính `at`.
 *  Ghi bù / sửa ngày mà để trống Giờ → theo NGÀY của khoản: ngày trước ngày chốt → nằm trước lần chốt (số chốt là tiền thật, đã gồm khoản đó → không cộng trừ lại,
 *  lãi các ngày cũ tính lại). Đúng ngày chốt mà ghi sau lúc chốt → coi như sau lúc chốt (như trước; muốn khác thì chọn Giờ). */
export function effAt(r, sinces, nowMs = Date.now()) {
  const at = String(r && r.at || ''), n = noonOf(r && r.date);
  if (!ISO_AT.test(at) || !isFinite(n)) return at;
  const d = r.date, day = s => ymdLocal(Date.parse(s)), da = day(at);
  if (d < da) {
    const L = sinces.filter(s => s < at), k = L.filter(s => day(s) <= d).pop();
    if (!L.length || k === L[L.length - 1]) return at;
    return new Date(k ? Math.max(n, Date.parse(k) + 1) : n).toISOString();
  }
  if (d > da && midnightOf(n) <= nowMs) {   // sửa ngày tới sau lần chốt → tính vào sau lần chốt
    if (!sinces.some(s => s >= at && day(s) < d)) return at;
    const nx = sinces.find(s => s >= at && day(s) >= d);
    return new Date(nx ? Math.min(n, Date.parse(nx) - 1) : n).toISOString();
  }
  return at;
}
export const sincesOf = f => f && f.since ? [...anchorsOf(f).map(a => String(a.since)), String(f.since)].sort() : [];
/** #84 Mốc số dư thật: mỗi lần "Chỉnh số dư" lưu số cũ vào f.anchors. Lãi từng đoạn giữa 2 mốc được TÍNH LẠI mỗi lần mở app
 *  từ số thật ở mốc đầu đoạn + mọi khoản / chuyển quỹ trong đoạn (kể cả ghi bù sau này) → lịch sử lãi không bị đóng băng sai.
 *  Mốc sau luôn là tiền thật nên số dư hiện tại không bị ảnh hưởng bởi sai sót ở đoạn trước. */
/** #85 Giờ ví cộng lãi: sao kê Infina 01–14/12/2026 ghi "Tiền lời hằng ngày" lúc 00:41–00:50 (màn hình ZaloPay hiện 02:26–03:15 là giờ gửi thông báo). */
const PAY_H = 0.75 * 36e5;
const anchorsOf = f => (Array.isArray(f && f.anchors) ? f.anchors : []).filter(a => a && ISO_AT.test(String(a.since || ''))).slice().sort((a, b) => String(a.since).localeCompare(String(b.since)));
export function fundBalances(f, rows, nowMs = Date.now()) {
  if (!f || !f.since) return null;
  const as = anchorsOf(f), ss = sincesOf(f);
  rows = (rows || []).map(r => { const e = effAt(r, ss, nowMs); return e === String(r.at || '') ? r : { ...r, _e: e }; });   // #87
  const b = fundCore(f, rows, nowMs);
  if (!b || !as.length) return b;
  // #87 chuyển quỹ ghi bù cho lúc trước lần chốt gần nhất còn nằm trong f.moves → cũng tính vào lãi giai đoạn cũ
  const hm = [...(f.hist || []).filter(m => m.from !== 'interest'), ...(f.moves || []).filter(m => !m.adj && !m.open && !m.close && m.mg == null && !(String(m.at || '') > f.since))], past = [];
  as.forEach((a, i) => {
    const end = i + 1 < as.length ? as[i + 1].since : f.since, endMs = Date.parse(end);
    const seg = { ...a, moves: hm.filter(m => String(m.at || '') > a.since && String(m.at || '') <= end).map(m => m.adj ? { ...m, adj: true } : m), hist: hm.filter(m => String(m.at || '') <= a.since) };
    try { const s = fundCore(seg, rows.filter(r => !(String(r._e || r.at || '') > end)), endMs); if (s) past.push(...s.ev.filter(e => Date.parse(e.at) <= endMs)); } catch (e) {}
  });
  return { ...b, pastEv: past, anchor0: as[0].since };
}
/** Lịch sử chuyển quỹ + lãi để tính lùi / hiện: lãi trước mốc đầu tiên giữ như cũ, từ mốc đầu tiên trở đi lấy bản tính lại (#84). */
export function histOf(f, now) {
  const h = (f && f.hist) || [], a0 = now && now.anchor0;
  if (!a0) return h;
  return [...h.filter(m => m.from !== 'interest' || String(m.at || '') <= a0), ...(now.pastEv || []).map(e => ({ ...e, from: 'interest' }))];
}
function fundCore(f, rows, nowMs) {
  if (!f || !f.since) return null;
  const ps = pocketsOf(f), known = new Set(ps.map(p => p.id)), pk = x => known.has(String(x && x.pk || '')) ? String(x.pk || '') : '';
  let spend = Number(f.spend) || 0, n = 0;
  const evOf = new Map(ps.map(p => [p.id, []])), pre = new Map(ps.map(p => [p.id, []]));
  for (const r of rows || []) {
    const at = String(r.at || '');   // chỉ tính khoản có lúc tạo dạng ISO (khoản nhập từ Sheet cũ có `at` = mã dòng → bỏ qua)
    if (!ISO_AT.test(at)) continue;
    if (!((r._e || at) > f.since)) {   // #76, #80 tiền bỏ vào trước lúc chốt (gồm mấy ngày trước đó, VD cuối tuần): không cộng thêm (số chốt đã gồm) nhưng có thể chưa tới ngày có lãi
      if (isSaveCat(r.cat) && !sameMix(r)) { const p = ps.find(x => x.id === pk(r)); if (p && p.kind !== 'term' && p.since === f.since) pre.get(p.id).push({ t: paidAt(r, 0, Date.parse(f.since)), d: Number(r.amount) || 0 }); }
      continue;
    }
    const v = Number(r.amount) || 0, sv = isSaveCat(r.cat) && !sameMix(r); n++;
    if (isDraw(r)) {   // #86 chi từ tiết kiệm: trừ sổ đã chọn (cả sổ kỳ hạn = rút bớt gốc); sổ chưa mở / đã đóng lúc đó → sổ chung
      let p = ps.find(x => x.id === pk(r)); if (p.id && (!(at > String(p.since || '')) || (p.closed && at > p.closed))) p = ps[0];
      evOf.get(p.id).push({ t: paidAt(r, Date.parse(p.since), nowMs), d: -v }); continue;
    }
    if (r.type === 'thu') { if (!sv) { spend += v; continue; } }   // #77 Thu "Tiết kiệm": tiền vào thẳng sổ đã chọn, không qua Tiền chi tiêu
    else spend -= v;
    if (sv) {   // ghi chung (không biết phần tiết kiệm bao nhiêu) → chỉ trừ Tiền chi tiêu
      const p = ps.find(x => x.id === pk(r));
      if (p.kind === 'term' || (p.id && !(at > String(p.since || '')))) evOf.get('').push({ t: paidAt(r, Date.parse(f.since), nowMs), d: v });   // sổ kỳ hạn không nhận thêm → vào sổ chung
      else evOf.get(p.id).push({ t: paidAt(r, Date.parse(p.since), nowMs), d: v });
    }
  }
  for (const m of f.hist || []) if (m.from === 'spend' && !m.adj) {   // #80 chuyển quỹ vào sổ trước lúc chốt
    const p = ps.find(x => x.id === pk(m)); if (p.kind !== 'term' && p.since === f.since) pre.get(p.id).push({ t: Date.parse(m.at), d: Number(m.amount) || 0 });
  }
  for (const p of ps) if (p.id && p.kind !== 'term' && p.src === 'spend' && p.since !== f.since) pre.get(p.id).push({ t: Date.parse(p.since), d: Number(p.bal) || 0 });   // mở sổ bằng Tiền chi tiêu = nạp lúc mở
  const adjE = [];
  for (const m of f.moves || []) {
    const v = Number(m.amount) || 0;
    if (!m.adj && !m.open && !m.close && m.mg == null && !(String(m.at || '') > f.since)) {   // #83 chuyển quỹ ghi bù, lúc chuyển trước lúc chốt: số chốt đã gồm, chỉ lưu lịch sử
      const p = ps.find(x => x.id === pk(m));
      if (m.from === 'spend' && p.kind !== 'term' && p.since === f.since) pre.get(p.id).push({ t: Date.parse(m.at), d: v });
      continue;
    }
    if (m.adj) {   // #72 chỉnh số dư 1 sổ: chỉ đổi số tiền trong sổ (amount có dấu), không đụng Tiền chi tiêu
      const p = ps.find(x => x.id === pk(m));
      if (p && !p.closed) { const x = { t: Date.parse(m.at), d: v, adj: true, ...(m.real != null ? { real: Number(m.real) || 0 } : {}) }; evOf.get(p.id).push(x); if (m.id) adjE.push([m.id, x]); }
      continue;
    }
    spend += m.from === 'save' ? v : -v;
    if (m.open || m.close) continue;   // mở sổ (tiền đã nằm trong bal của sổ) / đóng sổ (sổ về 0)
    const id = pk(m), p = ps.find(x => x.id === id);
    if (p.kind === 'term' && m.from === 'save') evOf.get(id).push({ t: Date.parse(m.at), d: -v });   // rút bớt sổ kỳ hạn (#63)
    else evOf.get(p.kind === 'term' ? '' : id).push({ t: Date.parse(m.at), d: m.from === 'save' ? -v : v });
  }
  let save = 0, interest = 0;
  const ev = [], pockets = [];
  for (const p of ps) {
    const c = p.kind === 'term' ? termCalc(p, nowMs, evOf.get(p.id)) : dailyCalc(p, evOf.get(p.id), nowMs, pre.get(p.id));
    save += c.bal; interest += c.interest; ev.push(...c.ev);
    pockets.push({ ...c, id: p.id, name: p.name, kind: p.kind, termM: p.termM, src: p.src, closed: p.closed || '', since: p.since });
  }
  ev.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { spend: r2(spend), save: r2(save), count: n, interest: r2(interest), ev, rate: pockets[0].rate, pockets, adjs: Object.fromEntries(adjE.map(([id, x]) => [id, r2(x.d)])) };
}
/** Lãi sổ chung (giữ tên cũ): { total, ev, rate }. */
export function savingInterest(f, rows, nowMs = Date.now()) {
  const b = fundBalances(f, rows, nowMs), p = b && b.pockets[0];
  return p ? { total: p.interest, ev: p.ev, rate: p.rate } : { total: 0, ev: [], rate: 0 };
}
/** Thứ tự thời gian của khoản giống Sổ ghi: ngày + lúc tạo (trùng thì theo mã). afterTx(x, t) = x đứng sau (mới hơn) t. */
/** #83 Số chênh thật của 1 lần chỉnh số dư sổ (tính lại theo các khoản ghi bù). */
export const moveAmt = (m, now) => m.adj && now && now.adjs && m.id && now.adjs[m.id] != null ? now.adjs[m.id] : Number(m.amount) || 0;
const txKey = r => String(r.date || '') + String(r.at || '');
export function afterTx(x, t) { const a = txKey(x), b = txKey(t); return a > b || (a === b && String(x.id || '') > String(t.id || '')); }
const dayOf = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/** Số dư ngay sau 1 khoản (#56): tính lùi từ số dư hiện tại `now` (= fundBalances) — bỏ ảnh hưởng của mọi khoản đứng SAU khoản đó
 *  (theo ngày + lúc tạo, đúng thứ tự Sổ ghi) và các lần Chuyển quỹ sau đó. Số chốt đã là tiền thật lúc chốt nên tính lùi qua lúc chốt vẫn đúng.
 *  rows: các khoản có ngày ≥ ngày của khoản đó (trùng mã chỉ lấy lần đầu). */
export function balanceAfter(f, now, rows, t) {
  if (!f || !now || !t) return null;
  let spend = Number(now.spend) || 0, save = Number(now.save) || 0, later = 0, moves = 0;
  const seen = new Set([t.id]);
  for (const r of rows || []) {
    if (!r || seen.has(r.id) || !afterTx(r, t)) continue; seen.add(r.id);
    const v = Number(r.amount) || 0; later++;
    if (isDraw(r)) { save += v; continue; }   // #86
    const sv = isSaveCat(r.cat) && !(Array.isArray(r.mix) && r.mix.length > 1);
    if (r.type === 'thu') { if (sv) save -= v; else spend -= v; }   // #77 Thu "Tiết kiệm" vào thẳng sổ
    else { spend += v; if (sv) save -= v; }
  }
  const tk = txKey(t);
  let interest = 0;
  for (const m of [...histOf(f, now), ...(f.moves || [])]) {   // hist = chuyển quỹ / lãi trước lần chốt gần nhất
    if (!((dayOf(m.at) + String(m.at || '')) > tk)) continue;
    const v = moveAmt(m, now);
    if (m.from === 'interest') { save -= v; interest += v; continue; }
    moves++;
    if (m.adj) { save -= v; continue; }   // #72 chỉnh số dư sổ sau khoản đó
    if (m.from === 'save') { save += m.close && m.sv != null ? Number(m.sv) || 0 : v; spend -= v; } else { spend += v; save -= v; }   // đóng sổ: Tiết kiệm mất số trong sổ (sv), Tiền chi tiêu nhận số thực nhận (v)
  }
  // lãi tiết kiệm cộng sau khoản đó (#57)
  for (const e of now.ev || []) if ((dayOf(e.at) + String(e.at)) > tk) { save -= Number(e.amount) || 0; interest += Number(e.amount) || 0; }
  return { spend: r2(spend), save: r2(save), total: r2(spend + save), later, moves, interest: r2(interest) };
}
/** Số dư sau TỪNG khoản (#58, hiện nhỏ dưới số tiền ở Sổ ghi): đi lùi 1 lượt từ số dư hiện tại qua các khoản (mới → cũ)
 *  xen kẽ chuyển quỹ / lãi (kể cả trong hist), cùng cách tính với balanceAfter. rows phải gồm MỌI khoản có ngày ≥ ngày cũ nhất cần tính.
 *  Trả { [id]: { spend, save } } = số dư ngay sau khoản đó. */
export function runningBalances(f, now, rows) {
  if (!f || !now) return {};
  const items = [], seen = new Set();
  for (const r of rows || []) { if (!r || seen.has(r.id)) continue; seen.add(r.id); items.push({ k: txKey(r), id: String(r.id || ''), r }); }
  for (const m of [...histOf(f, now), ...(f.moves || [])]) items.push({ k: dayOf(m.at) + String(m.at || ''), id: '', m });
  for (const e of now.ev || []) items.push({ k: dayOf(e.at) + String(e.at || ''), id: '', m: { from: 'interest', amount: e.amount } });
  items.sort((a, b) => a.k < b.k ? 1 : a.k > b.k ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
  let spend = Number(now.spend) || 0, save = Number(now.save) || 0;
  const out = {};
  for (const it of items) {
    if (it.r) {
      out[it.r.id] = { spend: r2(spend), save: r2(save) };
      const v = Number(it.r.amount) || 0;
      const sv = isSaveCat(it.r.cat) && !sameMix(it.r);
      if (isDraw(it.r)) save += v; else if (it.r.type === 'thu') { if (sv) save -= v; else spend -= v; } else { spend += v; if (sv) save -= v; }   // #77 Thu "Tiết kiệm" vào thẳng sổ
    } else {
      const v = moveAmt(it.m, now);
      if (it.m.from === 'interest' || it.m.adj) save -= v; else if (it.m.from === 'save') { save += it.m.close && it.m.sv != null ? Number(it.m.sv) || 0 : v; spend -= v; } else { spend += v; save -= v; }
    }
  }
  return out;
}
/** Theo dõi các khoản ghi sau lúc chốt số dư. */
export function watchSince(bookId, since, cb, err) {
  return onSnapshot(query(txCol(bookId), where('at', '>', since)), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), err);
}
/** Chốt số dư (lần đầu hoặc "Chỉnh số dư"): từ lúc này các khoản ghi mới tự cộng/trừ. */
export function setFunds(bookId, spend, save, rates, hist, extra) {
  const f = { since: new Date().toISOString(), spend: r2(Number(spend) || 0), save: r2(Number(save) || 0), moves: [], by: me ? me.uid : '' };
  if (Array.isArray(rates) && rates.length) f.rates = rates.slice(-1);   // chốt lại vẫn giữ lãi suất đang dùng
  // chuyển quỹ + lãi trước lúc chốt lại: không tính vào số dư nữa, chỉ giữ để "số dư ngay sau khoản" tính lùi qua lúc chốt (#56)
  if (Array.isArray(hist) && hist.length) f.hist = hist.slice(-800).map(m => ({ from: m.adj ? 'adj' : m.from === 'save' ? 'save' : m.from === 'interest' ? 'interest' : 'spend', amount: r2(Number(m.amount) || 0), at: String(m.at || ''), ...(m.adj ? { adj: true } : {}), ...(m.id ? { id: String(m.id).slice(0, 40) } : {}), ...(m.open ? { open: true } : {}), ...(m.mg != null ? { mg: String(m.mg).slice(0, 40) } : {}), ...(m.pk && m.from !== 'interest' ? { pk: String(m.pk).slice(0, 40) } : {}), ...(m.close && m.sv != null ? { close: true, sv: r2(Number(m.sv) || 0) } : {}),
    // #73 lần cộng lãi giữ sổ nào, số trước / sau, lãi của ngày / kỳ nào → Lịch sử tiền lãi vẫn đủ sau khi chốt lại số dư
    ...(m.from === 'interest' && m.b0 != null ? { pk: String(m.pk || '').slice(0, 40), b0: r2(Number(m.b0) || 0), b1: r2(Number(m.b1) || 0), ...(m.day ? { day: String(m.day).slice(0, 10) } : {}), ...(m.pt ? { pf: String(m.pf || '').slice(0, 10), pt: String(m.pt).slice(0, 10) } : {}) } : {}) }));
  if (extra && Array.isArray(extra.anchors) && extra.anchors.length) f.anchors = extra.anchors.slice(-40);   // #84
  if (extra && extra.mainName) f.mainName = String(extra.mainName).slice(0, 40);
  if (extra && Array.isArray(extra.pockets) && extra.pockets.length) f.pockets = extra.pockets.slice(0, 30);
  return updateDoc(bookRef(bookId), { funds: f }).then(() => f);
}
/** Lãi suất tiết kiệm %/năm (#57). */
export function setRate(bookId, rate) {
  const x = { at: new Date().toISOString(), r: Math.round((Number(rate) || 0) * 10000) / 10000 };
  if (!(x.r >= 0 && x.r <= 100)) throw new Error('Lãi suất không hợp lệ');
  return updateDoc(bookRef(bookId), { 'funds.rates': arrayUnion(x) }).then(() => x);
}
/** Chuyển tiền giữa 2 quỹ (from = 'save' rút tiết kiệm ra tiêu; 'spend' bỏ vào tiết kiệm). */
export function moveFunds(bookId, f, from, amount, note, pk, at, tset) {   // at: lúc chuyển (mặc định bây giờ; #72 đổi khoản tự ghi thành chuyển quỹ → lúc giao dịch)
  const m = { id: newId(), from: from === 'save' ? 'save' : 'spend', amount: r2(Number(amount) || 0), note: String(note || '').slice(0, 100), at: at && ISO_AT.test(String(at)) ? String(at) : new Date().toISOString(), ...(pk ? { pk: String(pk).slice(0, 40) } : {}), ...(tset ? { tset: true } : {}) };
  if (!(m.amount > 0)) throw new Error('Số tiền không hợp lệ');
  return updateDoc(bookRef(bookId), { 'funds.moves': arrayUnion(m) }).then(() => m);
}

/* ---------------- Sổ tiết kiệm (#62) ---------------- */
const cleanPocket = p => ({ id: String(p.id).slice(0, 40), name: String(p.name || 'Sổ tiết kiệm').trim().slice(0, 40), kind: p.kind === 'term' ? 'term' : 'daily',
  since: String(p.since || new Date().toISOString()), bal: r2(Number(p.bal) || 0), rates: sortRates(p.rates).slice(-20).map(x => ({ at: String(x.at), r: Math.round((Number(x.r) || 0) * 10000) / 10000 })),
  ...(p.kind === 'term' ? { start: String(p.start || '').slice(0, 10), termM: Math.max(1, Math.min(120, Math.round(Number(p.termM) || 1))) } : {}),
  src: p.src === 'spend' ? 'spend' : 'have', ...(p.closed ? { closed: String(p.closed) } : {}) });
/** Mở sổ: { name, kind, rate, bal, start, termM, src }. src 'spend' → trừ Tiền chi tiêu (ghi 1 lần chuyển quỹ "mở sổ"). */
export function openPocket(bookId, f, x) {
  const at = new Date().toISOString(), r = Math.round((Number(x.rate) || 0) * 10000) / 10000;
  if (!(Number(x.bal) > 0)) throw new Error('Nhập số tiền gửi');
  if (!(r >= 0 && r <= 100)) throw new Error('Lãi suất không hợp lệ');
  const p = cleanPocket({ ...x, id: 'p' + newId(), since: at, rates: [{ at, r }] });
  const up = { 'funds.pockets': [...(f.pockets || []), p] };
  if (p.src === 'spend') up['funds.moves'] = arrayUnion({ id: newId(), from: 'spend', pk: p.id, open: true, amount: p.bal, note: 'Mở sổ ' + p.name, at });
  return updateDoc(bookRef(bookId), up).then(() => p);
}
/** Sửa tên / lãi suất (lãi suất mới: sổ hằng ngày tính từ ngày đổi, sổ kỳ hạn từ kỳ sau). id '' = sổ chung. */
export function editPocket(bookId, f, id, { name, rate }) {
  const at = new Date().toISOString(), up = {};
  const r = rate == null || rate === '' ? null : Math.round((Number(rate) || 0) * 10000) / 10000;
  if (r != null && !(r >= 0 && r <= 100)) throw new Error('Lãi suất không hợp lệ');
  if (!id) { if (name != null) up['funds.mainName'] = String(name).trim().slice(0, 40) || 'Tiết kiệm chung'; if (r != null) up['funds.rates'] = arrayUnion({ at, r }); }
  else up['funds.pockets'] = (f.pockets || []).map(p => p.id !== id ? p : cleanPocket({ ...p, ...(name != null ? { name } : {}), rates: r != null ? [...(p.rates || []), { at, r }] : p.rates }));
  return updateDoc(bookRef(bookId), up);
}
/** Rút hết & đóng sổ: got = số thực nhận về Tiền chi tiêu, sv = số đang có trong sổ (chênh lệch = lãi trước hạn / phí). */
export function closePocket(bookId, f, id, got, sv) {
  const at = new Date().toISOString(), p = (f.pockets || []).find(x => x.id === id);
  if (!p || p.closed) throw new Error('Không thấy sổ này');
  if (!(Number(got) >= 0)) throw new Error('Số tiền nhận về không hợp lệ');
  return updateDoc(bookRef(bookId), {
    'funds.pockets': (f.pockets || []).map(x => x.id !== id ? x : { ...x, closed: at }),
    'funds.moves': arrayUnion({ id: newId(), from: 'save', pk: id, close: true, amount: r2(Number(got) || 0), sv: r2(Number(sv) || 0), note: 'Đóng sổ ' + p.name, at })
  });
}

/**
 * Gộp sổ (#67): chuyển tiền sổ src sang sổ lãi hằng ngày dst ('' = sổ chung), không tính thu / chi.
 * src là sổ thêm → đóng sổ đó (như "Rút & đóng sổ", got = số chuyển sang, sv = số trong sổ) rồi bỏ got vào dst;
 * src là sổ chung → rút got khỏi sổ chung rồi bỏ vào dst (sổ chung vẫn còn). Hai lần chuyển cùng lúc → Tiền chi tiêu không đổi.
 */
export function mergePocket(bookId, f, src, dst, got, sv) {
  const at = new Date().toISOString(), ps = f.pockets || [];
  const nm = id => id ? ((ps.find(x => x.id === id) || {}).name || 'Sổ tiết kiệm') : (f.mainName || 'Tiết kiệm chung');
  const s = src ? ps.find(x => x.id === src) : null, d = dst ? ps.find(x => x.id === dst) : null;
  if (src === dst) throw new Error('Chọn sổ khác để gộp vào');
  if (src && (!s || s.closed)) throw new Error('Không thấy sổ này');
  if (dst && (!d || d.closed || d.kind === 'term')) throw new Error('Chỉ gộp vào được sổ lãi hằng ngày đang mở');
  const v = r2(Number(got) || 0);
  if (!(v >= 0) || (!src && !(v > 0))) throw new Error('Số tiền chuyển sang không hợp lệ');
  const note = 'Gộp ' + nm(src) + ' vào ' + nm(dst), mg = dst || 'main';
  const mv = [src ? { id: newId(), from: 'save', pk: src, close: true, amount: v, sv: r2(Number(sv) || 0), note, at, mg }
    : { id: newId(), from: 'save', amount: v, note, at, mg }];
  if (v > 0) mv.push({ id: newId(), from: 'spend', amount: v, note, at, mg: src || 'main', ...(dst ? { pk: dst } : {}) });
  const upd = { 'funds.moves': arrayUnion(...mv) };
  if (src) upd['funds.pockets'] = ps.map(x => x.id !== src ? x : { ...x, closed: at });
  return updateDoc(bookRef(bookId), upd);
}

/** #72 Chỉnh số dư 1 sổ tiết kiệm (id '' = sổ chung) về đúng số thật `real` (đang là `cur` trong app): ghi 1 lần "chỉnh"
 *  với số chênh (có dấu) — chỉ đổi số trong sổ đó, không tính thu / chi, Tiền chi tiêu và các sổ khác giữ nguyên. */
export function adjPocket(bookId, f, id, real, cur) {
  const p = pocketsOf(f).find(x => x.id === (id || ''));
  if (!p || p.closed) throw new Error('Không thấy sổ này');
  if (!(Number(real) >= 0)) throw new Error('Số tiền không hợp lệ');
  const d = r2(Number(real) - (Number(cur) || 0));
  if (!d) throw new Error('Số dư sổ đã đúng, không cần chỉnh');
  const m = { id: newId(), adj: true, amount: d, real: r2(Number(real)), note: 'Chỉnh số dư ' + p.name + ' ' + (d > 0 ? '+' : '−') + Math.abs(d).toLocaleString('vi-VN'), at: new Date().toISOString(), ...(p.id ? { pk: p.id } : {}) };
  return updateDoc(bookRef(bookId), { 'funds.moves': arrayUnion(m) }).then(() => m);
}
/** #72 Số dư mới nhất của từng tài khoản ngân hàng theo tin nhắn (khoản app tự ghi có bankBal): [{ bank, acct, bal, at }]. */
export function bankBalances(rows) {
  const by = new Map();
  for (const r of rows || []) {
    if (!r || !r.auto || r.bankBal == null || !isFinite(Number(r.bankBal)) || !ISO_AT.test(String(r.at || ''))) continue;
    const k = String(r.bank || '') + '|' + String(r.acct || ''), o = by.get(k);
    if (!o || String(r.at) > o.at || (String(r.at) === o.at && String(r.id || '') > o.id)) by.set(k, { bank: String(r.bank || ''), acct: String(r.acct || ''), bal: r2(Number(r.bankBal)), at: String(r.at), id: String(r.id || '') });
  }
  return [...by.values()].sort((a, b) => b.at.localeCompare(a.at)).map(({ id, ...x }) => x);
}
/** #72 Lãi tiết kiệm nhận trong khoảng ngày [from, to] (yyyy-mm-dd, giờ điện thoại; bỏ trống = không giới hạn): cả lãi trước lần chốt lại (hist). */
export function interestIn(f, now, from, to) {
  const evs = [...((now && now.ev) || []), ...histOf(f, now).filter(m => m.from === 'interest')];
  let v = 0;
  for (const e of evs) { const d = dayOf(e.at); if (!d || (from && d < from) || (to && d > to)) continue; v += Number(e.amount) || 0; }
  return r2(v);
}

/** #73 Mọi lần cộng lãi (mới nhất trước): từ lúc chốt số dư (now.ev) + trước lần chốt lại (f.hist). Mỗi lần:
 *  { at, date (ngày nhận, giờ điện thoại), amount, pk, name (sổ), b0 (số trong sổ trước), b1 (sau), day (lãi của ngày — sổ lãi hằng ngày) | pf/pt (kỳ — sổ kỳ hạn) }. */
export function intEvents(f, now) {
  const names = new Map();
  for (const p of pocketsOf(f || {})) names.set(p.id, p.name);
  for (const p of (now && now.pockets) || []) names.set(p.id, p.name);
  const nm = id => names.get(String(id || '')) || (id ? 'Sổ đã đóng' : (f && f.mainName) || 'Tiết kiệm chung');
  const out = [];
  for (const e of (now && now.ev) || []) out.push({ ...e, date: dayOf(e.at), name: nm(e.pk) });
  for (const m of histOf(f, now)) if (m.from === 'interest') out.push({ at: m.at, amount: Number(m.amount) || 0, date: dayOf(m.at), pk: m.pk || '', name: m.b0 != null ? nm(m.pk) : '', ...(m.b0 != null ? { b0: m.b0, b1: m.b1 } : {}), ...(m.day ? { day: m.day } : {}), ...(m.pt ? { pf: m.pf, pt: m.pt } : {}) });
  return out.filter(e => e.date && e.amount > 0).sort((a, b) => String(b.at).localeCompare(String(a.at)) || String(a.name).localeCompare(String(b.name)));
}

/* ---------------- Xu hướng (tuần/tháng/quý/năm) — cùng cách tính với Code.gs ---------------- */
const pad = x => ('0' + x).slice(-2);
const ymd = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const utc = s => { const m = s.split('-').map(Number); return Date.UTC(m[0], m[1] - 1, m[2]); };
export function buckets(unit, n, end) {
  const t = utc(end), d = new Date(t), y = d.getUTCFullYear(), mo = d.getUTCMonth(), out = [];
  for (let i = n - 1; i >= 0; i--) {
    let a, b, label;
    if (unit === 'day') {
      a = t - i * 864e5; b = a;
      const da = new Date(a); label = pad(da.getUTCDate()) + '/' + pad(da.getUTCMonth() + 1);
    } else if (unit === 'week') {
      const dow = (d.getUTCDay() + 6) % 7;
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
    // byCat: số tiền từng danh mục trong kỳ, tách theo chi/thu (dùng cho xu hướng theo nhóm và theo danh mục)
    // who: cùng các số đó tách theo người ghi (lọc xu hướng theo người không phải tải lại)
    out.push({ label, from: ymd(a), to: ymd(b), thu: 0, chi: 0, count: 0, byCat: { chi: {}, thu: {} }, who: {} });
  }
  return out;
}
function addWho(b, r, ty, c, v) {
  const w = String(r.who || ''), p = b.who[w] || (b.who[w] = { thu: 0, chi: 0, count: 0, byCat: { chi: {}, thu: {} } });
  p[ty] += v; p.count++; p.byCat[ty][c] = (p.byCat[ty][c] || 0) + v;
}
export function bucketize(rows, unit, n, end, cat) {
  const bs = buckets(unit, n, end);
  for (const r of rows) {
    if (cat && r.cat !== cat) continue;
    const ty = r.type === 'thu' ? 'thu' : 'chi', v = Number(r.amount) || 0, c = String(r.cat || 'Khác');
    for (const b of bs) if (r.date >= b.from && r.date <= b.to) { b[ty] += v; b.count++; b.byCat[ty][c] = (b.byCat[ty][c] || 0) + v; addWho(b, r, ty, c, v); break; }
  }
  return bs;
}
/** Xu hướng trong khoảng tự chọn [from, to]: các kỳ phủ khoảng đó (tối đa 120 kỳ — quá thì lấy 120 kỳ gần `to` nhất),
 *  kỳ đầu/cuối cắt theo đúng từ ngày/đến ngày, chỉ cộng khoản có ngày nằm trong khoảng. */
export function rangeBuckets(rows, unit, from, to) {
  if (from > to) [from, to] = [to, from];
  const bs = buckets(unit, 120, to).filter(b => b.to >= from);
  for (const b of bs) { if (b.from < from) b.from = from; if (b.to > to) b.to = to; }
  for (const r of rows || []) {
    if (!(r.date >= from && r.date <= to)) continue;
    const ty = r.type === 'thu' ? 'thu' : 'chi', v = Number(r.amount) || 0, c = String(r.cat || 'Khác');
    for (const b of bs) if (r.date >= b.from && r.date <= b.to) { b[ty] += v; b.count++; b.byCat[ty][c] = (b.byCat[ty][c] || 0) + v; addWho(b, r, ty, c, v); break; }
  }
  return bs;
}
export async function seriesRange(bookId, unit, from, to) {
  if (!['day', 'week', 'month', 'quarter', 'year'].includes(unit)) unit = 'month';
  if (from > to) [from, to] = [to, from];
  const all = buckets(unit, 120, to).filter(b => b.to >= from);
  const truncated = all.length > 0 && all[0].from > from;
  const rows = await rangeTx(bookId, truncated ? all[0].from : from, to);
  return { series: rangeBuckets(rows, unit, truncated ? all[0].from : from, to), truncated };
}
export async function series(bookId, unit, n, end, cat) {
  if (!['day', 'week', 'month', 'quarter', 'year'].includes(unit)) unit = 'month';
  n = Math.max(2, Math.min(n || ({ day: 30, week: 12, month: 12, quarter: 8, year: 5 })[unit], 60));
  const bs = buckets(unit, n, end);
  const rows = await rangeTx(bookId, bs[0].from, bs[bs.length - 1].to);
  return bucketize(rows, unit, n, end, cat);
}
