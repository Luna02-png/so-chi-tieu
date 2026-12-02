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
ok(D.getMaxRows()>=10000,'CHI_TIEU được mở rộng từ 1.000 lên 10.000 dòng (khớp công thức A2:A10000)');
ok(ss.getSpreadsheetTimeZone()==='Asia/Ho_Chi_Minh','đổi múi giờ file sang giờ Việt Nam');

const TNs=ss.sheets.THEO_NGUOI;
ok(!!TNs,'setup tạo tab THEO_NGUOI');
ok(TNs&&String(TNs.get(7,2)).includes(';",");1;1)'),'file tiếng Việt → tự dùng dấu ;');
ok(TNs&&TNs.get(1,26)==='','ô dò Z1 được dọn sạch');
ok(TNs&&String(TNs.get(7,2)).includes('APP_CAI_DAT!$B$3')&&/[,;]12\)\)/.test(String(TNs.get(18,2))),'12 dòng người đọc từ APP_CAI_DAT!B3');
const gSemi=G.theoNguoiGrid_(';'),gComma=G.theoNguoiGrid_(',');
const bal=f=>{let d=0,q=false;for(const ch of f){if(ch==='"')q=!q;else if(!q){if(ch==='(')d++;if(ch===')')d--;if(d<0)return false}}return d===0&&!q};
const allF=gSemi.flat().filter(x=>String(x).startsWith('='));
ok(gSemi.length===57&&gSemi.every(r=>r.length===15),'bảng 57 dòng × 15 cột (B..P)');
ok(allF.length>350&&allF.every(bal),'tất cả '+allF.length+' công thức cân ngoặc');
ok(!gSemi.flat().some(x=>String(x).includes('~')),'không sót ký hiệu ~');
ok(gSemi.flat().filter(x=>String(x).startsWith('=')).every(f=>!/[^"],[^"]/.test(f.replace(/"[^"]*"/g,'""'))),'bản tiếng Việt chỉ dùng ; làm dấu phân cách');
ok(gComma.flat().every((x,i)=>x===String(gSemi.flat()[i]).replace(/;/g,',')),'bản Apps Script giống hệt, chỉ đổi ; thành ,');
ok(gComma.flat().filter(x=>String(x).startsWith('=')).every(f=>!f.replace(/"[^"]*"/g,'""').includes(';')),'bản Apps Script không còn dấu ;');
ok(gSemi[24][1].includes(',1)')===false&&gSemi[24][13]==='(Chưa ghi tên)'&&gSemi[24][14]==='Tổng nhóm','hàng tiêu đề mục 2: 12 người + Chưa ghi tên + Tổng nhóm');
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
ok(!!ss.sheets.THEO_NGUOI,'lưu cài đặt vẫn giữ tab THEO_NGUOI');
ok(st.members.join()==='Mẹ,Bố,Bin'&&st.budgets['Ăn uống']===3000000&&st.budgets['Đi lại']===800000,'lưu thành viên + ngân sách');

console.log('10. lỗi đầu vào');
ok(api({action:'add',key,row:{type:'chi',amount:0}}).ok===false,'từ chối số tiền 0');
ok(api({action:'xyz',key}).ok===false,'từ chối lệnh lạ');

console.log('11. biểu đồ xu hướng');
api({action:'add',key,row:{id:'tQ3',type:'chi',amount:100000,cat:'Ăn uống',note:'test',who:'Mẹ',method:'Tiền mặt',date:'2026-07-15'}});
api({action:'add',key,row:{id:'tY25',type:'chi',amount:70000,cat:'Ăn uống',note:'test',who:'Mẹ',method:'Tiền mặt',date:'2025-12-31'}});
let sr=api({action:'series',key,unit:'month',n:12,end:'2026-12-02'}).series;
ok(sr.length===12&&sr[11].label==='T12/26'&&sr[0].label==='T1/26','12 tháng, từ T1/26 đến T12/26');
ok(sr[11].chi===200000+300000&&sr[11].thu===15000000,'tháng 12: chi 500k (xăng+áo), thu 15tr');
ok(sr[8].chi===40000&&sr[6].chi===100000,'tháng 9 = 40k, tháng 7 = 100k');
const totalChi=sr.reduce((a,b)=>a+b.chi,0);ok(totalChi===sumMonth('Chi',2026,12)+sumMonth('Chi',2026,9)+sumMonth('Chi',2026,7),'tổng chi khớp công thức kiểu DASHBOARD');
sr=api({action:'series',key,unit:'quarter',n:8,end:'2026-12-02'}).series;
ok(sr[7].label==='Q4/26'&&sr[7].chi===500000&&sr[6].label==='Q3/26'&&sr[6].chi===140000&&sr[3].label==='Q4/25'&&sr[3].chi===70000,'theo quý: Q4/26=500k, Q3/26=140k, Q4/25=70k');
sr=api({action:'series',key,unit:'year',n:5,end:'2026-12-02'}).series;
ok(sr[4].label==='2026'&&sr[4].chi===640000&&sr[3].chi===70000,'theo năm: 2026=640k, 2025=70k');
sr=api({action:'series',key,unit:'week',n:12,end:'2026-12-02'}).series;
ok(sr[11].from==='2026-11-30'&&sr[11].to==='2026-12-06'&&sr[11].chi===500000,'tuần (thứ 2→CN) 30/11–06/12 = 500k');
ok(sr[10].from==='2026-11-23'&&sr[10].chi===0,'tuần trước = 0');
sr=api({action:'series',key,unit:'month',n:12,end:'2026-12-02',cat:'Đi lại'}).series;
ok(sr[11].chi===200000,'lọc nhóm Đi lại: tháng 12 = 200k');
sr=api({action:'series',key,unit:'month',n:3,end:'2026-01-20'}).series;
ok(sr.map(b=>b.label).join()==='T11/25,T12/25,T1/26'&&sr[1].chi===70000,'qua năm: T11/25, T12/25, T1/26');
ok(api({action:'series',key,unit:'bậy'}).series.length===12,'đơn vị lạ → mặc định 12 tháng');

console.log('12. đẩy nhiều khoản một lần (bulk)');
const bk=api({action:'bulk',key,rows:[{id:'K1',type:'chi',amount:11000,cat:'Ăn uống',who:'Mẹ',method:'Tiền mặt',date:'2026-10-01'},{id:'K2',type:'thu',amount:22000,cat:'Lương',who:'Bố',method:'Ngân hàng',date:'2026-10-02'},{id:'K1',type:'chi',amount:12000,cat:'Ăn uống',who:'Mẹ',method:'Tiền mặt',date:'2026-10-01'},{id:'Kx',type:'chi',amount:0,date:'2026-10-03'}]});
ok(bk.ok&&bk.count===3,'ghi 3 khoản hợp lệ, bỏ qua khoản 0đ');
const oct=api({action:'list',key,month:'2026-10'}).rows;
ok(oct.length===2&&oct.find(r=>r.id==='K1').amount===12000,'cùng mã thì cập nhật, không nhân đôi');
console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi`);process.exit(fail?1:0);
