const {makeSS,load}=require('./harness');
const ss=makeSS(),G=load(ss);let pass=0,fail=0;
const ok=(c,m)=>{if(c){pass++;console.log('  ✓ '+m)}else{fail++;console.log('  ✗ '+m)}};
const api=p=>JSON.parse(G.doGet({parameter:{p:JSON.stringify(p)}}).text);
const D=ss.sheets.CHI_TIEU;
// Mô phỏng công thức CHECK/DASHBOARD: SUMPRODUCT(ISNUMBER(A)*(B="Chi")*(A trong tháng), E)
const sumMonth=(type,y,m)=>{let t=0;for(let r=2;r<=10000;r++){const a=D.get(r,1),b=D.get(r,2),e=D.get(r,5);if(a instanceof Date&&b===type){const d=new Date(a.getTime()+7*3600e3);if(d.getUTCFullYear()===y&&d.getUTCMonth()+1===m&&typeof e==='number')t+=e}}return t};
const check7=()=>{let bad=0;for(let r=2;r<=10000;r++){const a=D.get(r,1),b=D.get(r,2),c=D.get(r,3),e=D.get(r,5);if([a,b,c,e].some(x=>x!=='')&&(!(a instanceof Date)||(b!=='Thu'&&b!=='Chi')||typeof e!=='number'))bad++}return bad};
const instr=()=>[1,2,3,4,5,6,7,8,9,10,11].map(r=>D.get(r,9)).join('|');
const before=instr();

console.log('1. setup');G.setup();
const key=ss.sheets.APP_CAI_DAT.get(2,2);ok(/^[A-Z0-9]{6}$/.test(key),'tạo mã gia đình '+key);
ok(D.get(1,8)==='Người'&&D.get(1,26)==='Mã dòng (app)','thêm cột H "Người" và Z "Mã dòng"');
ok(String(D.get(2,26)).startsWith('t'),'gán mã cho dòng nhập tay có sẵn (Cơm trưa 17/09)');
ok(ss.sheets.APP_CAI_DAT.get(6,1)==='Ăn uống','tab APP_CAI_DAT liệt kê nhóm chi từ DANH_MUC');

console.log('2. ping / sai mã');
ok(api({action:'ping',key:'SAI'}).error==='Sai mã gia đình','từ chối sai mã');
const pg=api({action:'ping',key:key.toLowerCase()});
ok(pg.ok&&pg.catsOut.length===12&&pg.catsOut.includes('Điện nước'),'đọc 12 nhóm chi từ DANH_MUC');
ok(pg.catsIn.join()==='Lương,Thưởng,Trading,Kinh doanh,Đầu tư,Khác','đọc nhóm thu');
ok(pg.methods.includes('Ví điện tử'),'đọc phương thức');

console.log('3. list tháng 9 (dữ liệu có sẵn)');
let l=api({action:'list',key,month:'2026-09'});
ok(l.rows.length===1&&l.rows[0].amount===40000&&l.rows[0].date==='2026-09-17'&&l.rows[0].method==='Ví điện tử','thấy dòng Cơm trưa 40.000 ngày 17/09');

console.log('4. thêm khoản chi + thu từ app');
const a1=api({action:'add',key,row:{id:'tA',type:'chi',amount:45000,cat:'Ăn uống',note:'ăn trưa',who:'Con',method:'Tiền mặt',date:'2026-12-02'}});
const a2=api({action:'add',key,row:{id:'tB',type:'thu',amount:15000000,cat:'Lương',note:'',who:'Bố',method:'Ngân hàng',date:'2026-12-01'}});
ok(a1.ok&&a2.ok,'ghi thành công');
ok(D.get(3,1) instanceof Date&&D.get(3,2)==='Chi'&&D.get(3,5)===45000&&D.get(3,8)==='Con'&&D.get(3,26)==='tA','dòng 3: ngày là kiểu ngày thật, số tiền là số, Người ở cột H');
ok(D.get(4,4)==='Lương','nội dung trống → ghi tên nhóm');
ok(sumMonth('Chi',2026,12)===45000&&sumMonth('Thu',2026,12)===15000000,'công thức kiểu DASHBOARD tính đúng tháng 12');
ok(sumMonth('Chi',2026,9)===40000,'tháng 9 không bị ảnh hưởng');
ok(check7()===0,'CHECK 7 (dòng thiếu/sai) = 0');
l=api({action:'list',key,month:'2026-12'});ok(l.rows.length===2,'list tháng 12 trả 2 dòng');

console.log('5. sửa');
D.set(3,7,'ghi chú tự gõ');
api({action:'update',key,row:{id:'tA',type:'chi',amount:50000,cat:'Ăn uống',note:'ăn trưa + nước',who:'Con',method:'Tiền mặt',date:'2026-12-02'}});
ok(D.get(3,5)===50000&&D.get(3,7)==='ghi chú tự gõ','sửa đúng dòng, giữ Ghi chú tự gõ');
ok(D.get(5,1)==='','không sinh dòng mới khi sửa');

console.log('6. xoá + lấp chỗ trống');
ok(api({action:'delete',key,id:'tA'}).deleted===true,'xoá dòng tA');
ok(D.get(3,1)===''&&D.get(3,26)==='','dòng 3 đã trống (không xoá dòng)');
api({action:'add',key,row:{id:'tC',type:'chi',amount:200000,cat:'Đi lại',note:'xăng',who:'Mẹ',method:'Tiền mặt',date:'2026-12-02'}});
ok(D.get(3,26)==='tC','khoản mới lấp vào dòng trống');
ok(instr()===before,'phần hướng dẫn cột I không bị xô lệch');
ok(check7()===0,'CHECK 7 vẫn = 0');

console.log('7. ghi lặp lại cùng mã (mất mạng gửi lại) không nhân đôi');
api({action:'add',key,row:{id:'tC',type:'chi',amount:200000,cat:'Đi lại',note:'xăng',who:'Mẹ',method:'Tiền mặt',date:'2026-12-02'}});
ok(api({action:'list',key,month:'2026-12'}).rows.filter(r=>r.id==='tC').length===1,'chỉ có 1 dòng tC');

console.log('8. dòng nhập tay trên Sheet');
D.set(6,1,new Date('2026-12-03T00:00:00+07:00'));D.set(6,2,'Chi');D.set(6,3,'Mua sắm');D.set(6,4,'áo');D.set(6,5,300000);D.set(6,6,'Thẻ tín dụng');
l=api({action:'list',key,month:'2026-12'});const man=l.rows.find(r=>r.note==='áo');
ok(man&&man.id&&D.get(6,26)===man.id,'dòng nhập tay được gán mã → app sửa/xoá được');

console.log('9. cài đặt');
api({action:'saveSettings',key,members:['Mẹ','Bố','Bin'],budgets:{'Ăn uống':3000000,'Đi lại':800000}});
const st=api({action:'settings',key});
ok(st.members.join()==='Mẹ,Bố,Bin'&&st.budgets['Ăn uống']===3000000&&st.budgets['Đi lại']===800000,'lưu thành viên + ngân sách');

console.log('10. lỗi đầu vào');
ok(api({action:'add',key,row:{type:'chi',amount:0}}).ok===false,'từ chối số tiền 0');
ok(api({action:'xyz',key}).ok===false,'từ chối lệnh lạ');

console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi`);process.exit(fail?1:0);
