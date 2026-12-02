// Giả lập Google Apps Script đủ để chạy Code.gs trên dữ liệu thật của file QUẢN LÝ CHI TIÊU
const fs=require('fs'),vm=require('vm');
const raw=JSON.parse(fs.readFileSync(__dirname+'/sheets.json','utf8'));
const TZ='Asia/Ho_Chi_Minh';let ss_sep=';';  // file tiếng Việt: chỉ nhận ;

function colNum(s){let n=0;for(const ch of s)n=n*26+ch.charCodeAt(0)-64;return n}
class Sheet{constructor(name,rows){this.name=name;this.cols=26;this.rows=1000;this.d=[];(rows||[]).forEach((r,i)=>r.forEach((v,j)=>{if(v!==null&&v!==undefined)this.set(i+1,j+1,typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?new Date(v+'+07:00'):v)}))}
 set(r,c,v){(this.d[r]=this.d[r]||[])[c]=v}
 get(r,c){return (this.d[r]&&this.d[r][c]!==undefined&&this.d[r][c]!==null)?this.d[r][c]:''}
 getName(){return this.name}
 getLastRow(){let l=0;this.d.forEach((row,i)=>{if(row&&row.some(v=>v!==''&&v!==undefined&&v!==null))l=i});return l}
 getMaxColumns(){return this.cols} insertColumnsAfter(a,n){this.cols+=n}
 getMaxRows(){return this.rows} insertRowsAfter(a,n){if(a!==this.rows)throw new Error('mock: chỉ hỗ trợ thêm ở cuối');this.rows+=n}
 setColumnWidth(){} setFrozenRows(){}
 appendRow(vals){const r=this.getLastRow()+1;vals.forEach((v,j)=>this.set(r,j+1,v))}
 getRange(a,b,c,d){if(typeof a==='string'){const m=a.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);const r1=+m[2],c1=colNum(m[1]),r2=m[4]?+m[4]:r1,c2=m[3]?colNum(m[3]):c1;return new Range(this,r1,c1,r2-r1+1,c2-c1+1)}
  if(c<1||(d!==undefined&&d<1))throw new Error('Số dòng/cột của range phải ≥ 1 (r='+a+',c='+b+',nr='+c+',nc='+d+')');
  if(b+(d||1)-1>this.cols)throw new Error('Vượt số cột của sheet');if(a+(c||1)-1>this.rows)throw new Error('Vượt số dòng của sheet ('+(a+(c||1)-1)+'>'+this.rows+')');return new Range(this,a,b,c||1,d||1)}
}
const fmtDate=d=>{const p=n=>String(n).padStart(2,'0');const x=new Date(d.getTime()+7*3600e3);return {y:x.getUTCFullYear(),M:p(x.getUTCMonth()+1),d:p(x.getUTCDate()),H:p(x.getUTCHours()),m:p(x.getUTCMinutes()),s:p(x.getUTCSeconds())}};
class Range{constructor(s,r,c,nr,nc){Object.assign(this,{s,r,c,nr,nc})}
 _each(f){const o=[];for(let i=0;i<this.nr;i++){const row=[];for(let j=0;j<this.nc;j++)row.push(f(this.r+i,this.c+j));o.push(row)}return o}
 getValues(){return this._each((r,c)=>this.s.get(r,c))}
 getDisplayValues(){return this._each((r,c)=>{const v=this.s.get(r,c);if(v==='=IF(1,2,3)')return ss_sep===','?'2':'#ERROR!';if(v instanceof Date){const f=fmtDate(v);return f.d+'/'+f.M+'/'+f.y}return String(v)})}
 getValue(){return this.s.get(this.r,this.c)} getDisplayValue(){return this.getDisplayValues()[0][0]}
 setValues(v){if(v.length!==this.nr||v.some(r=>r.length!==this.nc))throw new Error('setValues: kích thước không khớp '+v.length+'x'+v[0].length+' vs '+this.nr+'x'+this.nc);v.forEach((row,i)=>row.forEach((x,j)=>this.s.set(this.r+i,this.c+j,x)));return this}
 setValue(v){this.s.set(this.r,this.c,v);return this}
 setFormula(f){this.s.set(this.r,this.c,f);return this}
 setFormulas(f){if(f.length!==this.nr||f.some(r=>r.length!==this.nc))throw new Error('setFormulas: kích thước không khớp');f.forEach((row,i)=>row.forEach((x,j)=>{if(x)this.s.set(this.r+i,this.c+j,x)}));return this}
 clearContent(){this._each((r,c)=>this.s.set(r,c,''));return this}
 createTextFinder(t){const self=this;let exact=false;return{matchEntireCell(b){exact=b;return this},findNext(){for(let i=0;i<self.nr;i++)for(let j=0;j<self.nc;j++){const v=String(self.s.get(self.r+i,self.c+j));if(exact?v===t:v.includes(t))return{getRow:()=>self.r+i}}return null}}}
};
['setNumberFormat','setFontColor','setFontSize','setFontWeight','setBackground'].forEach(m=>Range.prototype[m]=function(){return this});
function makeSS(){const sheets={};for(const k in raw)sheets[k]=new Sheet(k,raw[k]);
 const o={sheets,tz:'America/Los_Angeles',getSheetByName:n=>sheets[n]||null,insertSheet:n=>sheets[n]=new Sheet(n,[]),getSheets:()=>Object.values(sheets)};o.getSpreadsheetTimeZone=()=>o.tz;o.setSpreadsheetTimeZone=t=>{o.tz=t};return o}
function load(ss){
 const ctx={console,JSON,Math,Date,String,Number,Object,Array,RegExp,Error,isNaN,
  SpreadsheetApp:{flush(){},getActive:()=>ss,getUi:()=>{throw new Error('no ui')}},
  Logger:{log:()=>{}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({setMimeType(){return {text:t}}})},
  Utilities:{formatDate(d,tz,f){const x=fmtDate(d);return f.replace('yyyy',x.y).replace('MM',x.M).replace('dd',x.d).replace('HH',x.H).replace('mm',x.m).replace('ss',x.s)},
   parseDate(s,tz,f){const m=s.match(/^(\d{4})-(\d\d)-(\d\d)$/);if(!m)throw new Error('parseDate');return new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00+07:00`)}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(process.argv[2],'utf8'),ctx);return ctx}
module.exports={makeSS,load,setSep:s=>{ss_sep=s}};
