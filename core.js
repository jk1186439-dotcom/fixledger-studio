'use strict';
/* 修单台 FixLedger core — pure logic, no DOM. Money in cents. */
const STATUSES=['intake','quoted','repairing','waiting','ready','done','cancelled'];
const STATUS_LABEL={intake:'待检测',quoted:'待客户确认',repairing:'维修中',waiting:'等配件',ready:'待取机',done:'已交付',cancelled:'已取消'};
const ACTIVE=['intake','quoted','repairing','waiting','ready'];
const NEXT={intake:['quoted','cancelled'],quoted:['repairing','cancelled'],repairing:['waiting','ready','cancelled'],waiting:['repairing','ready','cancelled'],ready:['done','repairing'],done:[],cancelled:['intake']};
function clampInt(v,min,max){v=Math.round(Number(v)||0);return Math.min(max,Math.max(min,v));}
function yuanToCents(s){if(s==null||s==='')return 0;const n=Number(String(s).replace(/[¥￥,\s]/g,''));if(!isFinite(n))return NaN;return Math.round(n*100);}
function fmt(cents){const neg=cents<0;const a=Math.abs(Math.round(cents));return (neg?'-':'')+'¥'+Math.floor(a/100).toLocaleString('en-US')+'.'+String(a%100).padStart(2,'0');}
function checkDigit(base5){let s=0;for(let i=0;i<5;i++)s+=Number(base5[i])*(i+2);return String(s%10);}
function pickupCode(seq){const base=String(10000+(Math.abs(Math.round(seq))%90000));return base+checkDigit(base);}
function verifyCode(code){code=String(code||'').trim();return /^\d{6}$/.test(code)&&checkDigit(code.slice(0,5))===code[5];}
function dayMs(d){const t=new Date(d);return Date.UTC(t.getFullYear(),t.getMonth(),t.getDate());}
function daysBetween(a,b){return Math.round((dayMs(b)-dayMs(a))/86400000);}
function addDays(dateStr,n){const t=new Date(dateStr);t.setDate(t.getDate()+n);return t.toISOString().slice(0,10);}
function sanitizeTicket(t){
  t=t||{};
  return {
    id:String(t.id||'').slice(0,40),
    code:verifyCode(t.code)?String(t.code):pickupCode(Date.now()%90000),
    customer:String(t.customer||'').trim().slice(0,30),
    phone:String(t.phone||'').replace(/[^\d+\- ]/g,'').slice(0,20),
    device:String(t.device||'').trim().slice(0,40),
    serial:String(t.serial||'').trim().slice(0,40),
    issue:String(t.issue||'').trim().slice(0,200),
    accessories:String(t.accessories||'').trim().slice(0,80),
    appearance:String(t.appearance||'').trim().slice(0,120),
    status:STATUSES.includes(t.status)?t.status:'intake',
    quote:clampInt(t.quote,0,100000000),
    approved:t.approved==null?null:clampInt(t.approved,0,100000000),
    actual:clampInt(t.actual,0,100000000),
    partsCost:clampInt(t.partsCost,0,100000000),
    deposit:clampInt(t.deposit,0,100000000),
    paid:clampInt(t.paid,0,100000000),
    warrantyDays:clampInt(t.warrantyDays==null?90:t.warrantyDays,0,3650),
    createdAt:String(t.createdAt||new Date().toISOString().slice(0,10)).slice(0,10),
    dueAt:String(t.dueAt||'').slice(0,10),
    readyAt:String(t.readyAt||'').slice(0,10),
    deliveredAt:String(t.deliveredAt||'').slice(0,10),
    note:String(t.note||'').trim().slice(0,200)
  };
}
function validateTicket(t){
  const e=[];
  if(!t.customer)e.push('客户称呼必填');
  if(!t.device)e.push('设备必填');
  if(!t.issue)e.push('故障描述必填');
  if(t.phone&&t.phone.replace(/\D/g,'').length<4)e.push('电话位数太少');
  if(t.deposit>t.quote&&t.quote>0)e.push('押金大于报价，请确认');
  if(t.dueAt&&t.dueAt<t.createdAt)e.push('承诺日期早于收机日期');
  return e;
}
/* Quote guard: actual exceeding approved by >10% AND >¥20 needs re-approval. */
function quoteGuard(t){
  if(t.approved==null)return {needs:false,over:0,reason:t.actual>0?'尚未记录客户确认价':''};
  const over=t.actual-t.approved;
  const needs=over>2000&&over>t.approved*0.10;
  return {needs,over:Math.max(over,0),reason:needs?'实收比确认价高 '+fmt(over)+'，需客户重新确认后才能通知取机':''};
}
function totals(t){
  const received=t.deposit+t.paid;
  return {received,due:Math.max(t.actual-received,0),refund:Math.max(received-t.actual,0),
    margin:t.actual-t.partsCost,marginRate:t.actual>0?(t.actual-t.partsCost)/t.actual:null};
}
function canTransition(t,to){
  if(!NEXT[t.status]||!NEXT[t.status].includes(to))return {ok:false,reason:'状态不能从「'+STATUS_LABEL[t.status]+'」直接变为「'+STATUS_LABEL[to]+'」'};
  if(to==='ready'){
    if(t.actual<=0)return {ok:false,reason:'先填写实际收费再通知取机'};
    const g=quoteGuard(t);if(g.needs)return {ok:false,reason:g.reason};
    if(t.approved==null)return {ok:false,reason:'先记录客户确认价（点「客户已确认」）再通知取机'};
  }
  if(to==='repairing'&&t.status==='quoted'&&t.approved==null)return {ok:false,reason:'客户确认报价后才能开修'};
  return {ok:true,reason:''};
}
function warranty(t,today){
  if(!t.deliveredAt||t.warrantyDays<=0)return null;
  const end=addDays(t.deliveredAt,t.warrantyDays);
  return {end,left:daysBetween(today,end)};
}
function alerts(t,today){
  const out=[];
  if(ACTIVE.includes(t.status)&&t.dueAt&&daysBetween(t.dueAt,today)>0)out.push({level:'bad',text:'已超承诺日期 '+daysBetween(t.dueAt,today)+' 天'});
  if(t.status==='ready'&&t.readyAt&&daysBetween(t.readyAt,today)>=7)out.push({level:'warn',text:'修好已 '+daysBetween(t.readyAt,today)+' 天未取，建议催取'});
  if(t.status==='waiting'&&daysBetween(t.createdAt,today)>=5)out.push({level:'warn',text:'等配件已 '+daysBetween(t.createdAt,today)+' 天'});
  const g=quoteGuard(t);if(g.needs&&t.status!=='done'&&t.status!=='cancelled')out.push({level:'bad',text:g.reason});
  const w=warranty(t,today);if(w&&w.left>=0&&w.left<=7)out.push({level:'warn',text:'保修还剩 '+w.left+' 天（至 '+w.end+'）'});
  return out;
}
function stats(tickets,today){
  const month=today.slice(0,7);
  const s={counts:{},active:0,readyDue:0,todayRevenue:0,monthRevenue:0,monthMargin:0,monthDone:0,overdue:0,staleReady:0,avgTicket:null,marginRate:null};
  STATUSES.forEach(k=>s.counts[k]=0);
  tickets.forEach(t=>{
    s.counts[t.status]++;
    if(ACTIVE.includes(t.status))s.active++;
    if(t.status==='ready')s.readyDue+=totals(t).due;
    if(t.status==='done'&&t.deliveredAt===today)s.todayRevenue+=t.actual;
    if(t.status==='done'&&t.deliveredAt.slice(0,7)===month){s.monthRevenue+=t.actual;s.monthMargin+=t.actual-t.partsCost;s.monthDone++;}
    if(ACTIVE.includes(t.status)&&t.dueAt&&t.dueAt<today)s.overdue++;
    if(t.status==='ready'&&t.readyAt&&daysBetween(t.readyAt,today)>=7)s.staleReady++;
  });
  if(s.monthDone)s.avgTicket=Math.round(s.monthRevenue/s.monthDone);
  if(s.monthRevenue>0)s.marginRate=s.monthMargin/s.monthRevenue;
  return s;
}
function matches(t,q){
  q=String(q||'').trim().toLowerCase();if(!q)return true;
  return [t.customer,t.phone,t.device,t.serial,t.issue,t.code].join(' ').toLowerCase().includes(q);
}
function parsePaste(text,today){
  const drafts=[],errors=[];
  String(text||'').split(/\r?\n/).forEach((line,i)=>{
    if(!line.trim())return;
    const p=line.split(/\t|,/).map(x=>x.trim());
    if(p.length<4){errors.push('第'+(i+1)+'行列数不足（客户,电话,设备,故障[,报价,押金]）');return;}
    const quote=yuanToCents(p[4]),deposit=yuanToCents(p[5]);
    if(isNaN(quote)||isNaN(deposit)){errors.push('第'+(i+1)+'行金额无法识别');return;}
    drafts.push(sanitizeTicket({customer:p[0],phone:p[1],device:p[2],issue:p[3],quote,deposit,createdAt:today,status:quote>0?'quoted':'intake'}));
  });
  return {drafts,errors};
}
function csvCell(v){let s=String(v==null?'':v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function toCSV(tickets){
  const head=['取机码','客户','电话','设备','序列号','故障','状态','报价(元)','确认价(元)','实收(元)','配件成本(元)','押金(元)','已付(元)','待收(元)','收机日','承诺日','交付日','保修天数'];
  const rows=tickets.map(t=>[t.code,t.customer,t.phone,t.device,t.serial,t.issue,STATUS_LABEL[t.status],
    (t.quote/100).toFixed(2),t.approved==null?'':(t.approved/100).toFixed(2),(t.actual/100).toFixed(2),(t.partsCost/100).toFixed(2),
    (t.deposit/100).toFixed(2),(t.paid/100).toFixed(2),(totals(t).due/100).toFixed(2),t.createdAt,t.dueAt,t.deliveredAt,t.warrantyDays]);
  return '\ufeff'+[head].concat(rows).map(r=>r.map(csvCell).join(',')).join('\r\n');
}
function msgQuote(shop,t){return '【'+shop+'】'+t.customer+'您好，您的'+t.device+'检测结果：'+t.issue+'。维修报价 '+fmt(t.quote)+'，确认维修请回复「确认」，不修可凭取机码 '+t.code+' 取回（检测费以店内公示为准）。';}
function msgReady(shop,t){const d=totals(t);return '【'+shop+'】'+t.customer+'您好，您的'+t.device+'已修好，实收 '+fmt(t.actual)+(d.due>0?'，到店还需支付 '+fmt(d.due):'，费用已结清')+'。取机码 '+t.code+'，请凭码取机，保修 '+t.warrantyDays+' 天。';}
function msgWarranty(shop,t){const w=warranty(t,new Date().toISOString().slice(0,10));return '【'+shop+'】'+t.customer+'您好，'+t.device+'本次维修保修至 '+(w?w.end:'—')+'（'+t.warrantyDays+' 天），保修期内同故障免费复检，请保留取机码 '+t.code+'。';}
const FixCore={STATUSES,STATUS_LABEL,ACTIVE,NEXT,clampInt,yuanToCents,fmt,pickupCode,verifyCode,daysBetween,addDays,sanitizeTicket,validateTicket,quoteGuard,totals,canTransition,warranty,alerts,stats,matches,parsePaste,csvCell,toCSV,msgQuote,msgReady,msgWarranty};
if(typeof module!=='undefined'&&module.exports)module.exports=FixCore;
