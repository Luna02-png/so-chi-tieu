// Kiểm tra: "Gửi cài đặt cho người nhà" → người nhận "Dán thông tin cài đặt" → kết nối → chọn tên → vào app
const {chromium}=require('playwright');const {makeSS,load}=require('./harness');
const URL_='https://script.google.com/macros/s/AKfycbwEXAMPLExyzABCDEF123456/exec';
(async()=>{
 const ss=makeSS(),G=load(ss);G.setup();const key=ss.sheets.APP_CAI_DAT.get(2,2);
 const api=p=>JSON.parse(G.doGet({parameter:{p:JSON.stringify(p)}}).text);
 const b=await chromium.launch();let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++};
 const page=async(cfg,clip)=>{const pg=await b.newPage({viewport:{width:390,height:844}});const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.exposeFunction('__server',p=>{const o=JSON.parse(p);if(o._url&&o._url!==URL_)return JSON.stringify({ok:false,error:'link sai'});delete o._url;return JSON.stringify(api(o))});
  await pg.exposeFunction('__shared',t=>{pg._shared=t});
  await pg.addInitScript(([cfg,clip])=>{window.__clip=clip;window.Android={getConfig:()=>JSON.stringify(cfg),setConfig:s=>Object.assign(cfg,JSON.parse(s)),setNotify:()=>{},
   readClipboard:()=>window.__clip,share:t=>window.__shared(t),
   call:(p,id)=>window.__server(p).then(r=>window.__cb(id,r)),add:(r,id)=>window.__server(JSON.stringify({action:'add',row:JSON.parse(r)})).then(x=>window.__cb(id,x)),flush:(a,id)=>window.__cb(id,'{"ok":true,"left":0}')};window.__cfg=cfg},[cfg,clip]);
  await pg.goto('file://'+__dirname+'/../app/src/main/assets/index.html');await pg.waitForTimeout(500);pg._errs=errs;return pg};

 console.log('A. máy người cài: gửi cài đặt');
 const A=await page({url:URL_,key,name:'Mẹ',notify:false,presets:[],queue:0},'');
 await A.click('#shareSetup');await A.waitForTimeout(200);const msg=A._shared||'';
 ok(msg.includes(URL_)&&msg.includes('Mã gia đình: '+key),'tin nhắn chia sẻ có link máy chủ và mã');

 console.log('B. máy người nhận: dán tin nhắn');
 const B=await page({url:'',key:'',name:'',notify:false,presets:[],queue:0},msg);
 ok(await B.isVisible('#setup'),'mở app lần đầu hiện màn hình kết nối');
 await B.click('#sPaste');await B.waitForTimeout(500);
 ok(await B.inputValue('#sUrl')===URL_&&await B.inputValue('#sKey')===key,'tự điền link + mã từ tin nhắn');
 ok(await B.isVisible('#sWho'),'tự kết nối, hiện "Bạn là ai"');
 await B.click('#sMembers [data-m="Bố"]');await B.click('#sDone');await B.waitForTimeout(600);
 ok(await B.isVisible('#app')&&(await B.textContent('#hello'))==='Chào Bố','vào app, chào "Bố"');
 const cfgB=await B.evaluate(()=>window.__cfg);ok(cfgB.url===URL_&&cfgB.key===key&&cfgB.name==='Bố','app lưu cấu hình, lần sau vào thẳng');
 await B.screenshot({path:'/tmp/setup-done.png'});

 console.log('C. các kiểu tin nhắn khác');
 const cases=[[`${key} ${URL_}`,true,'mã đứng trước link (kiểu bạn hay gõ)'],[`link: ${URL_}\nmã: ${key.toLowerCase()}`,true,'mã chữ thường'],
  [`Máy chủ:\n${URL_}\nMã gia đình:${key}\nGửi lúc 15:09`,true,'xuống dòng, có giờ phía sau'],[URL_,false,'chỉ có link, thiếu mã → báo lỗi dễ hiểu'],['',false,'bộ nhớ tạm trống → hướng dẫn sao chép']];
 for(const [t,good,name] of cases){const P=await page({url:'',key:'',name:'',notify:false,presets:[],queue:0},t);await P.click('#sPaste');await P.waitForTimeout(400);
  if(good)ok(await P.inputValue('#sKey')===key&&await P.isVisible('#sWho'),name);
  else ok(await P.isVisible('#sErr')&&!(await P.isVisible('#sWho')),name+': "'+(await P.textContent('#sErr')).slice(0,60)+'…"');
  fail+=P._errs.length;await P.close()}
 console.log('D. dán thẳng cả tin nhắn vào ô link');
 const Q=await page({url:'',key:'',name:'',notify:false,presets:[],queue:0},'');
 await Q.fill('#sUrl',msg);await Q.waitForTimeout(100);ok(await Q.inputValue('#sUrl')===URL_&&await Q.inputValue('#sKey')===key,'ô link tự tách link và mã');
 console.log('E. bản app có sẵn sổ gia đình (không cần dán)');
 const F=await page({url:URL_,key,name:'',notify:false,presets:[],queue:0},'');await F.waitForTimeout(500);
 ok(await F.isHidden('#sManual')&&await F.isVisible('#sWho'),'mở app là hiện ngay "Bạn là ai", không có ô dán/nhập');
 await F.click('#sMembers [data-m="Con"]');await F.click('#sDone');await F.waitForTimeout(500);
 ok((await F.textContent('#hello'))==='Chào Con','chọn tên xong vào thẳng app');
 await F.screenshot({path:'/tmp/preset-pick.png'});fail+=F._errs.length;
 const Fx=await page({url:'https://script.google.com/macros/s/SAI/exec',key,name:'',notify:false,presets:[],queue:0},'');await Fx.waitForTimeout(500);
 ok(await Fx.isVisible('#sErr')&&await Fx.isVisible('#sGo'),'không kết nối được (mất mạng) → báo lỗi + hiện nút Kết nối để thử lại');fail+=Fx._errs.length;
 fail+=A._errs.length+B._errs.length;console.log(fail?'SETUP_FAIL':'SETUP_OK');await b.close();process.exit(fail?1:0)})();
