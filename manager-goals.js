// Figma 82:124. Shared tasks remain mounted when navigating.
(()=>{
 const stage=document.querySelector('.browser-stage');
 const view=document.createElement('section');view.id='hub-goals-design';view.className='hub-view goals-design';view.hidden=true;stage.append(view);
 const notch=document.createElement('button');notch.type='button';notch.className='rise-notch';notch.hidden=true;notch.setAttribute('aria-label','Нүүр рүү очих');
 notch.innerHTML='<svg class="notch-surface" aria-hidden="true"><path/></svg><span class="ai-face" aria-hidden="true"><i></i><i></i></span><span class="notch-summary">Өнөөдрийн зорилгоо хамтдаа биелүүлье.</span><span class="notch-details"><strong>THE RISE</strong><span>Хийх ажлаа төлөвлөхийн тулд дарна уу.</span><small>Нүүр рүү очих →</small></span>';
 document.querySelector('.main-column').append(notch);
 notch.onclick=()=>{workspaceSelect('profile');document.querySelector('#rise-ai-prompt').focus()};
 // Paint the entire notch silhouette once: no joined rectangles or corner seams.
 const paintNotch=()=>{const w=notch.clientWidth,h=notch.clientHeight;if(!w||!h)return;const svg=notch.querySelector('.notch-surface');svg.setAttribute('viewBox','0 0 '+(w+32)+' '+h);svg.querySelector('path').setAttribute('d','M0 0 H'+(w+32)+' C'+(w+23.16)+' 0 '+(w+16)+' 7.16 '+(w+16)+' 16 V'+(h-20)+' Q'+(w+16)+' '+h+' '+(w-4)+' '+h+' H36 Q16 '+h+' 16 '+(h-20)+' V16 C16 7.16 8.84 0 0 0 Z')};
 new ResizeObserver(paintNotch).observe(notch);
 function faceMood(){notch.dataset.mood=notch.dataset.reaction==='done'?'success':notch.dataset.reaction==='cancel'?'calm':document.activeElement?.matches('textarea,input:not([type=checkbox])')?'thinking':notch.matches(':hover,:focus-visible')?'happy':'idle'}
 notch.addEventListener('pointerenter',faceMood);notch.addEventListener('pointerleave',faceMood);document.addEventListener('focusin',faceMood);document.addEventListener('focusout',()=>requestAnimationFrame(faceMood));
 let reactionTimer;document.querySelector('.task-stack').addEventListener('click',e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(!['done','cancel'].includes(action))return;clearTimeout(reactionTimer);notch.dataset.reaction=action;faceMood();notch.querySelector('.notch-summary').textContent=action==='done'?'Ажлын төлөв шинэчлэгдлээ. Сайн ажиллалаа!':'Ажлын төлөв шинэчлэгдлээ.';reactionTimer=setTimeout(()=>{delete notch.dataset.reaction;faceMood();notch.querySelector('.notch-summary').textContent='Өнөөдрийн зорилгоо хамтдаа биелүүлье.'},2400)});
 let period='week',metric='revenue',chosen=1,all=false;
 const labels={today:'Өнөөдөр',week:'7 хоног',month:'Энэ сар'},metrics={revenue:'Орлогоор харах',tasks:'Ажлаар харах',students:'Сурагчдын тоогоор харах'};
 // Real calendar (Ulaanbaatar): figures are per day of the current month, "today" is the real date and days still
 // ahead stay empty. The first version was pinned to 16 October 2026 (week 12–18, October weekdays).
 const goalDay=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ulaanbaatar',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));
 const goalY=goalDay.year,goalM=goalDay.month,goalToday=goalDay.day,goalMonthDays=new Date(Date.UTC(goalY,goalM,0)).getUTCDate();
 const goalWeekday=d=>(new Date(Date.UTC(goalY,goalM-1,d)).getUTCDay()+6)%7,goalPad=n=>String(n).padStart(2,'0');
 const goalWeek=Array.from({length:7},(_,i)=>goalToday-goalWeekday(goalToday)+i),goalMonthWeek=d=>Math.min(3,Math.floor((d-1)/7));
 const goalDate=d=>{const x=new Date(Date.UTC(goalY,goalM-1,d));return goalPad(x.getUTCMonth()+1)+'.'+goalPad(x.getUTCDate())},goalYmd=d=>goalY+'.'+goalPad(goalM)+'.'+goalPad(d);
 const goalEmptyDay=d=>({day:d,amount:0,count:0,tasks:0});
 chosen=goalWeekday(goalToday);
 const names=['Даваа','Мягмар','Лхагва','Пүрэв','Баасан','Бямба','Ням'];
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // Own figures (owner request 2026-11-28): the employee's enrolments this month from the real student list in manager.js
 // (enrolled leads and the payments recorded in Анги) per Ulaanbaatar day — income and number of new students.
 // Finished tasks of past days are not stored, so only today's come from the task cards (dailyStats).
 const goalMonthKey=goalY+'.'+goalPad(goalM)+'.',goalOwn=()=>window.RISE_GOAL_SELF_STUDENTS?.()||(typeof students!=='undefined'?students:[]);
 // Income belongs to the day a payment was made, a new student to the day they registered.
 const _F_goalPayDay33=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}),goalPayDay=at=>_F_goalPayDay33.format(new Date(at)).replaceAll('-','.');
 const goalInDays=(ymd,days)=>String(ymd||'').startsWith(goalMonthKey)&&days.has(Number(ymd.slice(-2)));
 const goalPayments=(list,days)=>list.flatMap(s=>(s.payments||[]).filter(p=>goalInDays(goalPayDay(p.recordedAt),days)).map(p=>({student:s,amount:Number(p.amount)||0,method:p.method||'—',date:goalPayDay(p.recordedAt)})));
 // Default personal targets for today, this week and this month — the same ones the leaders' views add up per manager.
 // A leader can set a person's own income and student targets (manager-targets.js).
 const goalTargets={get revenue(){return window.RISE_MY_TARGETS?.revenue||[1000000,3000000,8000000]},tasks:[4,20,80],get students(){return window.RISE_MY_TARGETS?.students||[2,6,15]}};
 const goalOwnDays=()=>{const mine=goalOwn();return Array.from({length:goalMonthDays},(_,i)=>{const day=i+1,one=new Set([day]);if(day>goalToday)return goalEmptyDay(day);return {day,amount:goalPayments(mine,one).reduce((n,p)=>n+p.amount,0),count:mine.filter(s=>goalInDays(s.registered,one)).length,tasks:0}})};
 let previewDays=goalOwnDays();
 function dailyStats(m){const context=window.RISE_GOAL_OWNER_CONTEXT?.();if(context?.targets){const d=previewDays.find(day=>day.day===goalToday)||goalEmptyDay(goalToday),target=context.targets[m][0],value=m==='revenue'?d.amount:m==='tasks'?d.tasks:d.count,pct=target?Math.round(value/target*100):0;return {value,pct,fill:Math.min(100,Math.max(0,pct)),caption:(context.targetsSet===false?'Түр зорилт: ':'Зорилт: ')+Number(target).toLocaleString('en-US')+(m==='revenue'?'₮':m==='tasks'?' ажил':' бүртгэл')+' · '+pct+'% биелсэн'};}const day=previewDays.find(d=>d.day===goalToday)||goalEmptyDay(goalToday),previous=previewDays.find(d=>d.day===goalToday-1)||goalEmptyDay(goalToday-1);if(m==='revenue'){const target=goalTargets.revenue[0],pct=Math.round(day.amount/target*100);return {value:day.amount,pct,fill:Math.min(100,pct),caption:(window.RISE_MY_TARGETS?'Зорилт: ':'Түр зорилт: ')+target.toLocaleString('en-US')+'₮ · '+pct+'% биелсэн'};}
 if(m==='tasks'){const cards=[...document.querySelectorAll('.task-card[data-task]:not(.cancelled)')],extra=cards.filter(c=>c.querySelector('.task-head small')?.textContent.trim()!=='My Task').length,target=4+extra,done=cards.filter(c=>c.classList.contains('finished')).length,pct=Math.round(done/target*100);return {value:done,pct,fill:Math.min(100,pct),caption:done+' / '+target+' ажил · Өдрийн 4 үндсэн + удирдлагын '+extra+' ажил'}}
 const change=previous.count?Math.round((day.count-previous.count)/previous.count*100):null,label=change===null?(day.count?'Өмнөх өдөр 0 сурагч · Өнөөдөр '+day.count:'Өмнөх өдөртэй ижил'):change===0?'Өмнөх өдөртэй ижил':('Өмнөх өдрөөс '+Math.abs(change)+'% '+(change>0?'их':'бага'));return {value:day.count,pct:change,fill:day.count/Math.max(1,day.count,previous.count)*100,caption:label+' · Өмнөх өдөр '+previous.count+' сурагч'}
 }
 // A leader opening one person (row in the table, Манай баг → Зорилгын явц, rankings): the person's own goal sheet —
 // income against the day / week / month targets, what is still missing, the pace needed, registrations and tasks.
 const goalMoney=n=>Number(n||0).toLocaleString('en-US')+'₮';
 function goalManagerSheet(m,ctx,roleLabel){
  const sheet=document.createElement('section');sheet.className='goal-manager-sheet';sheet.setAttribute('aria-label',m.name+' — зорилгын явц');
  const spans=[d=>d.day===goalToday,d=>goalWeek.includes(d.day),d=>d.day<=goalToday],sum=(key,f)=>previewDays.filter(f).reduce((n,d)=>n+(Number(d[key])||0),0);
  const targets=ctx.targets,temporary=!m.targets;
  const tiles=['Өнөөдөр','7 хоног','Энэ сар'].map((label,i)=>{const v=sum('amount',spans[i]),goal=targets.revenue[i],pct=goal?Math.round(v/goal*100):0,left=Math.max(0,goal-v);return '<div class="gms-tile'+(i===2?' is-month':'')+'"><small>'+label+'</small><strong>'+goalMoney(v)+'</strong><div class="gms-track" aria-hidden="true"><span style="width:'+Math.min(100,pct)+'%"></span></div><p><b>'+pct+'%</b> · зорилт '+goalMoney(goal)+'</p><p class="gms-left'+(left?'':' is-done')+'">'+(left?goalMoney(left)+' дутуу':'Зорилт биелсэн')+'</p></div>'}).join('');
  const month=sum('amount',spans[2]),monthLeft=Math.max(0,targets.revenue[2]-month),daysLeft=Math.max(1,goalMonthDays-goalToday+1),regs=sum('count',spans[2]),regGoal=targets.students[2],done=sum('tasks',spans[2]);
  const avg=goalToday?Math.round(month/goalToday):0,forecast=avg*goalMonthDays;
  sheet.innerHTML='<header><span class="gms-avatar" aria-hidden="true" data-staff-face="'+esc(m.id||'')+'">'+esc(m.initial||'?')+'</span><div class="gms-who"><strong>'+esc(m.name)+'</strong><span>'+esc(roleLabel)+' · '+esc(m.branch||'')+(temporary?' · <em>Зорилт тавиагүй (түр зорилт)</em>':'')+'</span></div><div class="gms-actions"></div></header>'
   +'<div class="gms-tiles">'+tiles+'</div>'
   +'<div class="gms-facts"><div><small>Сарын үлдсэн</small><strong>'+(monthLeft?goalMoney(monthLeft):'Биелсэн')+'</strong><span>'+(monthLeft?daysLeft+' өдөр үлдсэн · өдөрт '+goalMoney(Math.ceil(monthLeft/daysLeft)):'Сарын зорилт биелсэн')+'</span></div>'
   +'<div><small>Сарын таамаг</small><strong>'+goalMoney(forecast)+'</strong><span>Өдрийн дундаж '+goalMoney(avg)+'</span></div>'
   +'<div><small>Шинэ бүртгэл (сар)</small><strong>'+regs+' / '+regGoal+'</strong><span>'+(regGoal?Math.round(regs/regGoal*100):0)+'% биелсэн</span></div>'
   +'<div><small>Дууссан ажил (сар)</small><strong>'+done+'</strong><span>Системд бүртгэгдсэн</span></div></div>';
  const actions=sheet.querySelector('.gms-actions'),add=(label,fn,cls)=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(cls)b.className=cls;b.onclick=fn;actions.append(b)};
  add('← Буцах',()=>window.RISE_ROLE_RETURN_BRANCH(),'gms-back');
  if(window.RISE_ROLE_TASK)add('Ажил даалгах',()=>window.RISE_ROLE_TASK(m.id));
  if(window.RISE_SET_TARGETS)add('Зорилт тавих',()=>window.RISE_SET_TARGETS(m),'gms-primary');
  return sheet;
 }
 window.addEventListener('rise-goal-open-person',()=>{period='month';all=true;chosen=goalMonthWeek(goalToday)});
 function buckets(){return period==='today'?[previewDays.filter(d=>d.day===goalToday)]:period==='week'?goalWeek.map(day=>previewDays.filter(d=>d.day===day)):Array.from({length:4},(_,i)=>previewDays.filter(d=>d.day<=goalMonthDays&&goalMonthWeek(d.day)===i))}
 function values(){if(period==='today')return [dailyStats(metric).value];return buckets().map(ds=>ds.reduce((sum,d)=>sum+(metric==='revenue'?d.amount:metric==='tasks'?d.tasks:d.count),0))}
 function metricTotal(m,ownerContext){const n=period==='today'?dailyStats(m).value:buckets().flat().reduce((sum,d)=>sum+(m==='revenue'?d.amount:m==='tasks'?d.tasks:d.count),0);return Number(n).toLocaleString('en-US')+(m==='revenue'?'₮':m==='tasks'?' ажил':ownerContext?.managerRows?' бүртгэл':' сурагч')}
 function miniMetric(m){if(period==='today'){const stat=dailyStats(m),label=stat.pct===null?'Шинэ':(m==='students'&&stat.pct>0?'+':'')+stat.pct+'%';return '<span class="goal-metric-mini goal-metric-percent" title="'+esc(stat.caption)+'">'+label+'</span>'}const series=buckets().map(ds=>ds.reduce((sum,d)=>sum+(m==='revenue'?d.amount:m==='tasks'?d.tasks:d.count),0)),peak=Math.max(1,...series),step=84/series.length;return '<span class="goal-metric-mini" aria-hidden="true"><svg viewBox="0 0 96 44">'+series.map((n,i)=>{const h=Math.max(3,n/peak*32);return '<rect x="'+(6+i*step+step*.2)+'" y="'+(38-h)+'" width="'+Math.min(12,step*.6)+'" height="'+h+'" rx="3"/>'}).join('')+'</svg></span>'}
 // The three period cards: what came in, the target, and how it stands against the pace needed by today (2026-12-22, owner
 // request: every card was the same white box with a small ring, so nothing told them apart).
 // state: done = target reached, good = on pace, mid = a little behind, low = far behind, idle = nothing yet today.
 function periodFigure(i,ownerContext){
  const key=metric==='revenue'?'amount':metric==='tasks'?'tasks':'count',sum=f=>previewDays.filter(f).reduce((n,d)=>n+(Number(d[key])||0),0);
  let value,target;
  if(ownerContext){value=sum(i===0?d=>d.day===goalToday:i===1?d=>goalWeek.includes(d.day):d=>d.day<=goalMonthDays);target=ownerContext.targets?.[metric]?.[i]||({revenue:[1000000,3000000,8000000],tasks:[4,20,80],students:[2,6,15]}[metric][i])}
  else{value=dailyStats(metric).value+(i===0?0:sum(i===1?d=>goalWeek.includes(d.day)&&d.day!==goalToday:d=>d.day<goalToday));target=goalTargets[metric][i]}
  const pct=target?Math.round(value/target*100):0,pace=i===1?(goalWeekday(goalToday)+1)/7*100:goalToday/goalMonthDays*100;
  const state=pct>=100?'done':i===0?(pct>0?'mid':'idle'):pct>=pace?'good':pct>=pace*.6?'mid':'low';
  return {value,target,pct,state,left:Math.max(0,target-value)};
 }
 const barWhen=i=>{const now=period==='month'?goalMonthWeek(goalToday):goalWeekday(goalToday);return i<now?'past':i===now?'now':'ahead'};
 const goalUnit=(n,unit)=>Number(n||0).toLocaleString('en-US')+(metric==='revenue'?'₮':' '+unit);
 function render(){
 const ownerContext=window.RISE_GOAL_OWNER_CONTEXT?.();previewDays=(ownerContext?.days||goalOwnDays()).map(d=>d.day>goalToday?goalEmptyDay(d.day):d);const goalStudents=ownerContext?.students||window.RISE_GOAL_SELF_STUDENTS?.()||students;
 const nums=values(),max=Math.max(...nums,1),suffix=metric==='revenue'?'₮':metric==='tasks'?'ажил':ownerContext?.managerRows?'бүртгэл':'сурагч';
 const cardDates=[goalDate(goalToday)+'.'+goalY,goalDate(goalWeek[0])+'–'+goalDate(goalWeek[6])+'.'+goalY,goalPad(goalM)+'.01–'+goalPad(goalM)+'.'+goalPad(goalMonthDays)+'.'+goalY];
 view.dataset.goalMetric=metric;
 view.innerHTML='<div class="goal-periods" role="group" aria-label="Зорилгын хугацаа">'+Object.keys(labels).map((p,i)=>{const f=periodFigure(i,ownerContext);return '<button data-period="'+p+'" data-state="'+f.state+'" aria-pressed="'+(p===period)+'"><span class="goal-ring" style="--progress:'+Math.min(100,Math.max(0,f.pct))+'%"><b>'+f.pct+'%</b></span><span class="goal-period-copy"><strong>'+labels[p]+'</strong><b class="goal-period-value">'+goalUnit(f.value,suffix)+'</b><small>Зорилт '+goalUnit(f.target,suffix)+'</small><em>'+(f.left?goalUnit(f.left,suffix)+' дутуу':'Зорилт биелсэн')+'</em><small class="goal-period-date">'+cardDates[i]+'</small></span></button>'}).join('')+'</div><div class="goal-connector '+period+'"></div><div class="goal-chart-panel"><header class="goal-chart-head"><span>'+({revenue:'Орлого',tasks:'Дууссан ажил',students:ownerContext?.managerRows?'Шинэ бүртгэл':'Шинэ сурагч'}[metric])+' · '+labels[period]+'</span><strong>'+goalUnit(nums.reduce((n,v)=>n+v,0),suffix)+'</strong></header><div class="goal-chart"></div><div class="goal-metrics" role="group" aria-label="Зорилгын үзүүлэлт">'+Object.keys(metrics).map(m=>'<button data-metric="'+m+'" aria-pressed="'+(m===metric)+'"><span class="goal-metric-icon" aria-hidden="true">'+({revenue:'<svg viewBox="0 0 24 24"><path d="M7 17 17 7M9 7h8v8"/></svg>',tasks:'<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',students:'<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v2"/></svg>' }[m])+'</span><span class="goal-metric-label">'+({revenue:'Орлого',tasks:'Дууссан ажил',students:ownerContext?.managerRows?'Шинэ бүртгэл':'Шинэ сурагч'}[m])+'<small>'+metricTotal(m,ownerContext)+'</small></span>'+miniMetric(m)+'</button>').join('')+'</div></div><div class="goal-details"><header><h2></h2><button class="goal-all">'+(all?'Сонгосон хэсэг':'Бүгдийг харах')+'</button></header><div class="goal-records"></div><p class="goal-demo"></p></div>';
 const chart=view.querySelector('.goal-chart');chart.style.setProperty('--bar-count',String(nums.length));
 const surface=document.createElementNS('http://www.w3.org/2000/svg','svg');surface.classList.add('goal-surface');surface.setAttribute('aria-hidden','true');surface.innerHTML='<path/>';view.prepend(surface);
 requestAnimationFrame(paintGoalSurface);
 if(period==='today'){
 const stat=dailyStats(metric);chart.innerHTML='<div class="goal-today-summary"><small>'+({revenue:'Өнөөдрийн орлого',tasks:'Өнөөдрийн дууссан ажил',students:'Өнөөдрийн сурагчид'}[metric])+'</small><strong>'+Number(stat.value).toLocaleString('en-US')+' <span>'+suffix+'</span></strong><div class="goal-today-track" aria-hidden="true"><span style="width:'+stat.fill+'%"></span></div><p class="goal-today-reference">'+esc(stat.caption)+'</p></div>';
 }else{
 const pointNames=nums.map((_,i)=>period==='today'?'Өнөөдөр':period==='month'?(i+1)+'-р 7 хоног':['Да','Мя','Лха','Пү','Ба','Бя','Ня'][i]);
 chart.innerHTML='<div class="goal-axis">'+[max,max*2/3,max/3,0].map(n=>'<span>'+(metric==='revenue'?(n===0?'0':n<1000?'':window.RISE_APP?.on()?Math.round(n).toLocaleString('en-US'):n>=1e6?Number((n/1e6).toFixed(2))+' сая':Math.round(n/1000)+' мян'):Math.round(n))+'</span>').join('')+'</div><div class="goal-bars" aria-label="'+(period==='month'?'Сарын үзүүлэлт долоо хоногоор':'7 хоногийн үзүүлэлт өдрөөр')+'">'+nums.map((n,i)=>'<button data-point="'+i+'" data-empty="'+(n===0)+'" data-when="'+barWhen(i)+'" aria-pressed="'+(chosen===i)+'" aria-label="'+pointNames[i]+': '+n+' '+suffix+'"><span style="height:'+(n?Math.max(14,n/max*200):6)+'px"><b class="goal-bar-value">'+Number(n).toLocaleString('en-US')+(metric==='revenue'?'₮':'')+'</b></span><small>'+(period==='month'?'<span>'+(i+1)+'-р</span><span>7 хоног</span>':pointNames[i])+'</small></button>').join('')+'</div>';
 }
 view.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=b.dataset.period;chosen=period==='week'?goalWeekday(goalToday):period==='month'?goalMonthWeek(goalToday):0;all=false;render()});
 view.querySelectorAll('[data-metric]').forEach(b=>b.onclick=()=>{metric=b.dataset.metric;render()});
 view.querySelectorAll('[data-point]').forEach(b=>b.onclick=()=>{chosen=Number(b.dataset.point);all=false;render()});
 view.querySelector('.goal-all').hidden=period==='today';
 view.querySelector('.goal-all').onclick=()=>{all=!all;render()};
 const title=period==='today'?'Өнөөдрийн':period==='month'?(chosen+1)+'-р долоо хоногийн':names[chosen]+' гарагийн';
 view.querySelector('h2').textContent=period==='today'?'Өнөөдрийн '+({revenue:'орлого',tasks:'ажил',students:'сурагчид'}[metric]):(all?labels[period]+' —':title)+' '+({revenue:'орлогын',tasks:'ажлын',students:'сурагчдын'}[metric])+' дэлгэрэнгүй';
 if(period!=='today'&&metric==='revenue'){const amount=all?nums.reduce((sum,n)=>sum+n,0):nums[chosen];view.querySelector('h2').append(' — '+Number(amount).toLocaleString('en-US')+'₮')}
 const rows=view.querySelector('.goal-records');
 const days=all?buckets().flat():buckets()[chosen];
 // on a phone the year does not fit beside the amounts
 const shortDay=d=>window.RISE_APP?.on()?String(d).replace(/^\d{4}[.-]/,'').replace('-','.'):d;
 const goalRole=m=>m.rank===3?'Салбарын захирал':m.rank===2?'Ахлах менежер':'Менежер';
 if(ownerContext?.teamMember)view.querySelector('.goal-details').prepend(goalManagerSheet(ownerContext.teamMember,ownerContext,goalRole(ownerContext.teamMember)));
 if(ownerContext?.managerRows){
 const selectedDays=new Set(days.map(d=>d.day)),sel=ownerContext.selectedManager;
 const role=goalRole;
 const regs=(list)=>list.filter(s=>goalInDays(s.registered,selectedDays));
 const doneOf=m=>(window.RISE_ROLE_DONE_TASKS?.(m.id)||[]).map(t=>({...t,date:goalPayDay(t.completed_at)})).filter(t=>goalInDays(t.date,selectedDays));
 const empty=(a,b)=>'<div class="role-goal-empty"><strong>'+a+'</strong><span>'+(b||'Өөр өдөр эсвэл хугацаа сонгоно уу.')+'</span></div>';
 if(sel){
 view.querySelector('.goal-details').prepend(goalManagerSheet(sel,ownerContext,role(sel)));
 if(metric==='tasks'){const list=doneOf(sel).sort((a,b)=>b.date.localeCompare(a.date));rows.classList.add('goal-done-records');rows.innerHTML='<div class="goal-table-head"><span>Он сар</span><span>Дууссан ажил</span></div>'+list.map(t=>'<div class="goal-table-row"><span>'+esc(shortDay(t.date))+'</span><strong>'+esc(t.title)+'</strong></div>').join('')+(list.length?'':empty('Энэ хугацаанд дууссан ажил алга'))+'<div class="goal-payment-total"><span>Нийт</span><strong>'+list.length+' ажил</strong></div>';}
 else if(metric==='students'){const list=regs(sel.students).sort((a,b)=>String(b.registered).localeCompare(String(a.registered)));rows.classList.add('goal-payment-records');rows.innerHTML='<div class="goal-table-head"><span>Бүртгэсэн</span><span>Сурагч / сургалт</span><span>Төлбөр</span><span>Төлсөн</span></div>'+list.map(s=>'<div class="goal-table-row" role="link" tabindex="0" data-open-student="'+esc(s.id)+'" aria-label="'+esc(s.name)+' — Сурагчийн мэдээлэл"><span>'+esc(shortDay(s.registered))+'</span><span class="goal-payment-description"><strong>'+esc(s.name)+'</strong><small>'+esc(s.course||'')+'</small></span><span>'+Number(s.total||0).toLocaleString('en-US')+'₮</span><strong>'+Number(s.paid||0).toLocaleString('en-US')+'₮</strong></div>').join('')+(list.length?'':empty('Энэ хугацаанд шинэ бүртгэл алга'))+'<div class="goal-payment-total"><span>Нийт</span><strong>'+list.length+' бүртгэл</strong></div>';}
 else{
 const records=goalPayments(sel.students,selectedDays).map(p=>({...p,name:p.student.name,course:p.student.course})).sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'mn'));
 rows.classList.add('goal-payment-records');rows.innerHTML='<div class="goal-table-head"><span>Он сар</span><span>Бүртгэл / сургалт</span><span>Төлбөрийн арга</span><span>Орлого</span></div>'+records.map(record=>'<div class="goal-table-row" role="link" tabindex="0" data-open-student="'+esc(record.student.id)+'" aria-label="'+esc(record.name)+' — Сурагчийн мэдээлэл"><span>'+esc(shortDay(record.date))+'</span><span class="goal-payment-description"><strong>'+esc(record.name)+'</strong><small>'+esc(record.course||'')+'</small></span><span>'+esc(record.method)+'</span><strong>'+Number(record.amount).toLocaleString('en-US')+'₮</strong></div>').join('');
 if(!records.length)rows.insertAdjacentHTML('beforeend',empty('Энэ хугацаанд орлого бүртгэгдээгүй'));
 const total=records.reduce((sum,r)=>sum+Number(r.amount||0),0);rows.insertAdjacentHTML('beforeend','<div class="goal-payment-total"><span>Нийт · '+records.length+' төлөлт</span><strong>'+total.toLocaleString('en-US')+'₮</strong></div>');}
 }else{
 // The column follows the chosen metric: income, finished tasks or new registrations of each person.
 const value=m=>metric==='revenue'?goalPayments(m.students,selectedDays).reduce((sum,p)=>sum+p.amount,0):metric==='tasks'?doneOf(m).length:regs(m.students).length;
 const show=n=>metric==='revenue'?Number(n).toLocaleString('en-US')+'₮':n+(metric==='tasks'?' ажил':' бүртгэл');
 const managers=ownerContext.managerRows.map(m=>({...m,value:value(m)})).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name,'mn'));
 rows.classList.add('goal-manager-records');rows.innerHTML='<div class="goal-table-head"><span>Менежер</span><span>Албан тушаал</span><span>Салбар</span><span>'+({revenue:'Орлого',tasks:'Дууссан ажил',students:'Шинэ бүртгэл'}[metric])+'</span></div>'+managers.map(m=>'<div class="goal-table-row" role="button" tabindex="0" data-open-manager="'+esc(m.id)+'" aria-label="'+esc(m.name)+' — Зорилгын явц харах"><span><i aria-hidden="true" data-staff-face="'+esc(m.id)+'">'+esc(m.initial)+'</i>'+esc(m.name)+'</span><span>'+esc(role(m))+'</span><span>'+esc(m.branch)+'</span><strong'+(m.value?'':' data-zero')+'>'+show(m.value)+' <b class="goal-row-open" aria-hidden="true">›</b></strong></div>').join('');
 rows.querySelectorAll('[data-open-manager]').forEach(row=>{const open=()=>window.RISE_ROLE_SHOW_GOAL(row.dataset.openManager);row.onclick=open;row.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}};});
 }
 }else if(metric==='tasks'){
 rows.innerHTML='<div class="goal-table-head"><span>Он сар</span><span>Дууссан ажил</span></div>'+days.map(d=>'<div class="goal-task-record"><span>'+goalYmd(d.day)+'</span><strong>'+(period==='today'?dailyStats('tasks').value:d.tasks)+' ажил</strong></div>').join('');
 }else{
 const picked=new Set(days.map(d=>d.day)),row=(s,paid,date)=>({...s,paid,date,avatarIndex:goalStudents.findIndex(x=>x.id===s.id)}),records=(metric==='revenue'?goalPayments(goalStudents,picked).map(p=>row(p.student,p.amount,p.date)):goalStudents.filter(s=>goalInDays(s.registered,picked)).map(s=>row(s,s.paid,s.registered))).sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,'mn'));
 rows.innerHTML='<div class="goal-table-head"><span>Нэр</span><span>Сургалт</span><span>Төлбөр</span><span>Төлсөн</span><span>Он сар</span></div>'+records.map(s=>'<div class="goal-table-row" role="link" tabindex="0" data-open-student="'+esc(goalStudents[s.avatarIndex]?.id||'')+'" aria-label="'+esc(s.name)+' — Сурагчийн мэдээлэл"><span><i class="student-illustration" style="--avatar-x:'+((s.avatarIndex%3)*50)+'%;--avatar-y:'+(Math.floor((s.avatarIndex%6)/3)*100)+'%" aria-hidden="true"></i>'+esc(s.name)+'</span><span>'+esc(s.course)+'</span><span>'+Number(s.total).toLocaleString()+'₮</span><strong>'+Number(s.paid).toLocaleString()+'₮</strong><span>'+esc(shortDay(s.date))+'</span></div>').join('');
 if(!records.length)rows.insertAdjacentHTML('beforeend','<p class="goal-demo">'+(metric==='revenue'?'Энэ хугацаанд орлого алга.':'Энэ хугацаанд бүртгэл алга.')+'</p>');
 }
 if(ownerContext){view.classList.add('goal-context-demo');view.querySelector('.goal-details>.goal-demo').textContent='';if(metric!=='tasks'&&!rows.querySelector('.goal-table-row'))rows.innerHTML='<div class="role-goal-empty"><strong>Энэ хугацаанд бүртгэл алга</strong><span>Өөр өдөр эсвэл хугацаа сонгоно уу.</span></div>';}else view.classList.remove('goal-context-demo');
 window.dispatchEvent(new Event('rise-goal-rendered'));
 }
 const oldSelect=workspaceSelect;workspaceSelect=function(key){oldSelect(key);view.hidden=key!=='goal';notch.hidden=key!=='goal';if(key==='goal'){document.querySelectorAll('.browser-stage>.hub-view').forEach(v=>v.hidden=v!==view);render();paintNotch();faceMood()}document.querySelectorAll('.figma-menu [data-hub]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.hub===key)))};selectHub=workspaceSelect;
 document.querySelectorAll('.figma-menu [data-hub]').forEach(b=>{if(b.dataset.hub!=='files')b.onclick=()=>workspaceSelect(b.dataset.hub)});
 window.addEventListener('rise-data-change',()=>{if(!view.hidden)render()});
 function paintGoalSurface(){
  if(view.hidden)return;const active=view.querySelector('.goal-periods [aria-pressed=true]'),panel=view.querySelector('.goal-chart-panel'),svg=view.querySelector('.goal-surface');if(!active||!panel||!svg)return;
  // offset geometry excludes hover transforms; one path owns the complete white surface.
  const local=e=>{let x=0,y=0;for(let n=e;n&&n!==view;n=n.offsetParent){x+=n.offsetLeft;y+=n.offsetTop}return {x,y,w:e.offsetWidth,h:e.offsetHeight}};
  const pr=local(panel),ar=local(active);
  const l=pr.x,r=pr.x+pr.w,y=pr.y,b=pr.y+pr.h,t=ar.x,tr=ar.x+ar.w,ty=ar.y,rad=17;
  let d='M'+(t+rad)+' '+ty+' H'+(tr-rad)+' Q'+tr+' '+ty+' '+tr+' '+(ty+rad);
  d+=tr>=r-1?' V'+(b-rad)+' Q'+r+' '+b+' '+(r-rad)+' '+b:' V'+(y-rad)+' Q'+tr+' '+y+' '+(tr+rad)+' '+y+' H'+(r-rad)+' Q'+r+' '+y+' '+r+' '+(y+rad)+' V'+(b-rad)+' Q'+r+' '+b+' '+(r-rad)+' '+b;
  d+=' H'+(l+rad)+' Q'+l+' '+b+' '+l+' '+(b-rad);
  d+=t<=l+1?' V'+(ty+rad)+' Q'+l+' '+ty+' '+(l+rad)+' '+ty:' V'+(y+rad)+' Q'+l+' '+y+' '+(l+rad)+' '+y+' H'+(t-rad)+' Q'+t+' '+y+' '+t+' '+(y-rad)+' V'+(ty+rad)+' Q'+t+' '+ty+' '+(t+rad)+' '+ty;
  svg.setAttribute('viewBox','0 0 '+view.clientWidth+' '+view.scrollHeight);svg.style.height=view.scrollHeight+'px';svg.querySelector('path').setAttribute('d',d+' Z');
 }
 new ResizeObserver(paintGoalSurface).observe(view);
 // Source uses three solid status dots, each 13px inside a 17px outline.
 const ownsTask=card=>['call','post'].includes(card.dataset.task)||selfTasks.some(t=>t.id===card.dataset.task&&(t.kind==='personal'||!t.sender&&!t.id.startsWith('incoming-')));
 const decorateActions=()=>document.querySelectorAll('.task-actions').forEach(actions=>{
  const card=actions.closest('.task-card'),own=ownsTask(card);card.dataset.owned=String(own);card.querySelector('.task-expand')?.replaceChildren();const yellow=actions.querySelector('[data-action=more]');if(yellow){yellow.hidden=!own;if(own){yellow.setAttribute('aria-label','Өөрийн ажлыг засах эсвэл хойшлуулах');yellow.title='Засах / хойшлуулах'}}
  const order=[['cancel','red'],['more','yellow'],['done','green']];
  order.forEach(([action,color])=>{const button=actions.querySelector('[data-action="'+action+'"]');if(!button||button.dataset.figmaDot)return;button.dataset.figmaDot=color;button.innerHTML='<img class="task-dot-ring" src="assets/figma/task-action-ring.svg" alt=""><img class="task-dot-fill" src="assets/figma/task-action-'+color+'.svg" alt="">';actions.append(button)});
 });decorateActions();new MutationObserver(decorateActions).observe(document.querySelector('.task-stack'),{childList:true});
 const editor=document.createElement('dialog');editor.id='own-task-editor';editor.innerHTML='<button type="button" class="dialog-close" aria-label="Хаах">×</button><h2>Ажлаа засах / хойшлуулах</h2><form><label>Гарчиг<input name="title" required maxlength="50"></label><label>Ажлын тайлбар<textarea name="description" rows="4" required maxlength="500"></textarea></label><label>Хийх хугацаа (заавал биш)<input name="due" type="date"></label><label>Дуусах цаг (заавал биш)<input name="dueTime" type="time"></label><button type="submit" class="save-button">Хадгалах</button></form>';document.body.append(editor);
 let editingCard=null;const editForm=editor.querySelector('form');editor.querySelector('.dialog-close').onclick=()=>editor.close();editor.addEventListener('click',e=>{if(e.target!==editor)return;const r=editor.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)editor.close()});
 const applyEdit=card=>{const id=card.dataset.task,edit=taskData[id]||{},record=selfTasks.find(t=>t.id===id);if(!ownsTask(card)){card.querySelector('.task-due')?.remove();return}if(edit.title){card.querySelector('h3').textContent=edit.title;card.querySelector('[data-action=cancel]').setAttribute('aria-label',edit.title+' цуцлах');card.querySelector('[data-action=done]').setAttribute('aria-label',edit.title+' дуусгах')};if(edit.description)card.querySelector('p').textContent=edit.description;const due=edit.due??record?.due,dueTime=edit.dueTime??record?.dueTime??'';let label=card.querySelector('.task-due');if(due){if(!label){label=document.createElement('small');label.className='task-due';card.querySelector('.task-actions').before(label)}label.textContent='Хийх хугацаа: '+due.replaceAll('-','.')+(dueTime?' · '+dueTime:'')}else label?.remove()};
 document.querySelectorAll('.task-card').forEach(applyEdit);new MutationObserver(()=>document.querySelectorAll('.task-card').forEach(applyEdit)).observe(document.querySelector('.task-stack'),{childList:true});
 document.querySelector('.task-stack').addEventListener('click',e=>{const button=e.target.closest('[data-action=more]');if(!button)return;const card=button.closest('.task-card');if(!ownsTask(card)){e.preventDefault();e.stopImmediatePropagation();return}e.preventDefault();e.stopImmediatePropagation();editingCard=card;const id=card.dataset.task,record=selfTasks.find(t=>t.id===id),edit=taskData[id]||{};editForm.elements.title.value=card.querySelector('h3').textContent;editForm.elements.description.value=card.querySelector('p').innerText;editForm.elements.due.value=edit.due??record?.due??'';editForm.elements.dueTime.value=edit.dueTime??record?.dueTime??'';editor.showModal()},true);
 editForm.onsubmit=e=>{e.preventDefault();if(!editingCard||!ownsTask(editingCard))return;const data=new FormData(editForm),title=String(data.get('title')).trim(),description=String(data.get('description')).trim(),due=String(data.get('due')),dueTime=String(data.get('dueTime')||'');if(!title||!description)return;const id=editingCard.dataset.task;if(window.RISE_PLANNER?.read().some(t=>t.id===id)){try{window.RISE_PLANNER.change(id,{title,description,due,dueTime});}catch(error){toast(error.message);return;}}taskData[id]={...taskData[id],title,description,due,dueTime,note:editingCard.querySelector('.task-reply')?.value??taskData[id]?.note??'',updatedAt:Date.now()};const record=selfTasks.find(t=>t.id===id);if(record){Object.assign(record,{title,description,due,dueTime});saveLocal('rise-self-tasks',selfTasks)}saveLocal('rise-manager-task-states',taskData);applyEdit(editingCard);editor.close();toast('Ажлын өөрчлөлт, хугацаа хадгалагдлаа')};
 const newTaskDialog=document.querySelector('#new-task-dialog');newTaskDialog.querySelector('h2').textContent='Шинэ ажил үүсгэх';newTaskDialog.querySelector('button[type=submit]').textContent='Ажил үүсгэх';const descriptionLabel=newTaskDialog.querySelector('[name=description]').parentElement;descriptionLabel.firstChild.textContent='Ажлын тайлбар';
})();

