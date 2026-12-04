// Kiểm tra luật bảo mật Firestore trên trình giả lập (chạy: npm run test:rules)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'demo-sochitieu',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 }
});
let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + ' — ' + (e && e.message || e)); }
}
const A = env.authenticatedContext('uidA').firestore();
const B = env.authenticatedContext('uidB').firestore();
const C = env.authenticatedContext('uidC').firestore();
const anon = env.unauthenticatedContext().firestore();
const tx = (o = {}) => ({ type: 'chi', amount: 45000, cat: 'Ăn uống', note: 'ăn trưa', who: 'Mẹ', method: 'Tiền mặt', date: '2026-12-02', month: '2026-12', by: 'x', at: 'x', updatedAt: 'x', ...o });

async function createBook(db, uid, id, code) {
  const b = db.batch();
  b.set(db.doc('books/' + id), { name: 'Sổ nhà', type: 'group', ownerUid: uid, inviteCode: code, catsOut: [], catsIn: [], methods: [], budgets: {}, extraPeople: [], sheet: null });
  b.set(db.doc(`books/${id}/members/${uid}`), { name: 'Chủ', role: 'owner' });
  b.set(db.doc('invites/' + code), { bookId: id, bookName: 'Sổ nhà', createdBy: uid });
  b.set(db.doc('users/' + uid), { bookIds: [id], activeBookId: id });
  return b.commit();
}

console.log('1. Tạo sổ');
await t('A tạo sổ + tự là chủ + mã mời trong 1 lần ghi', () => assertSucceeds(createBook(A, 'uidA', 'b1', 'CODE2345')));
await t('không đăng nhập thì không tạo được sổ', () => assertFails(anon.doc('books/bx').set({ name: 'x', ownerUid: 'uidA' })));
await t('không tạo sổ đứng tên người khác', () => assertFails(B.doc('books/bx').set({ name: 'x', ownerUid: 'uidA' })));
await t('không tự làm chủ sổ của người khác', () => assertFails(B.doc('books/b1/members/uidB').set({ name: 'B', role: 'owner' })));

console.log('2. Người lạ');
await t('người lạ không đọc được sổ', () => assertFails(B.doc('books/b1').get()));
await t('người lạ không đọc được khoản chi', () => assertFails(B.collection('books/b1/tx').get()));
await t('người lạ không ghi được khoản chi', () => assertFails(B.doc('books/b1/tx/t1').set(tx())));
await t('người lạ không xem được danh sách thành viên', () => assertFails(B.collection('books/b1/members').get()));
await t('không liệt kê được danh sách mã mời', () => assertFails(B.collection('invites').get()));
await t('không xem được hồ sơ người khác', () => assertFails(B.doc('users/uidA').get()));

console.log('3. Tham gia bằng mã mời');
await t('tra đúng một mã mời thì được', () => assertSucceeds(B.doc('invites/CODE2345').get()));
await t('sai mã thì không vào được sổ', () => assertFails(B.doc('books/b1/members/uidB').set({ name: 'B', role: 'member', code: 'SAIMA999' })));
await t('không đưa mã thì không vào được', () => assertFails(B.doc('books/b1/members/uidB').set({ name: 'B', role: 'member' })));
await t('không thêm người khác vào sổ thay họ', () => assertFails(B.doc('books/b1/members/uidC').set({ name: 'C', role: 'member', code: 'CODE2345' })));
await t('đúng mã thì vào được sổ', () => assertSucceeds(B.doc('books/b1/members/uidB').set({ name: 'B', role: 'member', code: 'CODE2345' })));
await t('thành viên đọc được sổ', () => assertSucceeds(B.doc('books/b1').get()));
await t('thành viên không tự nâng quyền thành chủ', () => assertFails(B.doc('books/b1/members/uidB').update({ role: 'owner' })));
await t('thành viên đổi được tên hiển thị của mình', () => assertSucceeds(B.doc('books/b1/members/uidB').update({ name: 'Bố' })));
await t('thành viên không chiếm quyền chủ sổ', () => assertFails(B.doc('books/b1').update({ ownerUid: 'uidB' })));
await t('thành viên sổ nhóm không tự gắn file Google Sheet chung', () => assertFails(B.doc('books/b1').update({ gsheet: { id: 'X', ownerUid: 'uidB' } })));
await t('thành viên vẫn sửa được danh mục của sổ', () => assertSucceeds(B.doc('books/b1').update({ catsOut: ['Ăn uống', 'Học phí'] })));
await t('chủ sổ gắn được file Google Sheet chung', () => assertSucceeds(A.doc('books/b1').update({ gsheet: { id: 'SS1', ownerUid: 'uidA' } })));
await t('thành viên đổi danh mục không làm mất file chung', () => assertSucceeds(B.doc('books/b1').update({ catsIn: ['Lương'] })));
await t('thành viên không gỡ file chung của chủ sổ', () => assertFails(B.doc('books/b1').update({ gsheet: null })));

console.log('4. Khoản thu chi');
await t('thành viên ghi khoản chi', () => assertSucceeds(B.doc('books/b1/tx/t1').set(tx())));
await t('chủ sổ thấy khoản chi của thành viên', async () => { const s = await assertSucceeds(A.doc('books/b1/tx/t1').get()); if (s.data().amount !== 45000) throw new Error('sai số'); });
await t('số tiền 0 bị từ chối', () => assertFails(A.doc('books/b1/tx/t2').set(tx({ amount: 0 }))));
await t('số tiền dạng chữ bị từ chối', () => assertFails(A.doc('books/b1/tx/t2').set(tx({ amount: '45000' }))));
await t('loại không phải thu/chi bị từ chối', () => assertFails(A.doc('books/b1/tx/t2').set(tx({ type: 'vay' }))));
await t('ngày sai định dạng bị từ chối', () => assertFails(A.doc('books/b1/tx/t2').set(tx({ date: '02/12/2026' }))));
await t('tháng không khớp ngày bị từ chối', () => assertFails(A.doc('books/b1/tx/t2').set(tx({ month: '2026-11' }))));
await t('ghi chú quá dài bị từ chối', () => assertFails(A.doc('books/b1/tx/t2').set(tx({ note: 'x'.repeat(301) }))));
await t('khoản thu hợp lệ', () => assertSucceeds(A.doc('books/b1/tx/t3').set(tx({ type: 'thu', cat: 'Lương', amount: 15000000 }))));
await t('thành viên xoá được khoản', () => assertSucceeds(B.doc('books/b1/tx/t3').delete()));

console.log('5. Đổi mã mời, mời ra, rời sổ');
await t('đổi mã mời (sổ + mã mới + xoá mã cũ cùng lúc)', async () => {
  const b = A.batch();
  b.update(A.doc('books/b1'), { inviteCode: 'NEWC6789' });
  b.set(A.doc('invites/NEWC6789'), { bookId: 'b1', bookName: 'Sổ nhà', createdBy: 'uidA' });
  b.delete(A.doc('invites/CODE2345'));
  await assertSucceeds(b.commit());
});
await t('mã cũ không còn vào được', () => assertFails(C.doc('books/b1/members/uidC').set({ name: 'C', role: 'member', code: 'CODE2345' })));
await t('người lạ không tạo mã mời giả cho sổ', () => assertFails(C.doc('invites/FAKE2345').set({ bookId: 'b1', bookName: 'x', createdBy: 'uidC' })));
await t('mã mới vào được', () => assertSucceeds(C.doc('books/b1/members/uidC').set({ name: 'C', role: 'member', code: 'NEWC6789' })));
await t('thành viên thường không mời người khác ra', () => assertFails(B.doc('books/b1/members/uidC').delete()));
await t('chủ sổ mời thành viên ra', () => assertSucceeds(A.doc('books/b1/members/uidC').delete()));
await t('bị mời ra thì không đọc được nữa', () => assertFails(C.collection('books/b1/tx').get()));
await t('thành viên tự rời sổ', () => assertSucceeds(B.doc('books/b1/members/uidB').delete()));
await t('rời sổ rồi thì không ghi được nữa', () => assertFails(B.doc('books/b1/tx/t9').set(tx())));
await t('thành viên thường không xoá được sổ', async () => {
  await C.doc('books/b1/members/uidC').set({ name: 'C', role: 'member', code: 'NEWC6789' });
  await assertFails(C.doc('books/b1').delete());
});
await t('hồ sơ của mình: đọc/ghi được', () => assertSucceeds(B.doc('users/uidB').set({ bookIds: [], activeBookId: '' })));

await env.cleanup();
console.log(`\nLUẬT BẢO MẬT: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
