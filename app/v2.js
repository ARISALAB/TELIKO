/* GoFinanceOS — new version (beta)
   Three money boxes: Cash (drawer), Bank, Delivery (per platform).
   Writes into the SAME income / expenses / credit-payment records as the classic
   version, so reports, food cost and the classic pages keep working.
   New records: fos_moves (deposits, withdrawals, payouts, corrections) and fos_closes. */
(function(){
'use strict';
const CFG_KEY='fos_v2', MOVES_KEY='fos_moves', CLOSES_KEY='fos_closes';
const DEFAULT_PLATFORMS=[{id:'efood',name:'efood',on:true},{id:'wolt',name:'Wolt',on:true},{id:'box',name:'box',on:false}];
const EXP_TYPES=[['FC','Πρώτες ύλες','Ingredients'],['Λειτουργικά','Λειτουργικά','Operating'],['Ενέργεια','Ενέργεια','Energy'],['Μισθοί','Μισθοί','Wages'],['Συντήρηση','Συντήρηση','Maintenance'],['Άλλο','Άλλο','Other']];

const el=()=>typeof lang!=='undefined'&&lang==='el';
const L=(g,e)=>el()?g:e;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const m=n=>fmtE(Math.round((+n||0)*100)/100);
const num=v=>{const x=parseFloat(String(v||'').replace(/\s/g,'').replace(',','.'));return isFinite(x)?x:0;};
const r2=n=>Math.round((+n||0)*100)/100;

function cfg(){
  let c=DB.get(CFG_KEY)||{};
  if(!Array.isArray(c.platforms))c.platforms=DEFAULT_PLATFORMS.map(p=>({...p}));
  return c;
}
function saveCfg(c){DB.set(CFG_KEY,c);}
const moves=()=>DB.get(MOVES_KEY)||[];
const saveMoves=d=>DB.set(MOVES_KEY,d);
const closes=()=>DB.get(CLOSES_KEY)||[];
const saveCloses=d=>DB.set(CLOSES_KEY,d);
function addMove(o){const d=moves();d.push({id:uid(),date:today(),time:timeNow(),...o,amount:r2(o.amount)});saveMoves(d);}

// ── balances ──
const isBankPay=p=>p&&p!=='Μετρητά'&&p!=='Επί Πιστώσει'&&p!=='Πιστωτικό Τιμολόγιο'&&p!=='Delivery';
function balances(){
  const c=cfg();
  const b={cash:0,bank:0,deliv:{}};
  c.platforms.forEach(p=>b.deliv[p.id]=0);
  DB.income().forEach(x=>{
    if(x.channel==='delivery'){b.deliv[x.platform]=(b.deliv[x.platform]||0)+(+x.total||0);return;}
    b.cash+=+x.cash||0;b.bank+=+x.card||0;
  });
  DB.expenses().forEach(x=>{
    if(x.pay==='Μετρητά')b.cash-=+x.amount||0;
    else if(isBankPay(x.pay))b.bank-=+x.amount||0;
  });
  DB.creditPayments().forEach(x=>{
    if(x.pay==='Μετρητά')b.cash-=+x.amount||0;else b.bank-=+x.amount||0;
  });
  moves().forEach(x=>{
    const a=+x.amount||0;
    const take=k=>{if(k==='cash')b.cash-=a;else if(k==='bank')b.bank-=a;else if(k&&k.startsWith('d:')){const p=k.slice(2);b.deliv[p]=(b.deliv[p]||0)-a;}};
    const give=k=>{if(k==='cash')b.cash+=a;else if(k==='bank')b.bank+=a;else if(k&&k.startsWith('d:')){const p=k.slice(2);b.deliv[p]=(b.deliv[p]||0)+a;}};
    if(x.from)take(x.from);if(x.to)give(x.to);
  });
  b.cash=r2(b.cash);b.bank=r2(b.bank);Object.keys(b.deliv).forEach(k=>b.deliv[k]=r2(b.deliv[k]));
  b.delivTotal=r2(Object.values(b.deliv).reduce((s,v)=>s+v,0));
  return b;
}
function supplierOwed(name){
  const exp=DB.expenses().filter(x=>x.supplier===name);
  const credit=exp.filter(x=>x.pay==='Επί Πιστώσει').reduce((s,x)=>s+(+x.amount||0),0);
  const notes=exp.filter(x=>x.pay==='Πιστωτικό Τιμολόγιο').reduce((s,x)=>s+(+x.amount||0),0);
  const paid=DB.creditPayments().filter(x=>x.supplier===name).reduce((s,x)=>s+(+x.amount||0),0);
  return Math.max(0,credit-notes-paid);
}
function salesOn(date){
  return DB.income().filter(x=>x.date===date).reduce((s,x)=>s+(+x.total||0),0);
}

// ── shell ──
let screen='home', arg=null;
function root(){
  let r=document.getElementById('v2');
  if(!r){r=document.createElement('div');r.id='v2';document.body.appendChild(r);}
  return r;
}
function sheetEl(){
  let s=document.getElementById('v2sheet');
  if(!s){s=document.createElement('div');s.id='v2sheet';s.addEventListener('click',e=>{if(e.target===s)closeSheet();});document.body.appendChild(s);}
  return s;
}
function openSheet(html){const s=sheetEl();s.innerHTML='<div class="s" role="dialog" aria-modal="true">'+html+'</div>';s.classList.add('open');const f=s.querySelector('input');if(f)f.focus();}
function closeSheet(){sheetEl().classList.remove('open');}
const back=(to)=>`<button class="back" aria-label="${L('Πίσω','Back')}" onclick="V2.go('${to||'home'}')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>`;
function bottomNav(on){
  const it=[['home',L('Σήμερα','Today')],['moves',L('Κινήσεις','Activity')],['suppliers',L('Προμηθευτές','Suppliers')],['more',L('Περισσότερα','More')]];
  return `<div class="bn" role="navigation" aria-label="${L('Κύριο μενού','Main menu')}"><div class="in">${it.map(([k,t])=>`<button class="${k===on?'on':''}" onclick="V2.go('${k}')">${t}</button>`).join('')}</div></div>`;
}
function dateLabel(){
  try{return new Date().toLocaleDateString(el()?'el-GR':'en-GB',{weekday:'long',day:'numeric',month:'short'});}catch(e){return today();}
}

// ── screens ──
const S={};
S.home=()=>{
  const c=cfg(), b=balances(), on=c.platforms.filter(p=>p.on||Math.abs(b.deliv[p.id]||0)>0.004);
  const t=salesOn(today());
  return `<div class="w">
  <div class="top"><div class="brand">GoFinanceOS</div><div class="sub">${esc(dateLabel())}</div></div>
  <div class="lbl">${L('Τα 3 ταμεία σου','Your 3 money boxes')}</div>
  <div class="box">
    <button class="acct main" onclick="V2.cashSheet()"><div class="n">${L('Μετρητά','Cash')}</div><div class="v">${m(b.cash)}</div><div class="d">${L('όσα πρέπει να είναι στο συρτάρι','what should be in the drawer')}</div></button>
    <button class="acct" onclick="V2.bankSheet()"><div class="n">${L('Τράπεζα','Bank')}</div><div class="v">${m(b.bank)}</div><div class="d">${L('κάρτες και καταθέσεις','cards and deposits')}</div></button>
    <button class="acct" onclick="V2.payoutSheet()"><div class="n">Delivery</div><div class="v">${m(b.delivTotal)}</div>
      ${on.length?`<div class="plats">${on.map(p=>`<span><span>${esc(p.name)}</span> ${m(b.deliv[p.id]||0)}</span>`).join('')}</div>`:''}
      <div class="d">${L('σου χρωστάνε οι πλατφόρμες','owed to you by the platforms')}</div></button>
  </div>
  <div class="today"><div class="sub">${L('Πωλήσεις σήμερα','Sales today')}</div><div class="v">${m(t)}</div></div>
  <div class="grow"></div>
  <div class="actions">
    <div class="row2"><button class="btn line" onclick="V2.go('expense')">+ ${L('Έξοδο','Expense')}</button><button class="btn" onclick="V2.extraSheet()">+ ${L('Έκτακτο έσοδο','Other income')}</button></div>
    <button class="btn gold" onclick="V2.go('close')">${L('Έσοδα & κλείσιμο ημέρας','Sales & close the day')}</button>
  </div>
  ${c.setupDone?'':`<div class="note">${L('Πρώτη φορά εδώ; Γράψε <b>πόσα έχεις σήμερα</b> στο συρτάρι και στην τράπεζα, για να ξεκινήσουν σωστά τα ταμεία.','First time here? Enter <b>what you have today</b> in the drawer and the bank so the boxes start right.')}<br><button class="link" style="color:var(--g)" onclick="V2.go('setup')">${L('Ρύθμιση υπολοίπων →','Set balances →')}</button></div>`}
  ${bottomNav('home')}</div>`;
};

S.setup=()=>{
  const b=balances();
  return `<div class="w"><div class="top">${back('home')}<div class="h1">${L('Υπόλοιπα σήμερα','Balances today')}</div></div>
  <div class="note">${L('Γράψε τι έχεις <b>αυτή τη στιγμή</b>. Η εφαρμογή προσαρμόζει τα ταμεία, χωρίς να αλλάξει τις παλιές σου εγγραφές.','Enter what you have <b>right now</b>. The app adjusts the boxes without touching your past records.')}</div>
  <div class="f"><label for="v2-op-cash">${L('Μετρητά στο συρτάρι','Cash in the drawer')}</label><input id="v2-op-cash" class="in1 big" inputmode="decimal" value="${r2(b.cash)}"></div>
  <div class="f"><label for="v2-op-bank">${L('Υπόλοιπο τράπεζας','Bank balance')}</label><input id="v2-op-bank" class="in1" inputmode="decimal" value="${r2(b.bank)}"></div>
  <div class="grow"></div>
  <div class="actions"><button class="btn gold" onclick="V2.saveSetup()">${L('Αποθήκευση','Save')}</button></div></div>`;
};

S.close=()=>{
  const c=cfg(), on=c.platforms.filter(p=>p.on);
  const already=closes().some(x=>x.date===today());
  return `<div class="w"><div class="top">${back('home')}<div class="h1">${L('Έσοδα & κλείσιμο ημέρας','Sales & close the day')}</div><div class="sub">${esc(dateLabel())}</div></div>
  ${already?`<div class="note">${L('Έχεις ήδη κλείσει σήμερα μία φορά. Ένα νέο κλείσιμο θα προστεθεί στο πρώτο.','You already closed today once. A new close will be added to it.')}</div>`:''}
  <div class="lbl">${L('Έσοδα ημέρας','Sales of the day')}</div>
  <div class="f grid2" style="padding-top:0">
    <div><label for="v2-z">${L('Ζ ημέρας','End-of-day total (Z)')}</label><input id="v2-z" class="in1" inputmode="decimal" placeholder="0" oninput="V2.calcClose()"></div>
    <div><label for="v2-card">${L('Κάρτες (POS)','Cards (POS)')}</label><input id="v2-card" class="in1" inputmode="decimal" placeholder="0" oninput="V2.calcClose()"></div>
    ${on.map(p=>`<div><label for="v2-p-${esc(p.id)}">${esc(p.name)}</label><input id="v2-p-${esc(p.id)}" data-plat="${esc(p.id)}" class="in1 v2plat" inputmode="decimal" placeholder="0" oninput="V2.calcClose()"></div>`).join('')}
  </div>
  <div id="v2-close-calc"></div>
  <div class="f"><label for="v2-count">${L('Μέτρησα στο συρτάρι','I counted in the drawer')}</label><input id="v2-count" class="in1 big" inputmode="decimal" placeholder="0" oninput="V2.calcClose()"></div>
  <div id="v2-close-diff"></div>
  <div class="f grid2"><div><label for="v2-dep">${L('Πάει τράπεζα','Goes to the bank')}</label><input id="v2-dep" class="in1" inputmode="decimal" placeholder="0" oninput="V2.calcClose()"></div>
    <div><label>${L('Αφήνω για αύριο','Left for tomorrow')}</label><div id="v2-leave" class="in1" style="display:flex;align-items:center;justify-content:center">—</div></div></div>
  <div class="grow"></div>
  <div class="actions"><button class="btn gold" id="v2-close-btn" onclick="V2.saveClose()">${L('Κλείσιμο ημέρας','Close the day')}</button></div></div>`;
};

S.expense=()=>{
  const sup=DB.suppliers();
  const st=V2._exp||(V2._exp={type:'FC',pay:'cash',supplier:''});
  const owed=st.supplier?supplierOwed(st.supplier):0;
  return `<div class="w"><div class="top">${back('home')}<div class="h1">${L('Νέο έξοδο','New expense')}</div></div>
  <div class="f"><label for="v2-ea">${L('Ποσό','Amount')}</label><input id="v2-ea" class="in1 big" inputmode="decimal" placeholder="0" value="${esc(st.amount||'')}" oninput="V2._exp.amount=this.value;V2.expPreview()"></div>
  <div class="f"><div class="fl">${L('Τι είναι;','What is it?')}</div><div class="chips">${EXP_TYPES.map(([v,g,e])=>`<button class="chip ${st.type===v?'on':''}" onclick="V2._exp.type='${v}';V2.go('expense')">${L(g,e)}</button>`).join('')}</div>
    <div class="sub" style="font-size:12px;margin-top:8px">${L('Οι πρώτες ύλες μετράνε στο food cost','Ingredients count towards food cost')}</div></div>
  <div class="f"><label for="v2-es">${L('Προμηθευτής','Supplier')}</label>
    <select id="v2-es" class="in1" onchange="if(this.value==='__new'){V2.newSupplierSheet();this.value='${esc(st.supplier)}';}else{V2._exp.supplier=this.value;V2.go('expense');}">
      <option value="">${L('— Χωρίς προμηθευτή —','— No supplier —')}</option>
      ${sup.map(s=>`<option value="${esc(s.name)}" ${s.name===st.supplier?'selected':''}>${esc(s.name)}</option>`).join('')}
      <option value="__new">+ ${L('Νέος προμηθευτής','New supplier')}</option>
    </select></div>
  <div class="f"><div class="fl">${L('Πώς πληρώθηκε;','How was it paid?')}</div><div class="grid3">
    ${[['cash',L('Μετρητά','Cash'),L('από το συρτάρι','from the drawer')],['bank',L('Τράπεζα','Bank'),L('κάρτα, έμβασμα','card, transfer')],['credit',L('Πίστωση','On credit'),L('θα πληρώσω μετά','pay later')]].map(([k,a,b])=>`<button class="opt ${st.pay===k?'on':''}" onclick="V2._exp.pay='${k}';V2.go('expense')">${a}<small>${b}</small></button>`).join('')}
  </div></div>
  <div id="v2-exp-prev">${expPreviewHtml(st,owed)}</div>
  <div class="f grid2"><input id="v2-ei" class="in1" style="font-size:14px" placeholder="${L('Αρ. τιμολογίου','Invoice no.')}" aria-label="${L('Αριθμός τιμολογίου','Invoice number')}" value="${esc(st.inv||'')}" oninput="V2._exp.inv=this.value"><div></div></div>
  <div class="grow"></div>
  <div class="actions"><button class="btn gold" onclick="V2.saveExpense()">${L('Καταχώρηση εξόδου','Save expense')}</button></div></div>`;
};
function expPreviewHtml(st,owed){
  const a=num(st.amount);
  if(st.pay==='credit'){
    if(!st.supplier)return `<div class="note">${L('Για πίστωση διάλεξε προμηθευτή.','Pick a supplier for credit.')}</div>`;
    return `<div class="note">${L('Καρτέλα','Account')} ${esc(st.supplier)}<br><b>${L('Του χρωστάς','You owe')} ${m(owed)} → <span style="color:var(--g)">${m(owed+a)}</span></b><br>${L('Δεν φεύγουν λεφτά από κανένα ταμείο σήμερα','No money leaves any box today')}</div>`;
  }
  return `<div class="note">${st.pay==='cash'?L('Φεύγουν από τα <b>Μετρητά</b>','Taken from <b>Cash</b>'):L('Φεύγουν από την <b>Τράπεζα</b>','Taken from the <b>Bank</b>')}${a?' · '+m(a):''}</div>`;
}

S.suppliers=()=>{
  const list=DB.suppliers().map(s=>({s,owed:supplierOwed(s.name)})).sort((a,b)=>b.owed-a.owed||a.s.name.localeCompare(b.s.name));
  const tot=list.reduce((x,y)=>x+y.owed,0);
  return `<div class="w"><div class="top"><div class="h1">${L('Προμηθευτές','Suppliers')}</div><div class="sub">${L('Χρωστάς συνολικά','You owe in total')} ${m(tot)}</div></div>
  <div class="actions" style="padding-top:12px"><button class="btn line" onclick="V2.newSupplierSheet()">+ ${L('Νέος προμηθευτής','New supplier')}</button></div>
  <div class="lbl">${L('Λίστα','List')}</div>
  ${list.length?`<div class="list">${list.map(({s,owed},i)=>`<button class="li" onclick="V2.go('supplier',${i})"><div><div class="a">${esc(s.name)}</div><div class="b">${esc(s.type||'')}</div></div><div class="rt"><div class="a" style="${owed?'color:var(--g)':''}">${m(owed)}</div><div class="b">${L('χρωστάς','you owe')}</div></div></button>`).join('')}</div>`:`<div class="empty">${L('Δεν υπάρχουν προμηθευτές ακόμα.','No suppliers yet.')}</div>`}
  ${bottomNav('suppliers')}</div>`;
};
S.supplier=(i)=>{
  const list=DB.suppliers().map(s=>({s,owed:supplierOwed(s.name)})).sort((a,b)=>b.owed-a.owed||a.s.name.localeCompare(b.s.name));
  const it=list[i];if(!it)return S.suppliers();
  const name=it.s.name; V2._sup=name;
  const ev=[];
  DB.expenses().filter(x=>x.supplier===name&&(x.pay==='Επί Πιστώσει'||x.pay==='Πιστωτικό Τιμολόγιο')).forEach(x=>ev.push({d:x.date,t:x.time||'',a:x.pay==='Επί Πιστώσει'?+x.amount:-x.amount,l:(x.pay==='Επί Πιστώσει'?L('Τιμολόγιο','Invoice'):L('Πιστωτικό','Credit note'))+(x.inv?' '+x.inv:''),s:L('πίστωση','credit')}));
  DB.creditPayments().filter(x=>x.supplier===name).forEach(x=>ev.push({d:x.date,t:x.time||'',a:-x.amount,l:L('Πληρωμή','Payment'),s:x.pay==='Μετρητά'?L('από Μετρητά','from Cash'):L('από Τράπεζα','from Bank')}));
  ev.sort((a,b)=>(a.d+a.t).localeCompare(b.d+b.t));
  let run=0;ev.forEach(e=>{run=Math.max(0,run+e.a);e.r=run;});
  const ym=today().slice(0,7);
  const buys=DB.expenses().filter(x=>x.supplier===name&&x.date.startsWith(ym)&&x.pay!=='Πιστωτικό Τιμολόγιο').reduce((s,x)=>s+(+x.amount||0),0);
  const pays=DB.creditPayments().filter(x=>x.supplier===name&&x.date.startsWith(ym)).reduce((s,x)=>s+(+x.amount||0),0);
  return `<div class="w"><div class="top">${back('suppliers')}<div class="h1">${esc(name)}</div><div class="sub">${esc(it.s.type||'')}</div></div>
  <div class="f" style="padding-top:26px"><div class="sub">${L('Του χρωστάς','You owe')}</div><div class="big">${m(it.owed)}</div><div class="sub" style="font-size:13px">${L('Αυτόν τον μήνα: αγορές','This month: purchases')} ${m(buys)} · ${L('πληρωμές','payments')} ${m(pays)}</div></div>
  <div class="actions"><button class="btn line" onclick="V2.paySupplierSheet()" ${it.owed?'':'disabled'}>${L('Πληρώνω τον προμηθευτή','Pay this supplier')}</button></div>
  <div class="lbl">${L('Κινήσεις','Activity')}</div>
  ${ev.length?`<div class="list">${ev.slice().reverse().map(e=>`<div class="li" style="cursor:default"><div><div class="a">${esc(e.l)}</div><div class="b">${esc(e.d)} · ${esc(e.s)}</div></div><div class="rt"><div class="a" style="${e.a<0?'color:var(--pos)':''}">${e.a<0?'−':'+'}${m(Math.abs(e.a))}</div><div class="b">${L('χρωστάς','owe')} ${m(e.r)}</div></div></div>`).join('')}</div>`:`<div class="empty">${L('Καμία κίνηση με πίστωση.','No credit activity.')}</div>`}
  </div>`;
};

S.moves=()=>{
  const d=V2._day||today();
  const items=[];
  DB.income().filter(x=>x.date===d).forEach(x=>items.push({t:x.time||'',a:+x.total||0,l:x.channel==='delivery'?'Delivery · '+(x.platform||''):(x.category||L('Έσοδο','Income')),s:x.channel==='delivery'?L('ταμείο Delivery','Delivery box'):`${L('μετρ.','cash')} ${m(x.cash)} · ${L('κάρτα','card')} ${m(x.card)}`,pos:true}));
  DB.expenses().filter(x=>x.date===d).forEach(x=>items.push({t:x.time||'',a:+x.amount||0,l:(x.supplier||x.type||L('Έξοδο','Expense')),s:x.pay==='Μετρητά'?L('από Μετρητά','from Cash'):x.pay==='Επί Πιστώσει'?L('πίστωση','credit'):x.pay==='Delivery'?L('κράτηση πλατφόρμας','platform fee'):L('από Τράπεζα','from Bank')}));
  DB.creditPayments().filter(x=>x.date===d).forEach(x=>items.push({t:x.time||'',a:+x.amount||0,l:L('Πληρωμή ','Payment ')+x.supplier,s:x.pay==='Μετρητά'?L('από Μετρητά','from Cash'):L('από Τράπεζα','from Bank')}));
  const ML={deposit:L('Κατάθεση στην τράπεζα','Bank deposit'),withdraw:L('Ανάληψη ιδιοκτήτη','Owner withdrawal'),atm:L('Ανάληψη από τράπεζα','Cash from bank'),payout:L('Πληρωμή πλατφόρμας','Platform payout'),fee:L('Κράτηση πλατφόρμας','Platform fee'),diff:L('Διαφορά συρταριού','Drawer difference'),adjust:L('Διόρθωση υπολοίπου','Balance correction'),opening:L('Αρχικό υπόλοιπο','Opening balance')};
  moves().filter(x=>x.date===d&&x.type!=='fee').forEach(x=>items.push({t:x.time||'',a:+x.amount||0,l:ML[x.type]||x.type,s:(x.from?boxName(x.from):'')+' → '+(x.to?boxName(x.to):''),mv:true}));
  items.sort((a,b)=>b.t.localeCompare(a.t));
  return `<div class="w"><div class="top"><div class="h1">${L('Κινήσεις','Activity')}</div></div>
  <div class="f"><input type="date" class="in1" style="font-size:16px" value="${d}" onchange="V2._day=this.value;V2.go('moves')" aria-label="${L('Ημερομηνία','Date')}"></div>
  <div class="lbl">${L('Η μέρα','The day')}</div>
  ${items.length?`<div class="list">${items.map(x=>`<div class="li" style="cursor:default"><div><div class="a">${esc(x.l)}</div><div class="b">${esc(x.t)} · ${esc(x.s)}</div></div><div class="rt"><div class="a" style="${x.pos?'color:var(--g)':''}">${x.pos?'+':x.mv?'':'−'}${m(x.a)}</div></div></div>`).join('')}</div>`:`<div class="empty">${L('Καμία κίνηση αυτή τη μέρα.','Nothing on this day.')}</div>`}
  ${bottomNav('moves')}</div>`;
};
function boxName(k){if(k==='cash')return L('Μετρητά','Cash');if(k==='bank')return L('Τράπεζα','Bank');if(k.startsWith('d:')){const p=cfg().platforms.find(x=>x.id===k.slice(2));return p?p.name:k.slice(2);}return k;}

S.more=()=>{
  const pages=[['menu',L('Κοστολόγηση μενού','Menu costing')],['payroll',L('Μισθοδοσία','Payroll')],['daily-report',L('Ημερήσια αναφορά','Daily report')],['weekly-report',L('Εβδομαδιαία αναφορά','Weekly report')],['monthly-report',L('Μηνιαία αναφορά','Monthly report')],['annual-report',L('Ετήσια αναφορά','Annual report')],['compare',L('Σύγκριση περιόδων','Compare periods')],['income',L('Έσοδα (πίνακας)','Income (table)')],['expenses',L('Έξοδα (πίνακας)','Expenses (table)')]];
  return `<div class="w"><div class="top"><div class="h1">${L('Περισσότερα','More')}</div></div>
  <div class="lbl">${L('Εργαλεία','Tools')}</div>
  <div class="list">${pages.map(([p,t])=>`<button class="li" onclick="V2.classic('${p}')"><div class="a">${t}</div><div class="rt b">›</div></button>`).join('')}</div>
  <div class="lbl">${L('Ρυθμίσεις','Settings')}</div>
  <div class="list">
    <button class="li" onclick="V2.go('settings')"><div class="a">${L('Πλατφόρμες delivery','Delivery platforms')}</div><div class="rt b">›</div></button>
    <button class="li" onclick="V2.go('setup')"><div class="a">${L('Υπόλοιπα ταμείων','Box balances')}</div><div class="rt b">›</div></button>
    <button class="li" onclick="${typeof abSetup==='function'&&typeof window.showDirectoryPicker==='function'?'abSetup()':'backupData()'}"><div class="a">${L('Backup δεδομένων','Back up data')}</div><div class="rt b">›</div></button>
    <button class="li" onclick="V2.disable()"><div class="a">${L('Επιστροφή στην κλασική έκδοση','Back to the classic version')}</div><div class="rt b">›</div></button>
  </div>
  ${bottomNav('more')}</div>`;
};

S.settings=()=>{
  const c=cfg();
  return `<div class="w"><div class="top">${back('more')}<div class="h1">${L('Πλατφόρμες delivery','Delivery platforms')}</div></div>
  <div class="box" style="margin-top:16px">${c.platforms.map((p,i)=>`<label class="sw"><span><span style="display:block;font-weight:600">${esc(p.name)}</span><span style="display:block;font-size:13px;color:var(--mt);margin-top:3px">${p.on?L('Ενεργή','Active'):L('Ανενεργή','Off')}</span></span><input type="checkbox" role="switch" ${p.on?'checked':''} onchange="V2.togglePlat(${i},this.checked)"></label>`).join('')}</div>
  <div class="actions"><button class="btn" onclick="V2.addPlatSheet()">+ ${L('Άλλη πλατφόρμα','Another platform')}</button></div>
  <div class="note">${L('Το ταμείο Delivery δείχνει πόσα σου χρωστάει κάθε πλατφόρμα μέχρι να σε πληρώσει. Όταν μπουν τα λεφτά στην τράπεζα, πάτα το ταμείο Delivery στην αρχική.','The Delivery box shows what each platform owes you until it pays. When the money reaches your bank, tap the Delivery box on the home screen.')}</div>
  </div>`;
};

// ── render / navigation ──
function render(){
  const r=root();
  r.innerHTML=(S[screen]||S.home)(arg);
  r.style.display='block';
  r.scrollTop=0;
  if(screen==='close')V2.calcClose();
}
const V2=window.V2={
  _exp:null,_sup:null,_day:null,
  enabled(){return !!cfg().enabled;},
  go(s,a){screen=s;arg=a;if(s!=='expense')V2._exp=null;render();},
  open(){const c=cfg();c.enabled=true;saveCfg(c);document.body.style.overflow='hidden';hideRet();screen='home';render();},
  disable(){const c=cfg();c.enabled=false;saveCfg(c);const r=document.getElementById('v2');if(r)r.style.display='none';document.body.style.overflow='';hideRet();if(typeof nav==='function')nav('home');},
  classic(page){const r=document.getElementById('v2');if(r)r.style.display='none';document.body.style.overflow='';if(typeof nav==='function')nav(page);showRet();},
  back(){document.body.style.overflow='hidden';hideRet();render();},

  calcClose(){
    const z=num(gv('v2-z')),card=num(gv('v2-card'));
    let dl=0;document.querySelectorAll('#v2 .v2plat').forEach(i=>dl+=num(i.value));
    const cashSales=r2(z-card-dl);
    const before=balances().cash;
    const expected=r2(before+cashSales);
    const calc=document.getElementById('v2-close-calc');
    if(calc)calc.innerHTML=z?`<div class="note">${L('Μετρητά ημέρας','Cash sales')} = Z ${m(z)} − ${L('κάρτες','cards')} ${m(card)} − delivery ${m(dl)} = <b>${m(cashSales)}</b></div>
      <div class="ledger"><div class="r"><span>${L('Είχε το συρτάρι','Drawer had')}</span><span>${m(before)}</span></div><div class="r"><span>+ ${L('Εισέπραξες μετρητά','Cash taken')}</span><span>${m(cashSales)}</span></div><div class="r t"><span>${L('Άρα πρέπει να έχεις','So you should have')}</span><span>${m(expected)}</span></div></div>`:'';
    const cntRaw=gv('v2-count'),cnt=num(cntRaw);
    const diffEl=document.getElementById('v2-close-diff');
    if(diffEl){
      if(cntRaw===''||!z)diffEl.innerHTML='';
      else{const d=r2(cnt-expected);diffEl.innerHTML=`<div class="diff ${d<0?'neg':d>0?'pos':'zero'}">${d<0?L('Λείπουν','Short by')+' '+m(-d):d>0?L('Περισσεύουν','Over by')+' '+m(d):L('Το συρτάρι συμφωνεί','The drawer matches')}</div>`;}
    }
    const dep=num(gv('v2-dep'));
    const lv=document.getElementById('v2-leave');
    if(lv)lv.textContent=cntRaw===''?'—':m(cnt-dep);
    return {z,card,dl,cashSales,before,expected,cnt,cntRaw,dep};
  },
  saveClose(){
    const v=V2.calcClose();
    if(!v.z){notify(L('Γράψε το Ζ της ημέρας','Enter the end-of-day total'),'danger');return;}
    if(v.cashSales<0){notify(L('Κάρτες και delivery είναι περισσότερα από το Ζ. Έλεγξε τα ποσά.','Cards and delivery exceed the total. Check the amounts.'),'danger');return;}
    if(v.cntRaw===''){notify(L('Γράψε πόσα μέτρησες στο συρτάρι','Enter what you counted in the drawer'),'danger');return;}
    if(v.dep>v.cnt){notify(L('Η κατάθεση είναι περισσότερη από όσα μέτρησες','The deposit is more than you counted'),'danger');return;}
    if(typeof checkDemoLimit==='function'&&checkDemoLimit())return;
    const d=today(),tm=timeNow(),closeId=uid();
    const inc=DB.income();
    if(v.cashSales>0||v.card>0)inc.push({id:uid(),date:d,time:tm,desc:'Εσωτερικό',category:'Εσωτερικό',cash:v.cashSales,card:v.card,total:r2(v.cashSales+v.card),closeId});
    document.querySelectorAll('#v2 .v2plat').forEach(i=>{const a=num(i.value);if(a>0){const p=cfg().platforms.find(x=>x.id===i.dataset.plat);inc.push({id:uid(),date:d,time:tm,desc:'Delivery '+(p?p.name:''),category:'Delivery',channel:'delivery',platform:i.dataset.plat,cash:0,card:a,total:a,closeId});}});
    DB.saveIncome(inc);
    const diff=r2(v.cnt-v.expected);
    if(diff<0)addMove({type:'diff',from:'cash',amount:-diff,closeId});
    if(diff>0)addMove({type:'diff',to:'cash',amount:diff,closeId});
    if(v.dep>0)addMove({type:'deposit',from:'cash',to:'bank',amount:v.dep,closeId});
    const cl=closes();cl.push({id:closeId,date:d,time:tm,z:v.z,card:v.card,delivery:v.dl,cashSales:v.cashSales,expected:v.expected,counted:v.cnt,diff,deposit:v.dep,left:r2(v.cnt-v.dep)});saveCloses(cl);
    notify(L('✓ Η μέρα έκλεισε','✓ Day closed')+(diff?` · ${diff<0?L('λείπουν','short'):L('περισσεύουν','over')} ${m(Math.abs(diff))}`:''));
    V2.go('home');
  },

  expPreview(){const st=V2._exp;const p=document.getElementById('v2-exp-prev');if(p)p.innerHTML=expPreviewHtml(st,st.supplier?supplierOwed(st.supplier):0);},
  saveExpense(){
    const st=V2._exp||{};const a=num(st.amount);
    if(a<=0){notify(L('Γράψε ποσό','Enter an amount'),'danger');return;}
    if(st.pay==='credit'&&!st.supplier){notify(L('Για πίστωση διάλεξε προμηθευτή','Pick a supplier for credit'),'danger');return;}
    if(typeof checkDemoLimit==='function'&&checkDemoLimit())return;
    const pay=st.pay==='cash'?'Μετρητά':st.pay==='credit'?'Επί Πιστώσει':'Κάρτα';
    const data=DB.expenses();data.push({id:uid(),date:today(),time:timeNow(),supplier:st.supplier||'',type:st.type||'Άλλο',pay,inv:(st.inv||'').trim(),amount:r2(a)});
    DB.saveExpenses(data);
    notify(L('✓ Το έξοδο καταχωρήθηκε','✓ Expense saved'));
    V2._exp=null;V2.go('home');
  },
  newSupplierSheet(){
    openSheet(`<h3>${L('Νέος προμηθευτής','New supplier')}</h3><label for="v2-ns">${L('Όνομα','Name')}</label><input id="v2-ns" placeholder="${L('π.χ. Κρεοπωλείο Νικολάου','e.g. Nikolaou Butcher')}"><label for="v2-nt">${L('Είδος (προαιρετικό)','Type (optional)')}</label><input id="v2-nt" placeholder="${L('π.χ. Κρέατα','e.g. Meat')}">
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.saveSupplier()">${L('Προσθήκη','Add')}</button></div>`);
  },
  saveSupplier(){
    const n=gv('v2-ns').trim(),t=gv('v2-nt').trim();
    if(!n){notify(L('Γράψε όνομα','Enter a name'),'danger');return;}
    const s=DB.suppliers();
    if(s.some(x=>x.name.toLowerCase()===n.toLowerCase())){notify(L('Υπάρχει ήδη','Already exists'),'danger');return;}
    s.push({id:uid(),name:n,type:t,phone:'',afm:''});DB.saveSuppliers(s);closeSheet();
    if(screen==='expense'){V2._exp=V2._exp||{type:'FC',pay:'cash'};V2._exp.supplier=n;}
    render();
  },
  paySupplierSheet(){
    const n=V2._sup;if(!n)return;const owed=supplierOwed(n);
    openSheet(`<h3>${L('Πληρωμή','Payment')} · ${esc(n)}</h3><p>${L('Του χρωστάς','You owe')} ${m(owed)}</p>
    <label for="v2-pa">${L('Ποσό','Amount')}</label><input id="v2-pa" inputmode="decimal" value="${r2(owed)}">
    <label for="v2-pm">${L('Από πού','Paid from')}</label><select id="v2-pm"><option value="Κάρτα">${L('Τράπεζα','Bank')}</option><option value="Μετρητά">${L('Μετρητά (συρτάρι)','Cash (drawer)')}</option></select>
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.savePay()">${L('Πληρωμή','Pay')}</button></div>`);
  },
  savePay(){
    const a=num(gv('v2-pa'));if(a<=0){notify(L('Γράψε ποσό','Enter an amount'),'danger');return;}
    const p=DB.creditPayments();p.push({id:uid(),date:today(),supplier:V2._sup,amount:r2(a),pay:gv('v2-pm'),time:timeNow()});DB.saveCreditPayments(p);
    closeSheet();notify(L('✓ Η πληρωμή καταχωρήθηκε','✓ Payment saved'));render();
  },
  extraSheet(){
    openSheet(`<h3>${L('Έκτακτο έσοδο','Other income')}</h3><p>${L('Π.χ. catering, εκδήλωση. Τα έσοδα της ημέρας μπαίνουν στο «Κλείσιμο ημέρας».','E.g. catering, an event. Daily sales go in “Close the day”.')}</p>
    <label for="v2-xa">${L('Ποσό','Amount')}</label><input id="v2-xa" inputmode="decimal" placeholder="0">
    <label for="v2-xw">${L('Πού μπήκαν','Received into')}</label><select id="v2-xw"><option value="cash">${L('Μετρητά','Cash')}</option><option value="bank">${L('Τράπεζα','Bank')}</option></select>
    <label for="v2-xd">${L('Περιγραφή','Description')}</label><input id="v2-xd" placeholder="Catering">
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.saveExtra()">${L('Καταχώρηση','Save')}</button></div>`);
  },
  saveExtra(){
    const a=num(gv('v2-xa'));if(a<=0){notify(L('Γράψε ποσό','Enter an amount'),'danger');return;}
    if(typeof checkDemoLimit==='function'&&checkDemoLimit())return;
    const w=gv('v2-xw'),desc=gv('v2-xd').trim()||L('Έκτακτο έσοδο','Other income');
    const inc=DB.income();inc.push({id:uid(),date:today(),time:timeNow(),desc,category:'Άλλο',cash:w==='cash'?r2(a):0,card:w==='bank'?r2(a):0,total:r2(a)});DB.saveIncome(inc);
    closeSheet();notify(L('✓ Το έσοδο καταχωρήθηκε','✓ Income saved'));render();
  },
  cashSheet(){
    const b=balances();
    openSheet(`<h3>${L('Μετρητά','Cash')} · ${m(b.cash)}</h3>
    <label for="v2-ct">${L('Τι κάνεις;','What are you doing?')}</label><select id="v2-ct"><option value="deposit">${L('Κατάθεση στην τράπεζα','Deposit to the bank')}</option><option value="withdraw">${L('Παίρνω λεφτά για μένα (ανάληψη)','Taking money for myself')}</option><option value="adjust">${L('Μέτρησα το συρτάρι (διόρθωση)','I counted the drawer (correct it)')}</option></select>
    <label for="v2-cv">${L('Ποσό (στη διόρθωση: πόσα μέτρησες)','Amount (for a correction: what you counted)')}</label><input id="v2-cv" inputmode="decimal" placeholder="0">
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.saveCash()">${L('Αποθήκευση','Save')}</button></div>`);
  },
  saveCash(){
    const t=gv('v2-ct'),a=num(gv('v2-cv'));
    if(t==='adjust'){const d=r2(a-balances().cash);if(d)addMove(d>0?{type:'adjust',to:'cash',amount:d}:{type:'adjust',from:'cash',amount:-d});}
    else{if(a<=0){notify(L('Γράψε ποσό','Enter an amount'),'danger');return;}
      addMove(t==='deposit'?{type:'deposit',from:'cash',to:'bank',amount:a}:{type:'withdraw',from:'cash',amount:a});}
    closeSheet();notify(L('✓ Αποθηκεύτηκε','✓ Saved'));render();
  },
  bankSheet(){
    const b=balances();
    openSheet(`<h3>${L('Τράπεζα','Bank')} · ${m(b.bank)}</h3>
    <label for="v2-bt">${L('Τι κάνεις;','What are you doing?')}</label><select id="v2-bt"><option value="atm">${L('Ανάληψη μετρητών για το συρτάρι','Cash withdrawal for the drawer')}</option><option value="withdraw">${L('Παίρνω λεφτά για μένα','Taking money for myself')}</option><option value="adjust">${L('Το υπόλοιπο τράπεζας είναι (διόρθωση)','The bank balance is (correct it)')}</option></select>
    <label for="v2-bv">${L('Ποσό','Amount')}</label><input id="v2-bv" inputmode="decimal" placeholder="0">
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.saveBank()">${L('Αποθήκευση','Save')}</button></div>`);
  },
  saveBank(){
    const t=gv('v2-bt'),a=num(gv('v2-bv'));
    if(t==='adjust'){const d=r2(a-balances().bank);if(d)addMove(d>0?{type:'adjust',to:'bank',amount:d}:{type:'adjust',from:'bank',amount:-d});}
    else{if(a<=0){notify(L('Γράψε ποσό','Enter an amount'),'danger');return;}
      addMove(t==='atm'?{type:'atm',from:'bank',to:'cash',amount:a}:{type:'withdraw',from:'bank',amount:a});}
    closeSheet();notify(L('✓ Αποθηκεύτηκε','✓ Saved'));render();
  },
  payoutSheet(){
    const c=cfg(),b=balances();
    const ps=c.platforms.filter(p=>p.on||Math.abs(b.deliv[p.id]||0)>0.004);
    if(!ps.length){V2.go('settings');return;}
    openSheet(`<h3>${L('Πληρωμή από πλατφόρμα','Platform payout')}</h3><p>${L('Όταν μια πλατφόρμα σε πληρώνει, γράψε πόσα μπήκαν στην τράπεζα και πόσα κράτησε.','When a platform pays you, enter what reached the bank and what it kept.')}</p>
    <label for="v2-pp">${L('Πλατφόρμα','Platform')}</label><select id="v2-pp">${ps.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · ${L('χρωστάει','owes')} ${m(b.deliv[p.id]||0)}</option>`).join('')}</select>
    <label for="v2-pr">${L('Μπήκαν στην τράπεζα','Received in the bank')}</label><input id="v2-pr" inputmode="decimal" placeholder="0">
    <label for="v2-pf">${L('Κράτησε η πλατφόρμα (προμήθεια)','Kept by the platform (fee)')}</label><input id="v2-pf" inputmode="decimal" placeholder="0">
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.savePayout()">${L('Αποθήκευση','Save')}</button></div>`);
  },
  savePayout(){
    const pid=gv('v2-pp'),rec=num(gv('v2-pr')),fee=num(gv('v2-pf'));
    if(rec<=0&&fee<=0){notify(L('Γράψε ποσό','Enter an amount'),'danger');return;}
    const p=cfg().platforms.find(x=>x.id===pid);
    if(rec>0)addMove({type:'payout',from:'d:'+pid,to:'bank',amount:rec,platform:pid});
    if(fee>0){
      addMove({type:'fee',from:'d:'+pid,amount:fee,platform:pid});
      const e=DB.expenses();e.push({id:uid(),date:today(),time:timeNow(),supplier:p?p.name:pid,type:'Λειτουργικά',pay:'Delivery',inv:'',amount:r2(fee)});DB.saveExpenses(e);
    }
    closeSheet();notify(L('✓ Αποθηκεύτηκε','✓ Saved'));render();
  },
  saveSetup(){
    const b=balances(),c=num(gv('v2-op-cash')),k=num(gv('v2-op-bank'));
    const dc=r2(c-b.cash),dk=r2(k-b.bank);
    if(dc)addMove(dc>0?{type:'opening',to:'cash',amount:dc}:{type:'opening',from:'cash',amount:-dc});
    if(dk)addMove(dk>0?{type:'opening',to:'bank',amount:dk}:{type:'opening',from:'bank',amount:-dk});
    const cf=cfg();cf.setupDone=true;saveCfg(cf);
    notify(L('✓ Τα ταμεία ρυθμίστηκαν','✓ Boxes set'));V2.go('home');
  },
  togglePlat(i,on){const c=cfg();if(c.platforms[i])c.platforms[i].on=on;saveCfg(c);render();},
  addPlatSheet(){
    openSheet(`<h3>${L('Νέα πλατφόρμα','New platform')}</h3><label for="v2-np">${L('Όνομα','Name')}</label><input id="v2-np" placeholder="Uber Eats">
    <div class="bt"><button onclick="V2.closeSheet()">${L('Άκυρο','Cancel')}</button><button class="gold" onclick="V2.savePlat()">${L('Προσθήκη','Add')}</button></div>`);
  },
  savePlat(){
    const n=gv('v2-np').trim();if(!n)return;
    const c=cfg();const id=n.toLowerCase().replace(/[^a-z0-9α-ω]+/g,'-').replace(/^-|-$/g,'')||uid();
    if(c.platforms.some(p=>p.id===id)){notify(L('Υπάρχει ήδη','Already exists'),'danger');return;}
    c.platforms.push({id,name:n,on:true});saveCfg(c);closeSheet();render();
  },
  closeSheet,
  balances
};
function gv(id){const e=document.getElementById(id);return e?e.value:'';}

// return pill shown while a classic page is open
function retEl(){
  let b=document.getElementById('v2ret');
  if(!b){b=document.createElement('button');b.id='v2ret';b.type='button';b.onclick=()=>V2.back();document.body.appendChild(b);}
  b.textContent=L('← Πίσω στα ταμεία','← Back to the boxes');
  return b;
}
function showRet(){retEl().style.display='block';}
function hideRet(){const b=document.getElementById('v2ret');if(b)b.style.display='none';}

// banner on the classic home to try the new version
function tryBanner(){
  if(V2.enabled())return;
  const home=document.getElementById('page-home');
  if(!home||document.getElementById('v2try'))return;
  const d=document.createElement('div');d.id='v2try';
  d.innerHTML=`<div><b>${L('Νέα έκδοση (δοκιμαστική)','New version (beta)')}</b><div style="font-size:12px;color:#C9CCD1;margin-top:3px">${L('Μετρητά, Τράπεζα, Delivery και κλείσιμο ημέρας σε μία απλή οθόνη. Τα δεδομένα σου μένουν ίδια.','Cash, Bank, Delivery and day close on one simple screen. Your data stays the same.')}</div></div><button type="button">${L('Δοκίμασέ τη','Try it')}</button>`;
  d.querySelector('button').onclick=()=>V2.open();
  home.insertBefore(d,home.firstChild);
}

document.addEventListener('DOMContentLoaded',()=>{
  setTimeout(()=>{
    const ls=document.getElementById('license-screen');
    const licenseOpen=ls&&getComputedStyle(ls).display!=='none';
    if(V2.enabled()&&!licenseOpen)V2.open();else tryBanner();
  },60);
});
})();
