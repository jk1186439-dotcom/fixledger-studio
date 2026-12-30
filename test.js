'use strict';
const C=require('./core.js');
let n=0,fail=0;
function eq(a,b,m){n++;if(a!==b){fail++;console.log('FAIL',m,a,'!==',b);}}
function ok(v,m){n++;if(!v){fail++;console.log('FAIL',m);}}
// money
eq(C.yuanToCents('¥1,299.5'),129950,'yuan parse');eq(C.yuanToCents(''),0,'empty');ok(isNaN(C.yuanToCents('abc')),'nan');
eq(C.fmt(129950),'¥1,299.50','fmt');eq(C.fmt(-500),'-¥5.00','fmt neg');eq(C.fmt(0),'¥0.00','fmt0');
// pickup code checksum
for(let i=0;i<5000;i++){const c=C.pickupCode(i*37+11);ok(C.verifyCode(c),'code verify '+c);
  const bad=c.slice(0,5)+String((Number(c[5])+1)%10);ok(!C.verifyCode(bad),'code reject '+bad);}
ok(!C.verifyCode('12345'),'short code');ok(!C.verifyCode('abcdef'),'alpha code');
// quote guard thresholds: >¥20 AND >10%
const base={approved:10000,actual:10000};
ok(!C.quoteGuard(base).needs,'guard equal');
ok(!C.quoteGuard({approved:10000,actual:11900}).needs,'guard +19 under 20');
ok(!C.quoteGuard({approved:100000,actual:105000}).needs,'guard +5% big base');
ok(C.quoteGuard({approved:10000,actual:13000}).needs,'guard +30% +30');
ok(C.quoteGuard({approved:0,actual:5000}).needs,'guard approved 0 actual 50');
ok(!C.quoteGuard({approved:null,actual:5000}).needs,'guard no approved');
// totals
let t=C.sanitizeTicket({customer:'张三',device:'手机',issue:'碎屏',actual:30000,deposit:10000,paid:5000,partsCost:12000});
eq(C.totals(t).due,15000,'due');eq(C.totals(t).margin,18000,'margin');eq(C.totals(t).refund,0,'refund0');
t.paid=25000;eq(C.totals(t).refund,5000,'refund');eq(C.totals(t).due,0,'due0');
// transitions
t.status='quoted';t.approved=null;ok(!C.canTransition(t,'repairing').ok,'no repair before approve');
t.approved=30000;ok(C.canTransition(t,'repairing').ok,'repair after approve');
t.status='repairing';t.actual=45000;ok(!C.canTransition(t,'ready').ok,'ready blocked by guard');
t.approved=45000;ok(C.canTransition(t,'ready').ok,'ready after reapprove');
t.actual=0;ok(!C.canTransition(t,'ready').ok,'ready needs actual');
t.status='done';ok(!C.canTransition(t,'repairing').ok,'done terminal');
t.status='intake';ok(!C.canTransition(t,'done').ok,'no skip to done');
// validate
ok(C.validateTicket(C.sanitizeTicket({})).length>=3,'validate empty');
ok(C.validateTicket(C.sanitizeTicket({customer:'a',device:'b',issue:'c',quote:100,deposit:200})).some(e=>e.includes('押金')),'deposit warn');
// warranty & alerts
const today='2026-12-31';
const w=C.sanitizeTicket({customer:'a',device:'b',issue:'c',status:'done',deliveredAt:'2026-12-01',warrantyDays:90});
eq(C.warranty(w,today).end,'2027-03-01','warranty end');eq(C.warranty(w,today).left,60,'warranty left');
const od=C.sanitizeTicket({customer:'a',device:'b',issue:'c',status:'repairing',createdAt:'2026-12-20',dueAt:'2026-12-28'});
ok(C.alerts(od,today).some(a=>a.text.includes('超承诺')),'overdue alert');
const stale=C.sanitizeTicket({customer:'a',device:'b',issue:'c',status:'ready',readyAt:'2026-12-20',createdAt:'2026-12-18'});
ok(C.alerts(stale,today).some(a=>a.text.includes('未取')),'stale alert');
// stats
const list=[
 C.sanitizeTicket({customer:'a',device:'x',issue:'i',status:'done',actual:20000,partsCost:8000,deliveredAt:today,createdAt:'2026-12-30'}),
 C.sanitizeTicket({customer:'b',device:'y',issue:'i',status:'done',actual:10000,partsCost:9000,deliveredAt:'2026-12-02',createdAt:'2026-12-01'}),
 C.sanitizeTicket({customer:'c',device:'z',issue:'i',status:'ready',actual:15000,deposit:5000,readyAt:'2026-12-20',createdAt:'2026-12-19'}),
 C.sanitizeTicket({customer:'d',device:'w',issue:'i',status:'repairing',dueAt:'2026-12-29',createdAt:'2026-12-27'})
];
const s=C.stats(list,today);
eq(s.todayRevenue,20000,'today rev');eq(s.monthRevenue,30000,'month rev');eq(s.monthDone,2,'month done');
eq(s.avgTicket,15000,'avg');eq(s.readyDue,10000,'ready due');eq(s.overdue,1,'overdue');eq(s.staleReady,1,'stale');
ok(Math.abs(s.marginRate-(13000/30000))<1e-9,'margin rate');
// paste import
const p=C.parsePaste('王五\t13800000000\t平板\t不开机\t299\t100\n坏行\n李四,13900000000,笔记本,进水,abc,0',today);
eq(p.drafts.length,1,'paste drafts');eq(p.errors.length,2,'paste errors');eq(p.drafts[0].quote,29900,'paste quote');
// csv injection
ok(C.csvCell('=SUM(A1)').startsWith('"\'='),'csv injection');ok(C.toCSV(list).includes('取机码'),'csv head');
// messages contain code, no fabricated claims
ok(C.msgReady('修单台',list[2]).includes(list[2].code),'ready msg code');
ok(C.msgQuote('修单台',C.sanitizeTicket({customer:'a',device:'b',issue:'c',quote:10000})).includes('¥100.00'),'quote msg');
// fuzz: totals conservation + guard monotonic
let seed=42;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
for(let i=0;i<2000;i++){
  const tk=C.sanitizeTicket({customer:'x',device:'y',issue:'z',actual:Math.floor(rnd()*200000),deposit:Math.floor(rnd()*100000),paid:Math.floor(rnd()*100000),partsCost:Math.floor(rnd()*100000),approved:Math.floor(rnd()*200000)});
  const tt=C.totals(tk);
  ok(tt.due-tt.refund===tk.actual-tt.received,'conservation');
  ok(tt.due===0||tt.refund===0,'due xor refund');
  const g1=C.quoteGuard(tk).needs;tk.actual+=50000;ok(!g1||C.quoteGuard(tk).needs,'guard monotonic');
}
console.log(fail===0?('ALL PASS '+n+' assertions'):('FAILURES '+fail+'/'+n));
process.exit(fail?1:0);
