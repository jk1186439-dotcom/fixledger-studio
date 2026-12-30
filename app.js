'use strict';
const C=FixCore,$=id=>document.getElementById(id);
const KEY='fixledger-v1',SHOP='修单台';
let tickets=[],filter='active',editId=null,seq=1000;
const today=()=>new Date().toISOString().slice(0,10);
function save(){try{localStorage.setItem(KEY,JSON.stringify({tickets,seq}));}catch(e){toast('本机存储已满，请先备份 JSON');}}
function load(){try{const d=JSON.parse(localStorage.getItem(KEY)||'null');if(d){tickets=(d.tickets||[]).map(C.sanitizeTicket);seq=d.seq||1000;}}catch(e){tickets=[];}}
function toast(m){const t=$('toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function copyText(s,msg){try{await navigator.clipboard.writeText(s);toast(msg||'已复制');}catch(e){prompt('复制下面内容：',s);}}
function download(name,content,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}

function renderStats(){
  const s=C.stats(tickets,today());
  const cells=[[s.active,'在修工单'],[s.counts.ready,'待取机'],[C.fmt(s.readyDue),'待取待收'],[C.fmt(s.todayRevenue),'今日交付额'],
    [C.fmt(s.monthRevenue),'本月交付额'],[s.avgTicket==null?'—':C.fmt(s.avgTicket),'本月客单价'],
    [s.marginRate==null?'—':Math.round(s.marginRate*100)+'%','本月毛利率'],[s.overdue,'超承诺单']];
  $('statsGrid').innerHTML=cells.map(c=>'<div class="stat"><b>'+esc(c[0])+'</b><span>'+esc(c[1])+'</span></div>').join('');
  const hints=[];
  if(s.overdue)hints.push('⚠ '+s.overdue+' 单已超承诺日期，先给客户一个交代');
  if(s.staleReady)hints.push('⚠ '+s.staleReady+' 单修好超 7 天未取，建议催取');
  $('alertHint').textContent=hints.join('；');
}
function renderFilters(){
  const opts=[['active','进行中'],['all','全部']].concat(C.STATUSES.map(k=>[k,C.STATUS_LABEL[k]]));
  $('filterSeg').innerHTML=opts.map(o=>'<button type="button" data-f="'+o[0]+'" class="'+(filter===o[0]?'active':'')+'">'+o[1]+'</button>').join('');
}
function visible(){
  const q=$('searchInput').value;
  return tickets.filter(t=>(filter==='all'||(filter==='active'?C.ACTIVE.includes(t.status):t.status===filter))&&C.matches(t,q))
    .slice().sort((a,b)=>(a.dueAt||'9999')<(b.dueAt||'9999')?-1:1);
}
function cardHTML(t){
  const tt=C.totals(t),al=C.alerts(t,today()),w=C.warranty(t,today());
  const nexts=(C.NEXT[t.status]||[]).map(k=>'<button class="mini" data-act="go" data-to="'+k+'" data-id="'+t.id+'">→ '+C.STATUS_LABEL[k]+'</button>').join('');
  return '<article class="card stub"><div class="card-head"><b>'+esc(t.customer)+'</b><span class="badge st-'+t.status+'">'+C.STATUS_LABEL[t.status]+'</span></div>'
    +'<p class="dev">'+esc(t.device)+(t.serial?' · '+esc(t.serial):'')+'</p><p class="issue">'+esc(t.issue)+'</p>'
    +(t.accessories?'<p class="meta">配件：'+esc(t.accessories)+'</p>':'')+(t.appearance?'<p class="meta">外观：'+esc(t.appearance)+'</p>':'')
    +'<div class="money"><span>报价 '+C.fmt(t.quote)+'</span><span>确认 '+(t.approved==null?'未确认':C.fmt(t.approved))+'</span><span>实收 '+C.fmt(t.actual)+'</span>'
    +'<span class="'+(tt.due>0?'due':'ok')+'">'+(tt.due>0?'待收 '+C.fmt(tt.due):tt.refund>0?'应退 '+C.fmt(tt.refund):'已结清')+'</span></div>'
    +'<p class="meta">收机 '+t.createdAt+(t.dueAt?' · 承诺 '+t.dueAt:'')+(w?' · 保修至 '+w.end+'（剩 '+w.left+' 天）':'')+'</p>'
    +al.map(a=>'<p class="alert '+a.level+'">'+esc(a.text)+'</p>').join('')
    +'<div class="code-row"><span class="code">取机码 '+t.code+'</span>'
    +'<button class="mini" data-act="approve" data-id="'+t.id+'">客户已确认报价</button>'
    +'<button class="mini" data-act="pay" data-id="'+t.id+'">记一笔收款</button></div>'
    +'<div class="row wrap gap actions">'+nexts
    +'<button class="mini ghost" data-act="msgQuote" data-id="'+t.id+'">复制报价话术</button>'
    +'<button class="mini ghost" data-act="msgReady" data-id="'+t.id+'">复制取机话术</button>'
    +'<button class="mini ghost" data-act="edit" data-id="'+t.id+'">编辑</button>'
    +'<button class="mini ghost danger" data-act="del" data-id="'+t.id+'">删除</button></div></article>';
}
function render(){
  renderStats();renderFilters();
  const list=visible();
  $('cards').innerHTML=list.map(cardHTML).join('');
  $('emptyHint').textContent=list.length?'':'没有符合的工单。登记第一单，或点「载入虚构示例」看看效果。';
}
function formTicket(){
  const g=id=>$(id).value.trim();
  const cents=id=>{const v=C.yuanToCents(g(id));return isNaN(v)?0:v;};
  return C.sanitizeTicket({customer:g('fCustomer'),phone:g('fPhone'),device:g('fDevice'),serial:g('fSerial'),issue:g('fIssue'),
    accessories:g('fAccessories'),appearance:g('fAppearance'),quote:cents('fQuote'),actual:cents('fActual'),partsCost:cents('fParts'),
    deposit:cents('fDeposit'),paid:cents('fPaid'),dueAt:g('fDue'),warrantyDays:Number(g('fWarranty'))||0,createdAt:today()});
}
$('ticketForm').addEventListener('submit',e=>{
  e.preventDefault();
  const draft=formTicket(),errs=C.validateTicket(draft);
  if(errs.length){$('formStatus').textContent=errs.join('；');return;}
  if(editId){
    const i=tickets.findIndex(t=>t.id===editId);
    if(i>=0){const old=tickets[i];tickets[i]=Object.assign({},old,draft,{id:old.id,code:old.code,status:old.status,approved:old.approved,createdAt:old.createdAt,readyAt:old.readyAt,deliveredAt:old.deliveredAt});}
    toast('工单已更新');editId=null;$('formTitle').textContent='收机登记';$('saveBtn').textContent='登记工单';$('cancelEditBtn').hidden=true;
  }else{
    draft.id='t'+Date.now().toString(36)+Math.floor(Math.random()*999);
    draft.code=C.pickupCode(++seq);
    draft.status=draft.quote>0?'quoted':'intake';
    tickets.unshift(draft);
    toast('已登记，取机码 '+draft.code+'（请写在工单/贴纸上）');
  }
  $('formStatus').textContent='';e.target.reset();$('fWarranty').value=90;$('fBackup').checked=false;
  save();render();
});
$('cancelEditBtn').addEventListener('click',()=>{editId=null;$('ticketForm').reset();$('fWarranty').value=90;$('formTitle').textContent='收机登记';$('saveBtn').textContent='登记工单';$('cancelEditBtn').hidden=true;});
$('cards').addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]');if(!b)return;
  const t=tickets.find(x=>x.id===b.dataset.id);if(!t)return;
  const act=b.dataset.act;
  if(act==='go'){
    const to=b.dataset.to,chk=C.canTransition(t,to);
    if(!chk.ok){toast(chk.reason);return;}
    if(to==='done'){
      const code=prompt('交付确认：请输入客户出示的取机码（6 位）');
      if(code==null)return;
      if(!C.verifyCode(code)||code.trim()!==t.code){toast('取机码不对，已拦下交付——核对后再试');return;}
      t.deliveredAt=today();
    }
    if(to==='ready')t.readyAt=today();
    t.status=to;save();render();toast('已变为「'+C.STATUS_LABEL[to]+'」');
  }else if(act==='approve'){
    const base=t.actual>0?t.actual:t.quote;
    const v=prompt('客户确认的金额 ¥（默认 '+(base/100)+'）',String(base/100));
    if(v==null)return;const c=C.yuanToCents(v);
    if(isNaN(c)||c<0){toast('金额无法识别');return;}
    t.approved=c;if(t.status==='intake')t.status='quoted';save();render();toast('已记录确认价 '+C.fmt(c));
  }else if(act==='pay'){
    const v=prompt('本次收款 ¥');if(v==null)return;const c=C.yuanToCents(v);
    if(isNaN(c)||c<=0){toast('金额无法识别');return;}
    t.paid+=c;save();render();toast('已记收款 '+C.fmt(c)+'，待收 '+C.fmt(C.totals(t).due));
  }else if(act==='msgQuote'){copyText(C.msgQuote(SHOP,t),'报价话术已复制，发给客户确认');}
  else if(act==='msgReady'){copyText(C.msgReady(SHOP,t),'取机话术已复制');}
  else if(act==='edit'){
    editId=t.id;$('formTitle').textContent='编辑工单（取机码 '+t.code+'）';$('saveBtn').textContent='保存修改';$('cancelEditBtn').hidden=false;
    const set=(id,v)=>$(id).value=v;
    set('fCustomer',t.customer);set('fPhone',t.phone);set('fDevice',t.device);set('fSerial',t.serial);set('fIssue',t.issue);
    set('fAccessories',t.accessories);set('fAppearance',t.appearance);
    set('fQuote',t.quote/100||'');set('fActual',t.actual/100||'');set('fParts',t.partsCost/100||'');
    set('fDeposit',t.deposit/100||'');set('fPaid',t.paid/100||'');set('fDue',t.dueAt);set('fWarranty',t.warrantyDays);
    window.scrollTo({top:0,behavior:'smooth'});
  }else if(act==='del'){
    if(confirm('删除 '+t.customer+' 的工单？此操作不可恢复（建议先备份 JSON）。')){tickets=tickets.filter(x=>x.id!==t.id);save();render();toast('已删除');}
  }
});
$('filterSeg').addEventListener('click',e=>{const b=e.target.closest('button[data-f]');if(b){filter=b.dataset.f;render();}});
$('searchInput').addEventListener('input',render);
$('sampleBtn').addEventListener('click',()=>{
  if(tickets.length&&!confirm('示例会加到现有工单前面，继续？'))return;
  const d=n=>C.addDays(today(),n);
  const mk=(o)=>{const t=C.sanitizeTicket(o);t.id='s'+Math.random().toString(36).slice(2,9);t.code=C.pickupCode(++seq);return t;};
  tickets=[
    mk({customer:'张先生（示例）',phone:'13800000001',device:'安卓手机',issue:'外屏碎裂，触摸正常',accessories:'手机壳',appearance:'边框磕碰已拍照',quote:29900,approved:29900,actual:29900,partsCost:14000,deposit:10000,status:'ready',createdAt:d(-2),dueAt:d(0),readyAt:d(-1),warrantyDays:90}),
    mk({customer:'李女士（示例）',phone:'13800000002',device:'笔记本电脑',issue:'进水不开机，待检测主板',quote:0,status:'intake',createdAt:d(-1),dueAt:d(-1),warrantyDays:30}),
    mk({customer:'王同学（示例）',phone:'13800000003',device:'平板',issue:'电池鼓包，更换电池',quote:19900,approved:19900,actual:25900,partsCost:9000,status:'repairing',createdAt:d(-3),dueAt:d(1),warrantyDays:180})
  ].concat(tickets);
  save();render();toast('虚构示例已载入（含一单超确认价被守卫拦下的演示）');
});
$('pasteBtn').addEventListener('click',()=>{
  const r=C.parsePaste($('pasteBox').value,today());
  r.drafts.forEach(t=>{t.id='t'+Date.now().toString(36)+Math.floor(Math.random()*99999);t.code=C.pickupCode(++seq);});
  tickets=r.drafts.concat(tickets);save();render();
  $('ioStatus').textContent='导入 '+r.drafts.length+' 单'+(r.errors.length?'；未导入：'+r.errors.join('；'):'');
});
$('csvBtn').addEventListener('click',()=>download('fixledger-'+today()+'.csv',C.toCSV(tickets),'text/csv'));
$('jsonBtn').addEventListener('click',()=>download('fixledger-backup-'+today()+'.json',JSON.stringify({tickets,seq},null,2),'application/json'));
$('importInput').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;
  f.text().then(txt=>{try{const d=JSON.parse(txt);const arr=Array.isArray(d)?d:d.tickets;
    if(!Array.isArray(arr))throw new Error('bad');
    tickets=arr.map(C.sanitizeTicket);seq=d.seq||seq;save();render();toast('备份已导入 '+tickets.length+' 单');
  }catch(err){toast('备份文件无法识别，未改动现有数据');}});
  e.target.value='';
});
$('printBtn').addEventListener('click',()=>window.print());
$('themeBtn').addEventListener('click',()=>{
  const h=document.documentElement,dark=h.dataset.theme==='dark';
  h.dataset.theme=dark?'light':'dark';
  try{localStorage.setItem('fixledger-theme',h.dataset.theme);}catch(e){}
});
(function init(){
  try{const th=localStorage.getItem('fixledger-theme');
    document.documentElement.dataset.theme=th||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');}catch(e){}
  load();render();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
