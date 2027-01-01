// Recent income: every tuition payment recorded in Анги or at enrolment (the real student list from manager.js,
// owner request 2026-11-28) and the certificate payments confirmed on this device. Nothing is generated.
(()=>{
 const viewport=document.querySelector('.task-viewport');if(!viewport)return;
 const key='rise-income-receipts';let receipts=loadLocal(key,[]);if(!Array.isArray(receipts))receipts=[];
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=new Intl.DateTimeFormat('mn-MN',{timeZone:'Asia/Ulaanbaatar',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
 const _F_dateKey8=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}),dateKey=d=>_F_dateKey8.format(d);
 const card=document.createElement('section');card.className='recent-income';card.setAttribute('aria-label','Сүүлийн орлого');viewport.prepend(card);
 const dialog=document.createElement('dialog');dialog.className='recent-income-dialog';dialog.setAttribute('aria-labelledby','recent-income-title');document.body.append(dialog);
 const own=()=>window.RISE_GOAL_SELF_STUDENTS?.()||students;
 // Leaders collect almost nothing themselves, so the card stood empty for them: it also lists their team's payments.
 const all=()=>{const mine=own(),seen=new Set(mine.map(s=>s.id));return mine.concat((window.RISE_TEAM_ROSTER||[]).flatMap(m=>m.students||[]).filter(s=>!seen.has(s.id)&&seen.add(s.id)))};
 const tuition=()=>all().flatMap(s=>(s.payments||[]).filter(p=>Number(p.amount)>0&&Number.isFinite(Date.parse(p.recordedAt))).map(p=>({studentId:s.id,name:s.name,course:s.course,kind:'Сургалтын төлбөр'+(p.method?' · '+p.method:''),amount:Number(p.amount),recordedAt:p.recordedAt})));
 const active=()=>receipts.filter(r=>r&&!r.voided&&Number(r.amount)>0&&Number.isFinite(Date.parse(r.recordedAt))).concat(tuition()).sort((a,b)=>Date.parse(b.recordedAt)-Date.parse(a.recordedAt));
 window.RISE_RECENT_INCOME=active; // the wide look (desk-cheer.js) draws the same payments
 function studentLink(r){const s=students.find(s=>s.id===r.studentId)||students.find(s=>s.name===r.name);return s?' role="link" tabindex="0" data-open-student="'+esc(s.id)+'" aria-label="'+esc(s.name)+' — Сурагчийн мэдээлэл"':''}
 function portrait(r){const at=Math.max(0,students.findIndex(s=>s.name===r.name))%6;return '<span class="receipt-avatar student-illustration" style="--avatar-x:'+((at%3)*50)+'%;--avatar-y:'+(Math.floor(at/3)*100)+'%" aria-hidden="true"></span>'}
 function showAll(){const rows=active();dialog.innerHTML='<button class="dialog-close" type="button" aria-label="Хаах">×</button><h2 id="recent-income-title">Сүүлийн орлого</h2><div class="receipt-list">'+(rows.length?rows.map(r=>'<article'+studentLink(r)+'>'+portrait(r)+'<div><strong>'+esc(r.name)+'</strong><small>'+esc(r.course)+' · '+esc(r.kind)+'</small><time datetime="'+esc(r.recordedAt)+'">'+esc(fmt.format(new Date(r.recordedAt)))+'</time></div><b>+'+money(Number(r.amount))+'</b></article>').join(''):'<p class="receipt-empty">Орлого бүртгэгдээгүй байна.</p>')+'</div>';dialog.querySelector('.dialog-close').onclick=()=>dialog.close();dialog.showModal()}
 function render(){const rows=active(),last=rows[0],today=new Date(),days=Array.from({length:14},(_,i)=>{const d=new Date(today);d.setDate(d.getDate()-(13-i));return dateKey(d)}),totals=days.map(d=>rows.filter(r=>dateKey(new Date(r.recordedAt))===d).reduce((sum,r)=>sum+Number(r.amount),0)),max=Math.max(1,...totals);
  card.innerHTML='<header><h2><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m13 2-9 12h7l-1 8 10-13h-7z"/></svg>Сүүлийн орлого</h2><button type="button" class="recent-income-all">Бүгд ›</button></header><div class="income-spark" aria-label="Сүүлийн 14 хоногийн орлого">'+totals.map((n,i)=>'<span style="--income-height:'+Math.max(3,n/max*38)+'px" data-empty="'+(n===0)+'" title="'+days[i]+' · '+money(n)+'"></span>').join('')+'</div><footer'+(last?studentLink(last):'')+'><div class="income-latest">'+(last?portrait(last)+'<span><strong>'+esc(last.name)+'</strong><time datetime="'+esc(last.recordedAt)+'">'+esc(fmt.format(new Date(last.recordedAt)))+'</time></span>':'<span class="income-empty">Орлого бүртгэгдээгүй байна</span>')+'</div><strong class="income-amount">'+(last?'+'+money(Number(last.amount)):'—')+'</strong></footer>';
  card.querySelector('button').onclick=showAll;
 }
 function persist(){saveLocal(key,receipts);render();if(dialog.open){dialog.close();showAll()}}
 // Existing payment form remains the source of truth; capture before/after its save handler.
 document.querySelector('#certificate-payment-form').addEventListener('submit',()=>{
  if(!certificateStudent)return;const student={...certificateStudent},paymentKey=certificateKey(student),before={...certificatePayments[paymentKey]};
  queueMicrotask(()=>{const after=certificatePayments[paymentKey];if(!after||!Number.isInteger(after.fee)||after.fee<0)return;
   const existing=receipts.find(r=>r.paymentKey===paymentKey&&!r.voided);
   if(after.paid&&after.fee>0&&!before.paid&&!existing){receipts.push({id:'receipt-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),paymentKey,studentId:student.id,name:student.name,course:student.course,kind:'Сертификатын төлбөр',amount:after.fee,recordedAt:new Date().toISOString()});persist()}
   else if(existing&&(!after.paid||after.fee!==before.fee)){if(!after.paid||after.fee===0)existing.voided=true;else existing.amount=after.fee;existing.updatedAt=new Date().toISOString();persist()}
  });
 },true);
 window.addEventListener('storage',e=>{if(e.key===key){try{const data=JSON.parse(e.newValue||'[]');receipts=Array.isArray(data)?data:[];render()}catch{}}});
 window.addEventListener('rise-data-change',e=>{if(e.detail?.key==='rise-real-v1'){render();if(dialog.open){dialog.close();showAll()}}if(e.detail?.key===key){const data=loadLocal(key,[]);receipts=Array.isArray(data)?data:[];render();}});
 render();
})();
