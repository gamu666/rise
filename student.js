// Student portal of one signed-in student. Everything shown comes from the server function student_home() through class-store.js,
// which returns this student's own groups only. No payment gateway is connected: tuition is recorded by the manager.
// Icons: Lucide (ISC License, lucide.dev), inlined so the page needs no icon font or network request.
(()=>{
 if(sessionStorage.getItem('rise-demo-level')!=='student'){location.replace('staff');return;}
 const M=window.RISE_STUDENT_MODEL,$=s=>document.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const paths={
  home:'<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  book:'<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  wallet:'<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  user:'<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
  cap:'<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  bell:'<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  play:'<polygon points="6 3 20 12 6 21 6 3"/>',
  file:'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  close:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  calendar:'<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  pin:'<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  chevron:'<path d="m9 18 6-6-6-6"/>',
  back:'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  next:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  clock:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  card:'<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
  qr:'<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  phone:'<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  external:'<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'
 };
 const icon=(n,cls)=>'<svg class="student-icon'+(cls?' '+cls:'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[n]+'</svg>';

 // Dates are Asia/Ulaanbaatar calendar days in YYYY-MM-DD form.
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}).format(new Date());
 const WEEKDAYS=['Ням','Даваа','Мягмар','Лхагва','Пүрэв','Баасан','Бямба'];
 const utc=d=>new Date(d+'T00:00:00Z');
 const longDate=d=>{const t=utc(d);return (t.getUTCMonth()+1)+'-р сарын '+t.getUTCDate()+', '+WEEKDAYS[t.getUTCDay()];};
 // ISO timestamps are shown as the Ulaanbaatar calendar day; plain YYYY-MM-DD values stay as entered.
 const shortDate=v=>{const s=String(v??'');const day=s.includes('T')&&Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}).format(new Date(s)):s.slice(0,10);const d=M.date(day);return d?d.replaceAll('-','.'):'—';};
 const dueWhen=d=>daysUntil(d)<0?(-daysUntil(d))+' хоног хэтэрсэн':relative(d)+' төлөх';
 const dateRange=(a,b)=>{const x=shortDate(a),y=shortDate(b);return x===y?x:x+' – '+(x.slice(0,5)===y.slice(0,5)?y.slice(5):y);};
 const daysUntil=d=>Math.round((utc(d)-utc(today()))/86400000);
 const relative=d=>{const n=daysUntil(d);return n===0?'Өнөөдөр':n===1?'Маргааш':n===2?'Нөгөөдөр':n===-1?'Өчигдөр':n<0?(-n)+' хоногийн өмнө':n+' хоногийн дараа';};
 const addDays=(d,n)=>new Date(utc(d).getTime()+n*86400000).toISOString().slice(0,10);
 const monthDay=d=>(utc(d).getUTCMonth()+1)+'-р сарын '+utc(d).getUTCDate();
 const money=n=>new Intl.NumberFormat('en-US').format(n)+'₮';

 // `data` is what the server returned for this student; it is loaded before the first drawing and again after every change.
 let data=null,me={name:'',courses:[]},courses=[],loadedAt=0;
 const lessons=()=>data.lessons,records=()=>data.progress,attendance=()=>data.attendance;
 const schedule=()=>data.schedule.map(s=>({...s,day:s.date}));
 const enrollment=c=>data.enrollments[c?.id]||{};
 const practiceDone=c=>data.practice.filter(p=>p.courseId===c.id).reduce((n,p)=>n+p.hours,0);
 const examScore=(c,exam)=>data.exams.find(x=>x.courseId===c.id&&x.exam===exam)?.score??null;
 function finance(){const entries=courses.map(enrollment);if(!entries.length||!entries.every(e=>M.amount(e.total)!==null&&M.amount(e.paid)!==null))return null;const total=entries.reduce((n,e)=>n+e.total,0),paid=entries.reduce((n,e)=>n+e.paid,0),due=entries.reduce((n,e)=>n+Math.max(0,e.total-e.paid),0),dueDate=entries.filter(e=>e.total>e.paid).map(e=>M.date(e.dueDate)).filter(Boolean).sort()[0]||null;return {total,paid,due,percent:total?Math.min(100,Math.round(paid/total*100)):100,dueDate};}
 const paymentRows=()=>courses.flatMap(c=>(enrollment(c).payments||[]).map(p=>({...p,course:c.name}))).sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt));
 // Certificate: open once the teacher records a passed final exam; ordering is done with the manager.
 const C=window.RISE_CERTS;
 const certEligible=c=>(examScore(c,'final')??-1)>=C.PASS_SCORE;
 const graduated=()=>courses.filter(certEligible);
 const courseName=id=>courses.find(c=>c.id===id)?.name||'';
 const firstName=()=>me.name.split(' ').at(-1)||me.name;
 const photo=c=>'assets/student-portal/'+(/маникюр|сормуус|гоо сайхан|beauty/iu.test(c?.name||'')?'beauty':/экскаватор|ковш|дамп|оператор/iu.test(c?.name||'')?'machinery':'campus')+'.jpg';
 // Neutral person icon instead of a photo (no real or stock faces in the portal).
 const avatarUrl='assets/person.svg';
 const KIND={theory:['Онол','is-theory'],practice:['Дадлага','is-practice'],exam:['Шалгалт','is-exam']};
 const kindOf=s=>KIND[s.kind]||['Хичээл','is-theory'];
 // Course day N of M from the group's start and end dates.
 // A class without an end counts this student's own visits instead.
 function courseDay(c){if(c?.visits)return {day:Math.min(c.used,c.visits),total:c.visits,visits:true};const start=M.date(c?.starts),end=M.date(c?.ends);if(!start||!end)return null;const total=Math.round((utc(end)-utc(start))/86400000)+1,day=Math.min(total,Math.max(0,Math.round((utc(today())-utc(start))/86400000)+1));return {day,total,start,end};}
 const dayLabel=d=>!d?'':d.visits?d.day+' / '+d.total+' оролт':d.day<1?monthDay(d.start)+'-нд эхэлнэ':d.day+' / '+d.total+' дахь өдөр';

 const page=$('#student-content'),dialog=$('#student-dialog'),titleNode=$('#student-title'),subNode=$('#student-date'),backNode=$('#student-back');
 let view='home',chosen=null,filter='all',query='',toastTimer,cleanup=[];
 // Schedule card: first day of the visible 7-day window and the selected day (null = pick automatically).
 let schedStart=null,schedDay=null;
 function toast(text){const n=$('.student-toast');n.textContent=text;n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.hidden=true,3200);}
 const empty=(name,title,copy)=>'<div class="student-empty"><span class="student-empty-icon">'+icon(name)+'</span><strong>'+esc(title)+'</strong><p>'+esc(copy)+'</p></div>';
 const meter=(p,label)=>'<div class="student-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+p+'" aria-label="'+esc(label||'Хичээлийн ахиц')+'" style="--progress:'+p+'%"><i></i></div>';
 const kind=l=>(l.type==='video'?'Видео':'Унших материал');

 function open(title,html,wide){if(dialog.open)return false;dialog.classList.toggle('is-wide',wide===true);dialog.innerHTML='<header><h2>'+esc(title)+'</h2><button class="student-close" aria-label="Хаах">'+icon('close')+'</button></header>'+html;dialog.querySelector('.student-close').onclick=()=>dialog.close();dialog.showModal();return true;}
 dialog.addEventListener('close',()=>{if(!dialog.open)cleanup.splice(0).forEach(fn=>fn());});
 dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
 function navigate(next,id){view=next;chosen=id||null;query='';filter='all';render();scrollTo(0,0);}
 const nav=()=>[['home','Нүүр','home','Нүүр'],['courses','Сургалт','book','Миний сургалт'],['payments','Төлбөр','wallet','Төлбөр'],...(graduated().length?[['certificates','Сертификат','cap','Сертификат']]:[]),['profile','Профайл','user','Миний мэдээлэл']];

 function courseCard(c){const p=M.progress(lessons(),records(),c.id),d=courseDay(c);return '<button class="student-course" data-course="'+esc(c.id)+'"><span class="student-thumb" style="background-image:url('+photo(c)+')"></span><span class="student-course-copy"><strong>'+esc(c.name)+'</strong><small>'+esc(c.group)+(d?' · '+dayLabel(d):'')+'</small>'+meter(p.percent,c.name+' — хичээлийн ахиц')+'<small>'+p.done+' / '+p.total+' хичээл үзсэн</small></span>'+icon('chevron','student-chevron')+'</button>';}

 // Dashboard order: when/where is my next class, what do I study now, where am I in the course, what is left.
 // Week strip: every day is a button; the panel below lists the selected day's sessions.
 function scheduleCard(){
  const now=today(),all=schedule(),days=[...new Set(all.map(s=>s.day))].sort();
  if(!schedStart)schedStart=now;
  if(!schedDay)schedDay=all.some(s=>s.day===now)?now:(days.find(d=>d>=now&&d<addDays(schedStart,7))||now);
  const minStart=days.length&&days[0]<now?days[0]:now,maxStart=days.length?days[days.length-1]:now;
  const SHORT=['Ня','Да','Мя','Лх','Пү','Ба','Бя'],week=Array.from({length:7},(_,i)=>addDays(schedStart,i));
  const strip='<div class="student-week" role="group" aria-label="Өдөр сонгох">'+week.map(d=>{const items=all.filter(s=>s.day===d),k=items[0]?kindOf(items[0])[1]:'';return '<button type="button" data-sched-day="'+d+'" class="'+(d===now?'is-today ':'')+k+'" aria-pressed="'+(d===schedDay)+'" aria-label="'+esc(longDate(d)+(items.length?' — '+items.map(s=>kindOf(s)[0]).join(', '):' — хичээлгүй'))+'"><small>'+(d===now?'<span class="is-long">Өнөөдөр</span><span class="is-short">'+SHORT[utc(d).getUTCDay()]+'</span>':SHORT[utc(d).getUTCDay()])+'</small><b>'+utc(d).getUTCDate()+'</b><i></i></button>';}).join('')+'</div>';
  const legend='<div class="student-legend"><span class="is-theory"><i></i>Онол</span><span class="is-practice"><i></i>Дадлага</span><span class="is-exam"><i></i>Шалгалт</span></div>';
  const items=all.filter(s=>s.day===schedDay),rel=relative(schedDay),title=(['Өнөөдөр','Маргааш','Нөгөөдөр','Өчигдөр'].includes(rel)?rel+' · ':'')+WEEKDAYS[utc(schedDay).getUTCDay()]+', '+monthDay(schedDay);
  const next=all.find(s=>s.day>schedDay);
  const agenda=items.length
   ?'<ul class="student-agenda">'+items.map(s=>'<li class="'+kindOf(s)[1]+'"><span class="student-agenda-time">'+esc(s.time||'—')+(s.end?'<small>'+esc(s.end)+' хүртэл</small>':'')+'</span><span class="student-agenda-copy"><span class="student-kind '+kindOf(s)[1]+'">'+kindOf(s)[0]+'</span><strong>'+esc(s.title||courseName(s.courseId))+'</strong>'+(s.location?'<small class="student-with-icon">'+icon('pin')+esc(s.location)+'</small>':'')+'</span></li>').join('')+'</ul>'
   :'<div class="student-agenda-empty"><p>Энэ өдөр хичээлгүй.</p>'+(next?'<button type="button" class="student-text-link" data-sched-day="'+next.day+'">Дараагийн хичээл: '+esc(relative(next.day)+' · '+next.time)+icon('chevron')+'</button>':'')+'</div>';
  return '<section class="student-card student-schedule"><header class="student-card-head"><h2>Хичээлийн хуваарь</h2><div class="student-week-nav"><button type="button" class="student-icon-button" data-sched-week="-1" aria-label="Өмнөх 7 хоног"'+(schedStart<=minStart?' disabled':'')+'>'+icon('back')+'</button><span>'+esc(shortDate(week[0]).slice(5)+' – '+shortDate(week[6]).slice(5))+'</span><button type="button" class="student-icon-button" data-sched-week="1" aria-label="Дараагийн 7 хоног"'+(schedStart>=maxStart?' disabled':'')+'>'+icon('next')+'</button></div></header>'
   +strip+legend+'<div class="student-agenda-head"><h3>'+esc(title)+'</h3>'+(items.length?'<span>'+items.length+' хичээл</span>':'')+'</div>'+agenda+'</section>';
 }
 function resumeCard(){
  const all=lessons(),rec=records(),done=all.filter(l=>rec[l.id]?.complete===true).length,next=all.find(l=>!rec[l.id]?.complete),c=courses.find(c=>c.id===next?.courseId)||courses[0],percent=all.length?Math.round(done/all.length*100):0;
  if(!all.length)return '<section class="student-card student-resume"><span class="student-thumb" style="background-image:url('+photo(c)+')"></span><div class="student-resume-copy"><span class="student-label">Онлайн хичээл</span><strong>Багш хичээлээ оруулахад энд гарна</strong></div></section>';
  return '<section class="student-card student-resume"><span class="student-thumb is-lg" style="background-image:url('+photo(c)+')"></span><div class="student-resume-copy"><span class="student-label">'+(next?(done?'Үргэлжлүүлэх':'Эхлэх'):'Бүх хичээлээ үзсэн')+'</span><strong>'+esc((next||all[all.length-1]).title)+'</strong><small>'+esc(((next||all[0]).section||'')+' · '+kind(next||all[0]))+'</small>'+meter(percent)+'<small>'+done+' / '+all.length+' хичээл үзсэн</small></div><button class="student-button student-primary" data-lesson="'+esc((next||all[0]).id)+'">'+icon((next||all[0]).type==='video'?'play':'file')+(next?'Үзэх':'Дахин үзэх')+'</button></section>';
 }
 // The steps of a course, as text; the wide card and the phone page (student-phone.js) both draw them.
 const STEPS={theory:'Онол',safety:'Аюулгүй ажиллагааны шалгалт',practice:'Машин дээрх дадлага',final:'Төгсөлтийн шалгалт'};
 const journeyOf=c=>M.journey({day:today(),visits:c.visits?{used:c.used,total:c.visits}:null,sessions:schedule().filter(s=>s.courseId===c.id),safety:examScore(c,'safety'),final:examScore(c,'final'),hours:practiceDone(c),required:c.practice||0,pass:C.PASS_SCORE});
 const stepCopy=(c,s)=>s.id==='theory'?(c.visits?s.count+' / '+s.total+' оролт':s.total?s.count+' / '+s.total+' хичээл явагдсан':'Хуваарь хараахан гараагүй'):s.id==='practice'?(s.total?s.count+' / '+s.total+' цаг':s.count?s.count+' цаг':'Багштай хамт бодит машин дээр'):s.score===null?C.PASS_SCORE+' оноо ба түүнээс дээш тэнцэнэ':s.score+' оноо · '+(s.done?'Тэнцсэн':'Тэнцээгүй — дахин шалгуулна');
 // Course path: theory -> safety test -> practice on the machine -> final exam -> certificate.
 function journeyCard(c,wide){
  const d=courseDay(c),j=journeyOf(c);
  const steps=j.steps.map(s=>'<li class="'+(s.done?'is-done':s.now?'is-now':'')+'"><span class="student-step">'+(s.done?icon('check'):'')+'</span><span><strong>'+STEPS[s.id]+(s.now&&(!d||d.visits||d.day>0)?' <em>Одоо</em>':'')+'</strong><small>'+esc(stepCopy(c,s))+'</small></span></li>').join('')
   +'<li class="'+(certEligible(c)?'is-now':'')+'"><span class="student-step">'+icon('cap')+'</span><span><strong>Сертификат</strong><small>'+(certEligible(c)?'Төгсөлтийн шалгалтад тэнцсэн':'Төгсөлтийн шалгалтад тэнцсэний дараа')+'</small>'+(certEligible(c)?'<button class="student-text-link" data-nav="certificates">Сертификат'+icon('chevron')+'</button>':'')+'</span></li>';
  return '<section class="student-card student-journey'+(wide?' is-wide':'')+'"><header class="student-card-head"><h2>Сургалтын явц</h2><span>'+esc(dayLabel(d))+'</span></header>'+(d?meter(Math.round(d.day/d.total*100),'Сургалтын хугацааны явц'):'')+'<ol>'+steps+'</ol></section>';
 }
 function statCards(){
  const f=finance(),att=attendance(),present=att.filter(a=>a.present).length,req=courses.reduce((n,c)=>n+(c.practice||0),0),done=courses.reduce((n,c)=>n+practiceDone(c),0),pr=req?{required:req,done}:null;
  // Compact list: one row per figure, each with what it means and what to do.
  const row=(name,label,main,sub,extra,cls)=>'<li class="'+(cls||'')+'"><span class="student-status-icon">'+icon(name)+'</span><span class="student-status-copy"><small>'+label+'</small><strong>'+main+'</strong><span>'+sub+'</span>'+(extra||'')+'</span></li>';
  const dueSoon=f&&f.due>0&&f.dueDate&&daysUntil(f.dueDate)<=7;
  return '<section class="student-card student-status"><header class="student-card-head"><h2>Миний байдал</h2></header><ul>'
   +(f?row('wallet','Төлбөрийн үлдэгдэл',f.due>0?money(f.due):'Бүрэн төлсөн',f.due>0?(f.dueDate?dueWhen(f.dueDate)+' · '+monthDay(f.dueDate):'Нийт '+money(f.total)):'Нийт '+money(f.total),f.due>0?'<button class="student-text-link" data-nav="payments">Дэлгэрэнгүй'+icon('chevron')+'</button>':'',dueSoon?'is-alert':''):row('wallet','Төлбөр','—','Мэдээлэл ирээгүй'))
   +(att.length?row('calendar','Ирц',Math.round(present/att.length*100)+'%',att.length+' хичээлээс '+present+'-д ирсэн',meter(Math.round(present/att.length*100),'Ирцийн хувь')):row('calendar','Ирц','—','Бүртгэл эхлээгүй'))
   +(pr?row('clock','Дадлагын цаг',pr.done+' / '+pr.required+' цаг',pr.done?'Машин дээр ажилласан':'Дадлага эхлээгүй',meter(Math.min(100,Math.round(pr.done/pr.required*100)),'Дадлагын цаг')):'')
   +'</ul></section>';
 }
 // The teacher's announcements for my groups, newest first.
 const noticeRow=n=>'<div class="student-row is-top"><span><strong class="student-notice-text">'+esc(n.text)+'</strong><small>'+esc([n.by,shortDate(n.createdAt),courses.length>1?courseName(n.courseId):''].filter(Boolean).join(' · '))+'</small></span></div>';
 function noticeCard(){const rows=data.notices.slice(0,2);return rows.length?'<section class="student-card student-notice-card"><header class="student-card-head"><h2>Ангийн зар</h2>'+(data.notices.length>2?'<button class="student-text-link" data-notices>Бүгд'+icon('chevron')+'</button>':'')+'</header>'+rows.map(noticeRow).join('')+'</section>':'';}
 // Phone: a row of round "stories" above the home page — the pattern people know from social apps. Each circle is one
 // topic (class news, today's class, payment, progress); tapping it plays its cards full screen. A coloured ring = not seen yet.
 const STORY_SEEN='rise-student-story-v1';
 function stories(){
  const out=[],f=finance(),all=schedule(),now=today(),soon=all.filter(s=>s.day>=now).slice(0,3),d=courseDay(courses[0]);
  if(data.notices.length)out.push({id:'news',label:'Ангийн зар',icon:'bell',stamp:data.notices[0].createdAt,cards:data.notices.slice(0,5).map(n=>({kicker:(n.by||'Багш')+' · '+relative(shortDate(n.createdAt).replace(/\./g,'-')),text:n.text}))});
  if(soon.length)out.push({id:'class',label:soon[0].day===now?'Өнөөдөр':'Дараагийн',icon:'calendar',stamp:soon.map(s=>s.day+s.time).join(),cards:soon.map(s=>({kicker:relative(s.day)+' · '+WEEKDAYS[utc(s.day).getUTCDay()]+' '+window.RISE_CLASSES.hours(s.time,s.end),text:s.title||courseName(s.courseId),sub:[kindOf(s)[0],s.location].filter(Boolean).join(' · ')}))});
  if(f&&f.due>0)out.push({id:'pay',label:'Төлбөр',icon:'wallet',stamp:String(f.due)+f.dueDate,cards:[{kicker:'Төлбөрийн үлдэгдэл',text:money(f.due),sub:f.dueDate?longDate(f.dueDate)+' хүртэл · '+relative(f.dueDate).toLowerCase():'',action:['payments','Дэлгэрэнгүй']}]});
  if(d)out.push({id:'path',label:'Миний явц',icon:'cap',stamp:String(d.day),cards:[{kicker:courses[0].name,text:d.visits?d.day+' / '+d.total+' оролт':'Сургалтын '+d.day+'-р өдөр',sub:d.visits?(d.total-d.day)+' оролт үлдсэн':d.total+' өдрөөс '+d.day+' өнгөрлөө',meter:Math.round(d.day/d.total*100),action:['courses','Хичээл үзэх']}]});
  return out;
 }
 function storySeen(){try{return JSON.parse(localStorage.getItem(STORY_SEEN+':'+me.id)||'{}');}catch{return {};}}
 function storyRow(){const list=stories(),seen=storySeen();if(!list.length)return '';
  return '<nav class="student-stories" aria-label="Шинэ мэдээ">'+list.map(st=>'<button type="button" data-story="'+st.id+'" class="'+(seen[st.id]===st.stamp?'is-seen':'')+'"><span class="student-story-ring"><span>'+icon(st.icon)+'</span></span><small>'+esc(st.label)+'</small></button>').join('')+'</nav>';}
 let storyTimer=0;
 function playStory(id){
  const list=stories();let si=list.findIndex(st=>st.id===id),ci=0;if(si<0)return;
  const host=document.createElement('div');host.className='student-story-view';host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');document.body.append(host);
  const close=()=>{clearTimeout(storyTimer);host.remove();removeEventListener('keydown',key);render();};
  const mark=st=>{const seen=storySeen();seen[st.id]=st.stamp;try{localStorage.setItem(STORY_SEEN+':'+me.id,JSON.stringify(seen));}catch{}};
  const step=dir=>{const st=list[si];ci+=dir;if(ci<0){if(si>0){si--;ci=list[si].cards.length-1;}else ci=0;}else if(ci>=st.cards.length){si++;ci=0;if(si>=list.length)return close();}show();};
  const key=e=>{if(e.key==='Escape')close();else if(e.key==='ArrowRight')step(1);else if(e.key==='ArrowLeft')step(-1);};addEventListener('keydown',key);
  function show(){
   clearTimeout(storyTimer);const st=list[si],c=st.cards[ci];mark(st);host.dataset.kind=st.id;
   host.innerHTML='<div class="student-story-bars">'+st.cards.map((_,i)=>'<i class="'+(i<ci?'is-done':i===ci?'is-now':'')+'"></i>').join('')+'</div>'
    +'<header><span class="student-story-ring is-small"><span>'+icon(st.icon)+'</span></span><strong>'+esc(st.label)+'</strong><button type="button" class="student-story-close" aria-label="Хаах">'+icon('close')+'</button></header>'
    +'<div class="student-story-card"><small>'+esc(c.kicker||'')+'</small><p>'+esc(c.text)+'</p>'+(c.sub?'<span>'+esc(c.sub)+'</span>':'')+(c.meter!=null?meter(c.meter):'')+(c.action?'<button type="button" class="student-button student-primary" data-story-go="'+c.action[0]+'">'+esc(c.action[1])+icon('chevron')+'</button>':'')+'</div>'
    +'<button type="button" class="student-story-tap is-prev" aria-label="Өмнөх"></button><button type="button" class="student-story-tap is-next" aria-label="Дараах"></button>';
   host.querySelector('.student-story-close').onclick=close;host.querySelector('.is-prev').onclick=()=>step(-1);host.querySelector('.is-next').onclick=()=>step(1);
   const go=host.querySelector('[data-story-go]');if(go)go.onclick=()=>{const to=go.dataset.storyGo;close();navigate(to);};
   storyTimer=setTimeout(()=>step(1),6000);
  }
  show();host.querySelector('.student-story-close').focus();
 }
 const noGroup=()=>'<section class="student-card">'+empty('book','Анги хуваарилаагүй байна','Менежер таныг ангид бүртгэхэд хичээл, хуваарь, төлбөр энд харагдана.')+'</section>';
 function home(){
  if(!courses.length)return noGroup();
  return storyRow()+certBanner()+'<div class="student-home">'+(document.documentElement.classList.contains('is-ultrawide')
   ?'<div class="student-home-main">'+scheduleCard()+'</div><div class="student-home-side">'+noticeCard()+statCards()+resumeCard()+'</div><div class="student-home-side">'+journeyCard(courses[0])+'</div></div>'
   :'<div class="student-home-main">'+scheduleCard()+'</div>'+'<div class="student-home-side">'+statCards()+noticeCard()+'</div></div><div class="student-home-wide">'+resumeCard()+journeyCard(courses[0],true)+'</div>')+(courses.length>1?'<header class="student-section-head"><h2>Миний сургалтууд</h2></header><div class="student-course-grid">'+courses.map(courseCard).join('')+'</div>':'');
 }
 const courseResults=()=>courses.filter(c=>c.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(courseCard).join('')||empty('book','Сургалт олдсонгүй','Хайлтаа өөрчилнө үү.');
 function courseView(){
  if(!courses.length)return noGroup();
  const c=chosen?courses.find(c=>c.id===chosen):courses.length===1?courses[0]:null;
  if(!c)return '<div class="student-course-grid" id="student-course-results">'+courseResults()+'</div>';
  const own=lessons().filter(l=>l.courseId===c.id),rec=records(),p=M.progress(lessons(),rec,c.id),nextId=own.find(l=>!rec[l.id]?.complete)?.id,list=own.filter(l=>filter==='all'||l.type===filter),groups=[];
  for(const l of list){const name=l.section||'Ерөнхий';let g=groups.find(g=>g.name===name);if(!g)groups.push(g={name,items:[]});g.items.push(l);}
  const row=l=>{const done=rec[l.id]?.complete===true;return '<button class="student-lesson'+(done?' is-done':'')+(l.id===nextId?' is-next':'')+'" data-lesson="'+esc(l.id)+'"><span class="student-lesson-icon">'+icon(done?'check':l.type==='video'?'play':'file')+'</span><span class="student-lesson-copy"><strong>'+esc(l.title)+'</strong><small>'+kind(l)+(done?' · Үзсэн':'')+'</small></span>'+(l.id===nextId?'<span class="student-tag">Дараагийн</span>':'')+icon('chevron','student-chevron')+'</button>';};
  return '<div class="student-course-layout"><div><section class="student-card student-course-head"><span class="student-thumb is-lg" style="background-image:url('+photo(c)+')"></span><div><strong>'+p.done+' / '+p.total+' хичээл үзсэн</strong>'+meter(p.percent)+'<small>Онлайн хичээлийг өөрийн хурдаар үзээрэй. Танхим, дадлагын цагийг хуваариас харна.</small></div></section>'
   +(own.length?'<div class="student-segment" role="group" aria-label="Хичээлийн төрөл">'+[['all','Бүгд'],['video','Видео'],['file','Материал']].map(([id,label])=>'<button data-filter="'+id+'" aria-pressed="'+(filter===id)+'">'+label+'</button>').join('')+'</div>':'')
   +(groups.length?groups.map(g=>'<section class="student-lesson-group"><h2>'+esc(g.name)+'</h2>'+g.items.map(row).join('')+'</section>').join(''):own.length?empty('file','Энэ төрлийн хичээл алга','Өөр төрлийг сонгоно уу.'):empty('book','Хичээл хараахан нэмэгдээгүй','Багшийн бэлэн болгосон хичээлүүд энд харагдана.'))
   +'</div><aside>'+journeyCard(c)+'</aside></div>';
 }
 function paymentsView(){
  const f=finance(),rows=paymentRows();
  if(!f)return '<section class="student-card">'+empty('wallet','Төлбөрийн мэдээлэл хараахан ирээгүй','Менежер таны бүртгэлийг баталгаажуулсны дараа төлбөр, үлдэгдэл энд харагдана.')+'</section>';
  const summary='<section class="student-card student-balance"><small>'+(f.due>0?'Төлөх үлдэгдэл':'Төлбөр')+'</small><strong class="student-amount'+(f.due>0?'':' student-ok')+'">'+(f.due>0?money(f.due):icon('check')+'Бүрэн төлсөн')+'</strong>'+(f.due>0&&f.dueDate?'<span class="student-due'+(daysUntil(f.dueDate)<=7?' is-alert':'')+'">'+icon('calendar')+esc(longDate(f.dueDate)+' хүртэл · '+dueWhen(f.dueDate).toLowerCase())+'</span>':'')+meter(f.percent,'Төлбөрийн явц')+'<p>Нийт '+money(f.total)+'-ийн '+money(f.paid)+' төлөгдсөн</p>'+(f.due>0?'<button class="student-button student-primary" data-pay>'+icon('card')+'Хэрхэн төлөх вэ?</button>':'')+'</section>';
  const perCourse=courses.length>1?'<header class="student-section-head"><h2>Сургалт тус бүрээр</h2></header><section class="student-card student-list">'+courses.map(c=>{const e=enrollment(c);return '<div class="student-row"><span><strong>'+esc(c.name)+'</strong><small>'+money(e.paid)+' төлсөн</small></span><b>'+money(e.total)+'</b></div>';}).join('')+'</section>':'';
  const history='<header class="student-section-head"><h2>Төлөлтийн түүх</h2></header>'+(rows.length?'<section class="student-card student-list">'+rows.map(r=>'<div class="student-row"><span class="student-row-icon is-ok">'+icon('check')+'</span><span><strong>'+esc(shortDate(r.recordedAt||r.date))+'</strong><small>'+esc((r.method||'Арга тодорхойгүй')+(courses.length>1?' · '+r.course:''))+'</small></span><b>'+money(r.amount)+'</b></div>').join('')+'</section>':'<section class="student-card">'+empty('wallet','Төлөлтийн задаргаа ирээгүй','Баталгаажсан төлөлтийн огноо, дүн, төлсөн арга энд харагдана.')+'</section>');
  return '<div class="student-split"><div>'+summary+'</div><div>'+perCourse+history+'</div></div>';
 }
 const phoneLink=n=>'<a href="tel:'+esc(String(n).replace(/[^\d+]/g,''))+'">'+esc(n)+'</a>';
 const managerLine=()=>me.manager?'<p>Хариуцсан менежер: '+esc(me.manager.name)+(me.manager.phone?' · '+phoneLink(me.manager.phone):'')+'</p>':'';
 function profileView(){
  const requests=data.leaves;
  const state={pending:['Хүлээгдэж байна',''],approved:['Зөвшөөрсөн',' is-ok'],rejected:['Татгалзсан',' is-danger']};
  return '<div class="student-split"><div><section class="student-card student-profile"><img class="student-avatar-lg" src="'+avatarUrl+'" alt=""><div><h2>'+esc(me.name)+'</h2><p>'+courses.map(c=>esc(c.name+' · '+c.group)).join('<br>')+'</p>'+'<p>Нэвтрэх нэр: '+esc(me.login)+(me.branch?' · '+esc(me.branch):'')+'</p>'+managerLine()+'</div></section>'
   +(courses.length?statCards():'')+'</div><div>'
   +'<header class="student-section-head"><h2>Чөлөөний хүсэлт</h2>'+(courses.length?'<button class="student-button" data-leave>'+icon('calendar')+'Чөлөө хүсэх</button>':'')+'</header>'
   +(requests.length?'<section class="student-card student-list">'+requests.map(r=>{const [label,cls]=state[r.status]||state.pending;return '<div class="student-row is-top"><span><strong>'+esc(dateRange(r.start,r.end))+'</strong><small>'+esc(courseName(r.courseId))+' · '+esc(r.reason)+'</small>'+(r.note?'<small>Багшийн тайлбар: '+esc(r.note)+'</small>':'')+'</span><span class="student-tag'+cls+'">'+label+'</span></div>';}).join('')+'</section>':'<section class="student-card"><p class="student-quiet">Хүсэлт илгээгээгүй. Хичээлээ тасалбал урьдчилан чөлөө хүснэ үү — хариуцсан багш шийдвэрлэнэ.</p></section>')
   +'<div class="student-account-actions"><button class="student-button" data-password>Нууц үг солих</button>'
   +'<button class="student-button student-logout" data-logout>'+icon('logout')+'Системээс гарах</button></div></div></div>';
 }
 // What the student gets and how to ask for it; the order itself is made with the manager.
 const certificateOf=c=>(data.certificates||[]).find(x=>x.courseId===c.id);
 function certificateView(){
  return graduated().map(c=>'<section class="student-card student-cert"><header class="student-card-head"><h2>'+esc(c.name)+'</h2><span class="student-tag is-ok">Төгсөлтийн шалгалт '+examScore(c,'final')+' оноо</span></header><p class="student-quiet">Сертификатын хураамж <b>'+money(C.priceOf(c.name))+'</b>. '+(certificateOf(c)?'Захиалгын төлөв: <b>'+esc(C.LABEL[certificateOf(c).status]||'Захиалсан')+'</b>.':'Сургалтын төлбөрөө бүрэн төлсний дараа менежертээ хандаж захиална.')+'</p>'+(Math.max(0,enrollment(c).total-enrollment(c).paid)>0?'<p class="student-warn">Сургалтын төлбөрийн үлдэгдэл '+money(enrollment(c).total-enrollment(c).paid)+'.</p>':'')+managerLine()+'</section>').join('');
 }
 function certBanner(){const done=graduated();if(!done.length)return '';return '<section class="student-cert-banner"><span class="student-tile">'+icon('cap')+'</span><div><strong>Баяр хүргэе! Төгсөлтийн шалгалтад тэнцлээ.</strong><small>'+esc(done.map(c=>c.name).join(', '))+'</small></div><button class="student-button student-primary" data-nav="certificates">Сертификат</button></section>';}
 // Phone width: the same data in the apps' look.
 let phonePages=null;const phone=()=>window.RISE_APP?.on()&&window.RISE_STUDENT_PHONE?phonePages??=RISE_STUDENT_PHONE({me:()=>me,courses:()=>courses,course:shownCourse,view:()=>view,filter:()=>filter,nav,navigate,lessons,records,attendance,schedule,finance,graduated,practiceDone,enrollment,payments:paymentRows,notices:()=>data.notices,leaves:()=>data.leaves,unread:unreadCount,today,daysUntil,relative,dueWhen,monthDay,longDate,shortDate,dateRange,courseDay,dayLabel,courseName,journey:c=>journeyOf(c).steps.map(s=>({...s,title:STEPS[s.id],copy:stepCopy(c,s)})),openNotices:()=>notices(),openLeave:()=>courses.length&&leave(),openPayment:()=>payment()}):null;
 const shownCourse=()=>chosen?courses.find(c=>c.id===chosen):courses.length===1?courses[0]:null;
 const views={home,courses:courseView,payments:paymentsView,profile:profileView,certificates:certificateView};
 function render(){
  const P=phone();
  if(view==='certificates'&&!graduated().length||view==='schedule'&&!P)view='home';
  const items=nav(),course=view==='courses'?shownCourse():null;
  if(view==='courses'&&chosen&&!course)chosen=null;
  $('.student-nav').innerHTML=items.map(([id,label,n])=>'<button data-nav="'+id+'"'+(id===view?' aria-current="page"':'')+'>'+icon(n)+'<span>'+label+'</span></button>').join('');
  backNode.hidden=!(course&&chosen&&courses.length>1);
  titleNode.textContent=course?course.name:view==='home'?'Сайн уу, '+firstName()+'!':items.find(n=>n[0]===view)?.[3]||'Миний сургалт';
  const d=courseDay(courses[0]);
  subNode.textContent=course?course.group+(courseDay(course)?' · '+dayLabel(courseDay(course)):''):view==='home'?longDate(today())+(d&&d.visits?' · '+dayLabel(d):d&&d.day>0?' · Сургалтын '+d.day+'-р өдөр':''):'';subNode.hidden=!subNode.textContent;
  page.className='is-'+view;page.innerHTML=(P?.[view]||views[view])();P?.bars();$('#student-notices').classList.toggle('has-new',unread());
  const search=$('#student-search');if(search)search.oninput=()=>{query=search.value;$('#student-course-results').innerHTML=courseResults();};
 }
 async function completeLesson(id){
  if(!lessons().some(l=>l.id===id))return false;
  if(records()[id]?.complete)return true;
  try{await store().completeLesson(id);}catch(e){toast(e.message);return false;}
  data.progress[id]={complete:true,completedAt:new Date().toISOString()};render();toast('Хичээлийн ахиц хадгалагдлаа.');return true;
 }
 async function preview(id){
  const l=lessons().find(l=>l.id===id);if(!l)return;
  const own=lessons().filter(x=>x.courseId===l.courseId),following=own[own.findIndex(x=>x.id===id)+1];
  if(!open(l.title,'<p class="student-dialog-meta">'+esc(courseName(l.courseId)+' · '+(l.section||'Ерөнхий')+' · '+kind(l))+'</p>'+(l.description?'<p class="student-dialog-copy">'+esc(l.description)+'</p>':'')+'<div id="student-media"></div><div class="student-dialog-actions"></div>',true))return;
  const host=dialog.querySelector('#student-media'),actions=dialog.querySelector('.student-dialog-actions'),done=document.createElement('button');
  const mark=()=>{done.innerHTML=icon('check')+(l.type==='video'?'Үзсэн':'Уншсан');done.disabled=true;};done.className='student-button';
  if(records()[id]?.complete)mark();else{done.innerHTML=icon('check')+(l.type==='video'?'Үзэж дууслаа':'Уншиж дууслаа');done.onclick=async()=>{done.disabled=true;if(await completeLesson(id))mark();else done.disabled=false;};}
  if(following)actions.innerHTML='<button class="student-button" data-lesson="'+esc(following.id)+'">Дараагийн хичээл'+icon('next')+'</button>';
  actions.prepend(done);
  try{
   const url=l.filePath?await window.RISE_CLASSES.fileUrl(l.filePath):l.url,m=l.filePath?{kind:/pdf$/.test(l.mime)?'frame':/^image\//.test(l.mime)?'image':'link',src:url}:window.RISE_CLASSES.media(url);
   if(!dialog.open||!host.isConnected)return;if(!m)throw Error('Материалын холбоос тохирохгүй байна.');
   if(m.kind==='frame'){const f=document.createElement('iframe');f.title=l.title;f.allow='fullscreen; encrypted-media; picture-in-picture';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';if(l.type==='video')f.className='is-video';f.src=m.src;host.append(f);}
   else if(m.kind==='video'){const v=document.createElement('video');v.src=m.src;v.controls=true;v.preload='metadata';v.setAttribute('aria-label',l.title);v.onended=async()=>{if(await completeLesson(id))mark();};v.onerror=()=>host.insertAdjacentHTML('beforeend','<p class="student-form-error">Видео ачаалсангүй. Багшдаа мэдэгдэнэ үү.</p>');cleanup.push(()=>v.pause());host.append(v);}
   else if(m.kind==='image'){const img=document.createElement('img');img.src=m.src;img.alt=l.title;host.append(img);}
   if(m.kind!=='video'){const a=document.createElement('a');a.className='student-button'+(m.kind==='link'?' student-primary':'');a.href=url;a.innerHTML=icon('external')+(l.type==='video'?'Шинэ цонхонд үзэх':'Материал нээх');a.target='_blank';a.rel='noopener noreferrer';host.append(a);}
  }catch(e){host.innerHTML='<p class="student-form-error">'+esc(e.message)+'</p>';}
 }
 function payment(){const f=finance(),m=me.manager;open('Төлбөр төлөх','<div class="student-pay-due"><small>Төлөх үлдэгдэл</small><b>'+money(f?.due||0)+'</b>'+(f?.dueDate?'<small'+(daysUntil(f.dueDate)<0?' class="is-late"':'')+'>'+esc(longDate(f.dueDate))+' хүртэл'+(daysUntil(f.dueDate)<0?' · '+esc(dueWhen(f.dueDate)):'')+'</small>':'')+'</div><p class="student-dialog-copy">Менежертэйгээ холбогдож төлбөрөө хийнэ. Менежер төлбөрийг бүртгэмэгц үлдэгдэл энд шинэчлэгдэнэ.</p>'+(m?'<div class="student-pay-person"><span><small>Хариуцсан менежер</small><strong>'+esc(m.name)+'</strong>'+(m.phone?'<small>'+esc(m.phone)+'</small>':'')+'</span>'+(m.phone?'<a class="student-button student-primary" href="tel:'+esc(String(m.phone).replace(/[^\d+]/g,''))+'">'+icon('phone')+'Залгах</a>':'')+'</div>':'<p class="student-dialog-copy">Салбарынхаа ресепшнд хандана уу.</p>'));}
 function password(){
  if(!open('Нууц үг солих','<form><label>Одоогийн нууц үг<input type="password" name="current" autocomplete="current-password" required></label><label>Шинэ нууц үг<input type="password" name="next" autocomplete="new-password" minlength="8" required placeholder="8+ тэмдэгт, үсэг ба тоо"></label><label>Дахин бичих<input type="password" name="again" autocomplete="new-password" minlength="8" required></label><p role="status" class="student-form-error"></p><button class="student-button student-primary" type="submit">Хадгалах</button></form>'))return;
  const f=dialog.querySelector('form'),say=text=>f.querySelector('[role=status]').textContent=text;
  f.onsubmit=async e=>{e.preventDefault();if(f.elements.next.value!==f.elements.again.value){say('Хоёр нууц үг таарахгүй байна.');return;}const b=f.querySelector('[type=submit]');b.disabled=true;say('');try{await window.RISE.changePassword(f.elements.next.value,f.elements.current.value);dialog.close();toast('Нууц үг солигдлоо.');}catch(err){say(err.message);b.disabled=false;}};
 }
 function leave(){
  if(!open('Чөлөө хүсэх','<form>'+(courses.length>1?'<label>Сургалт<select name="courseId">'+courses.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('')+'</select></label>':'<input type="hidden" name="courseId" value="'+esc(courses[0].id)+'">')+'<div class="student-form-row"><label>Эхлэх огноо<input type="date" name="start" min="'+today()+'" required></label><label>Дуусах огноо<input type="date" name="end" min="'+today()+'" required></label></div><label>Шалтгаан<textarea name="reason" maxlength="500" required></textarea></label><p role="status" class="student-form-error"></p><button class="student-button student-primary" type="submit">Хүсэлт илгээх</button></form>'))return;
  const f=dialog.querySelector('form');f.elements.start.onchange=()=>f.elements.end.min=f.elements.start.value||today();
  f.onsubmit=async e=>{e.preventDefault();const courseId=f.elements.courseId.value,start=f.elements.start.value,end=f.elements.end.value,reason=f.elements.reason.value.trim(),b=f.querySelector('[type=submit]');if(start<today()||end<start||!reason)return;b.disabled=true;try{await store().requestLeave(courseId,start,end,reason);}catch(err){f.querySelector('[role=status]').textContent=err.message;b.disabled=false;return;}dialog.close();await refresh();toast('Хүсэлт багшид очлоо.');};
 }
 // Class announcements and leave decisions. The newest one seen is remembered on this device for the dot on the bell.
 const SEEN='rise-student-seen-v1',newest=()=>[data.notices[0]?.createdAt,...data.leaves.map(r=>r.status!=='pending'&&r.decidedAt||'')].filter(Boolean).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)||'';
 function unread(){let seen='';try{seen=localStorage.getItem(SEEN+':'+me.id)||'';}catch{}return !!newest()&&(!seen||Date.parse(newest())>Date.parse(seen));}
 const unreadCount=()=>{let seen='';try{seen=localStorage.getItem(SEEN+':'+me.id)||'';}catch{}const at=seen?Date.parse(seen):0;return [...data.notices.map(n=>n.createdAt),...data.leaves.filter(r=>r.status!=='pending').map(r=>r.decidedAt||'')].filter(t=>Date.parse(t)>at).length;};
 function notices(){
  const leaves=data.leaves.filter(r=>r.status!=='pending').map(r=>({at:r.decidedAt||r.createdAt,html:'<div class="student-row is-top"><span><strong>Чөлөөний хүсэлт</strong><small>'+esc(dateRange(r.start,r.end))+'</small><small>'+esc(r.note||r.reason)+'</small></span><span class="student-tag'+(r.status==='approved'?' is-ok':' is-danger')+'">'+(r.status==='approved'?'Зөвшөөрсөн':'Татгалзсан')+'</span></div>'}));
  const rows=[...leaves,...data.notices.map(n=>({at:n.createdAt,html:noticeRow(n)}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  if(!open('Мэдэгдэл',rows.length?'<div class="student-list">'+rows.map(r=>r.html).join('')+'</div>':empty('bell','Шинэ мэдэгдэл алга','Ангийн зар, чөлөөний шийдвэр энд харагдана.')))return;
  try{localStorage.setItem(SEEN+':'+me.id,newest());}catch{}$('#student-notices').classList.remove('has-new');phone()?.bars();
 }
 async function leavePage(){['rise-demo-name','rise-demo-level','rise-demo-new-login'].forEach(k=>sessionStorage.removeItem(k));try{await window.RISE?.signOut();}catch{}location.href='staff#student';}
 const store=()=>window.RISE_CLASSES.student;
 // false = this browser has no signed-in student.
 async function refresh(){const next=await store().load();if(!next)return false;data=next;me=data.me;courses=me.courses;loadedAt=Date.now();$('#student-name').textContent=me.name;render();return true;}

 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.schedDay){schedDay=b.dataset.schedDay;if(schedDay<schedStart||schedDay>=addDays(schedStart,7))schedStart=schedDay;render();page.querySelector('.student-agenda-head')?.scrollIntoView({block:'nearest'});}
  else if(b.dataset.schedWeek){schedStart=addDays(schedStart,7*Number(b.dataset.schedWeek));const items=schedule().map(s=>s.day).filter(d=>d>=schedStart&&d<addDays(schedStart,7));schedDay=items[0]||schedStart;render();}
  else if(b.dataset.story)playStory(b.dataset.story);
  else if(b.dataset.nav)navigate(b.dataset.nav);
  else if(b.dataset.course)navigate('courses',b.dataset.course);
  else if(b.dataset.filter){filter=b.dataset.filter;render();}
  else if(b.dataset.lesson){if(dialog.open){cleanup.splice(0).forEach(fn=>fn());dialog.close();}preview(b.dataset.lesson);}
  else if(b.hasAttribute('data-pay'))payment();
  else if(b.hasAttribute('data-notices'))notices();
  else if(b.hasAttribute('data-password'))password();
  else if(b.hasAttribute('data-reload'))start();
  else if(b.hasAttribute('data-leave'))leave();
  else if(b.hasAttribute('data-logout'))leavePage();
 });
 $('#student-notices').innerHTML=icon('bell');$('#student-notices').onclick=()=>data&&notices();
 $('#student-avatar').style.backgroundImage='url('+avatarUrl+')';
 backNode.innerHTML=icon('back')+'Миний сургалтууд';
 $('#student-logout').innerHTML=icon('logout');$('#student-logout').onclick=e=>{e.preventDefault();leavePage();};
 // Coming back to the page after a minute shows what the teacher or manager changed meanwhile.
 addEventListener('focus',()=>{if(data&&!dialog.open&&Date.now()-loadedAt>60000)refresh().catch(()=>{});});
 addEventListener('rise-app-change',()=>{if(data)render();});
 // Large monitors: same rule as the staff pages (manager-responsive.js) — grow the 1920×1080 layout
 // proportionally; on ultrawide screens the extra width opens a third home column instead of empty margins.
 function fitScreen(){const w=innerWidth,h=innerHeight,s=w>1920&&h>1080?Math.min(2,w/1920,h/1080):1,root=document.documentElement;root.style.setProperty('--student-scale',String(s));const wide=w/s>=2200;if(root.classList.contains('is-ultrawide')!==wide){root.classList.toggle('is-ultrawide',wide);if(data&&view==='home')render();}}addEventListener('resize',()=>requestAnimationFrame(fitScreen),{passive:true});
 async function start(){
  page.innerHTML='<section class="student-card"><p class="student-quiet">Ачаалж байна…</p></section>';
  try{if(!await refresh())await leavePage();}
  catch(e){page.innerHTML='<section class="student-card">'+empty('bell','Мэдээллийг ачаалж чадсангүй',e.message)+'<button class="student-button student-primary" data-reload>Дахин оролдох</button></section>';}
 }
 fitScreen();start();
})();
