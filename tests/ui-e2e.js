// Kiểm tra trọn đường: giao diện app (WebView) → cầu nối giả lập → Code.gs thật → bản sao file Sheet
const {chromium}=require('playwright');const {makeSS,load}=require('./harness');
(async()=>{
 const ss=makeSS(),G=load(ss);G.setup();const key=ss.sheets.APP_CAI_DAT.get(2,2);
 const api=p=>JSON.parse(G.doGet({parameter:{p:JSON.stringify({...p,key})}}).text);
 // dữ liệu mẫu 14 tháng
 const cats=['Ăn uống','Điện nước','Đi lại','Mua sắm','Gia đình'];let k=0;
 for(let m=0;m<14;m++){const y=2025+Math.floor((10+m)/12),mo=(10+m)%12+1;
  api({action:'add',row:{id:'L'+m,type:'thu',amount:18000000+(m%3)*1000000,cat:'Lương',who:'Bố',method:'Ngân hàng',date:`${y}-${String(mo).padStart(2,'0')}-05`}});
  for(let j=0;j<6;j++)api({action:'add',row:{id:'C'+(k++),type:'chi',amount:(300+((m*7+j*13)%9)*150)*1000,cat:cats[j%5],who:['Mẹ','Bố','Con'][j%3],method:'Tiền mặt',date:`${y}-${String(mo).padStart(2,'0')}-${String(3+j*4).padStart(2,'0')}`}})}
 const b=await chromium.launch();const pg=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
 const errs=[];pg.on('pageerror',e=>errs.push(e.message));
 await pg.exposeFunction('__server',p=>JSON.stringify(api(JSON.parse(p))));
 await pg.addInitScript(k=>{let cfg={url:'https://script.google.com/macros/s/x/exec',key:k,name:'Mẹ',notify:false,presets:[],queue:0,method:'Tiền mặt'};
  window.Android={getConfig:()=>JSON.stringify(cfg),setConfig:s=>Object.assign(cfg,JSON.parse(s)),setNotify:()=>{},
   call:(p,id)=>window.__server(p).then(r=>window.__cb(id,r)),add:(r,id)=>window.__server(JSON.stringify({action:'add',row:JSON.parse(r)})).then(x=>window.__cb(id,x)),flush:(a,id)=>window.__cb(id,'{"ok":true,"left":0}')}},key);
 await pg.goto('file://'+__dirname+'/../app/src/main/assets/index.html');await pg.waitForTimeout(800);
 const out={};
 for(const u of ['week','month','quarter','year']){await pg.click(`.seg2 [data-u=${u}]`);await pg.waitForTimeout(400);
  out[u]={pts:await pg.$$eval('#trSvg polyline',e=>e.length),tip:await pg.textContent('#tipLbl'),chi:await pg.textContent('#tipChi'),sum:await pg.textContent('#trSum')};
  const el=await pg.$('#trend');await el.screenshot({path:`/tmp/trend-${u}.png`})}
 // chạm vào điểm thứ 3 của biểu đồ theo tháng
 await pg.click('.seg2 [data-u=month]');await pg.waitForTimeout(300);
 const box=await (await pg.$('#chart')).boundingBox();await pg.mouse.click(box.x+46+(box.width-58)*2/11,box.y+100);await pg.waitForTimeout(200);
 out.tap={tip:await pg.textContent('#tipLbl'),chi:await pg.textContent('#tipChi'),cmp:await pg.textContent('#tipCmp')};
 const s=api({action:'series',unit:'month',n:12,end:new Date().toISOString().slice(0,10)}).series;
 out.expectTap=s[2];
 // tắt đường Thu → chỉ còn 1 đường
 await pg.click('#lgThu');out.onlyChi=await pg.$$eval('#trSvg polyline',e=>e.length);await pg.click('#lgThu');
 // lọc nhóm → chỉ vẽ đường Chi, ẩn nút Thu
 await pg.selectOption('#trCat','Đi lại');await pg.waitForTimeout(300);out.filter=await pg.textContent('#trSum');
 out.filterLines=await pg.$$eval('#trSvg polyline',e=>e.length);out.thuHidden=await pg.$eval('#lgThu',e=>e.hidden);
 await (await pg.$('#trend')).screenshot({path:'/tmp/trend-filter.png'});
 console.log(JSON.stringify(out,null,1));console.log('errors',errs);
 let fail=errs.length;
 if(out.week.pts!==2||out.month.pts!==2||out.quarter.pts!==2||out.year.pts!==2)fail++;
 if(out.tap.chi.replace(/\D/g,'')!==String(out.expectTap.chi))fail++;
 if(out.onlyChi!==1)fail++;
 if(out.filterLines!==1||!out.thuHidden)fail++;
 console.log(fail?'UI_FAIL':'UI_OK');await b.close();process.exit(fail?1:0)})();
