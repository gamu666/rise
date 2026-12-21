if(window.RISE_CONFIG.staffLoginUrl){const real=document.querySelector('#production-login');real.href=window.RISE_CONFIG.staffLoginUrl;real.hidden=false}
// Sign-in of staff and students: real Supabase accounts. First sign-in asks for a personal password before the page opens.
const staffForm=document.querySelector('#demo-login'),firstForm=document.querySelector('#first-password');
function showError(form,text){const box=form.querySelector('.login-error');box.classList.remove('is-ok');box.textContent=text||'';box.hidden=!text;}
function busy(form,on){const b=form.querySelector('.login-submit');b.disabled=on;b.dataset.label??=b.textContent;b.textContent=on?'Түр хүлээнэ үү…':b.dataset.label;}
// Signed-in staff open their own position's dashboard (the established design); the account decides the page.
let current=null;
// Phone apps (mobile/): the student app opens this page with ?app=student, the staff app with ?app=staff. The choice is kept
// on the device, so the app stays a student or staff app after a logout returns here without the parameter.
const APP=(()=>{const q=new URLSearchParams(location.search).get('app');try{if(q==='student'||q==='staff')localStorage.setItem('rise-app',q);return localStorage.getItem('rise-app')||'';}catch{return q||'';}})();
function wrongApp(p){if(APP==='student'&&!p.student)return 'Энэ бол сурагчийн апп. Ажилтнууд «RISE Ажилтан» аппаар нэвтэрнэ үү.';if(APP==='staff'&&p.student)return 'Энэ бол ажилтны апп. Сурагчид «THE RISE» аппаар нэвтэрнэ үү.';return '';}
// "Stay signed in": only on a device where the person ticked it. Without the tick, reopening the browser asks for the sign-in again.
function keepSet(on){try{if(on)localStorage.setItem('rise-keep','1');else localStorage.removeItem('rise-keep');}catch{}}
function keepOn(){try{return localStorage.getItem('rise-keep')==='1'}catch{return false}}
// A device that has signed in to a staff account stops counting as a website visitor (site.js reads rise-notrack).
// Before a dashboard opens, its students and team are loaded into this tab (rise-real.js), so the dashboard draws real
// rows at once instead of drawing empty and reloading. A slow or failed load waits at most 8 s; the dashboard then loads them itself.
const prepareReal=p=>!p.student&&p.level>=1&&window.RISE_REAL?Promise.race([RISE_REAL.prepare(p).catch(()=>{}),new Promise(r=>setTimeout(r,8000))]):Promise.resolve();
async function openApp(p=current){const wrong=wrongApp(p);if(wrong){await RISE.signOut();showError(APP==='student'?document.querySelector('#student-login'):staffForm,wrong);document.querySelectorAll('.login-form').forEach(f=>f.hidden=true);(APP==='student'?document.querySelector('#student-login'):staffForm).hidden=false;return;}if(p.student){sessionStorage.setItem('rise-demo-name',p.student.name);sessionStorage.setItem('rise-demo-level','student');sessionStorage.setItem('rise-demo-new-login','1');location.replace('student.html');return;}const pages={0:'teacher.html',1:'manager.html',2:'senior-manager.html',3:'branch-director.html',4:'general-director.html'};try{localStorage.setItem('rise-notrack','1')}catch(e){}sessionStorage.setItem('rise-demo-name',p.display_name);if(p.position_title==null)sessionStorage.removeItem('rise-demo-title');else sessionStorage.setItem('rise-demo-title',p.position_title);sessionStorage.setItem('rise-demo-level',String(p.level));sessionStorage.setItem('rise-demo-new-login','1');await prepareReal(p);location.replace((pages[p.level]||'manager.html')+(/^#open=\w+$/.test(location.hash)?location.hash:''));}
// The account itself decides which page opens, whichever tab was used.
async function enter(form,login,secret){showError(form,'');if(!window.RISE){showError(form,'Систем ачаалагдсангүй. Хуудсаа дахин ачаална уу.');return;}busy(form,true);try{const found=await RISE.enter(login,secret.trim());keepSet(form.elements.keep.checked);if(found.twoStep)showTwoStep(found.twoStep);else await proceed(found);}catch(err){showError(form,RISE.message(err));}finally{busy(form,false);}}
async function proceed(found){current=found.staff||found;if((found.staff||found.student).must_change_password){document.querySelectorAll('.login-form').forEach(f=>f.hidden=true);firstForm.hidden=false;firstForm.querySelector('input').focus();}else await openApp();}
// Leaders (general director, branch directors, senior managers): a 6-digit code from an authenticator app after the password.
const twoForm=document.querySelector('#two-step'),setupForm=document.querySelector('#two-step-setup');let setupId=null;
async function showTwoStep(kind){document.querySelectorAll('.login-form').forEach(f=>f.hidden=true);const form=kind==='setup'?setupForm:twoForm;form.hidden=false;showError(form,'');form.elements.code.value='';form.elements.code.focus();if(kind!=='setup')return;
 const img=document.querySelector('#two-step-qr'),wait=setupForm.querySelector('.two-step-wait');img.hidden=true;wait.hidden=false;wait.textContent='Ачаалж байна…';setupId=null;
 try{const t=await RISE.twoStepStart();setupId=t.id;img.src=t.qr;img.hidden=false;wait.hidden=true;document.querySelector('#two-step-secret').textContent=t.secret.replace(/(.{4})/g,'$1 ').trim();document.querySelector('#two-step-link').href=t.uri;}catch(err){wait.textContent='QR үүсгэж чадсангүй.';showError(setupForm,RISE.message(err));}}
for(const form of [twoForm,setupForm])form.addEventListener('submit',async e=>{e.preventDefault();showError(form,'');if(form===setupForm&&!setupId){showError(form,'QR код ачаалагдаагүй байна. Хуудсаа дахин ачаална уу.');return;}busy(form,true);try{await RISE.twoStepVerify(form.elements.code.value,form===setupForm?setupId:undefined);await proceed(await RISE.account());}catch(err){showError(form,RISE.message(err));form.elements.code.select();}finally{busy(form,false);}});
document.querySelectorAll('[data-two-step-out]').forEach(b=>b.addEventListener('click',async()=>{await RISE.signOut();location.replace(location.pathname);}));
staffForm.addEventListener('submit',e=>{e.preventDefault();enter(staffForm,staffForm.elements.name.value,document.querySelector('#staff-password').value);});
firstForm.addEventListener('submit',async e=>{e.preventDefault();showError(firstForm,'');const a=document.querySelector('#new-password').value.trim(),b=document.querySelector('#new-password-2').value.trim();if(a!==b){showError(firstForm,'Хоёр нууц үг таарахгүй байна.');return;}busy(firstForm,true);try{await RISE.changePassword(a);await openApp();}catch(err){showError(firstForm,err.message);}finally{busy(firstForm,false);}});
// Already signed in on this device: go straight to the work app.
// Same browser session still open: go back to the dashboard. After the dashboard's logout (session keys cleared) end the account session too.
addEventListener('DOMContentLoaded',async()=>{const wantStudent=location.hash==='#student';if(wantStudent&&!keepOn()||!window.RISE)return;try{const {data:{session}}=await RISE.sb.auth.getSession();if(session&&(keepOn()||sessionStorage.getItem('rise-demo-level')!==null)){const need=await RISE.twoStepNeed();if(need)return showTwoStep(need);}const staff=await RISE.profile(),pupil=staff?null:await RISE.student(),p=staff||pupil&&{student:pupil,must_change_password:pupil.must_change_password};if(!p||wantStudent&&!p.student)return;if(p.must_change_password)await RISE.signOut();else if(keepOn()||sessionStorage.getItem('rise-demo-level')!==null)openApp(p);}catch{}});
const studentForm=document.querySelector('#student-login');studentForm.addEventListener('submit',e=>{e.preventDefault();enter(studentForm,studentForm.elements.student.value,document.querySelector('#student-password').value);});
// Employee / student switch. #student in the address opens the student tab (e.g. links from the student pages).
const main=document.querySelector('.login-main'),tabs=[...document.querySelectorAll('.login-switch [role=tab]')],forms={staff:document.querySelector('#demo-login'),student:document.querySelector('#student-login')};
function setRole(role,focus){main.dataset.role=role;firstForm.hidden=true;twoForm.hidden=true;setupForm.hidden=true;document.querySelector('#forgot').hidden=true;document.querySelector('#lost-phone').hidden=true;tabs.forEach(t=>{const on=t.dataset.role===role;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;});Object.entries(forms).forEach(([k,f])=>f.hidden=k!==role);document.querySelectorAll('[data-copy]').forEach(n=>n.hidden=n.dataset.copy!==role);password=forms[role].querySelector('input[type=password],input.is-revealed');if(scene)scene.classList.toggle('revealed',password.type==='text');document.title=(role==='student'?'Сурагчийн нэвтрэх':'Ажилтны нэвтрэх')+' — THE RISE';history.replaceState(null,'',role==='student'?'#student':location.pathname+location.search);if(focus)forms[role].querySelector('input').focus();if(typeof wake==='function')wake();}
tabs.forEach((t,i)=>{t.addEventListener('click',()=>setRole(t.dataset.role,false));t.addEventListener('keydown',e=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();const n=tabs[(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length];setRole(n.dataset.role,false);n.focus();});});
document.querySelectorAll('[data-quick]').forEach(b=>b.addEventListener('click',()=>{document.querySelector('#staff-name').value=b.dataset.quick;forms.staff.requestSubmit();}));
// Large monitors: grow proportionally like the dashboards (1920×1080 base, max 2×).
function fitScreen(){const s=innerWidth>1920&&innerHeight>1080?Math.min(2,innerWidth/1920,innerHeight/1080):1;document.documentElement.style.setProperty('--login-scale',String(s));}
fitScreen();addEventListener('resize',()=>requestAnimationFrame(fitScreen),{passive:true});
const scene=document.querySelector('.character-scene');
let password=document.querySelector('#staff-password');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const cast=[...scene.querySelectorAll('.character')].map((el,i)=>({el,face:el.querySelector('.face'),eyes:[...el.querySelectorAll('.eye i')],i,x:0,y:0,lean:0,vx:0,vy:0,vl:0}));
let pointer={x:innerWidth*.55,y:innerHeight*.45}, active=false, frame=0, last=0;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function wake(){if(!frame)frame=requestAnimationFrame(animate)}
function animate(now){
 frame=0;const dt=Math.min(2,(now-last)/16.67||1);last=now;let moving=false;
 const bounds=scene.getBoundingClientRect();
 for(const c of cast){
  const cx=bounds.left+bounds.width*(c.i===0?.43:c.i===1?.66:c.i===2?.31:.91);
  const cy=bounds.top+bounds.height*(c.i===0?.2:c.i===1?.4:c.i===2?.8:.67);
  let dx=active?clamp((pointer.x-cx)/360,-1,1):0;
  let dy=active?clamp((pointer.y-cy)/300,-1,1):0;
  if(password.type==='text'){dx=[-.9,-1,-.6,.8][c.i];dy=[-.5,-.4,.1,-.1][c.i]}
  const tx=dx*[15,10,13,9][c.i],ty=dy*[8,7,6,5][c.i];
  const tl=-dx*[11,7,3,9][c.i]+(password.type==='text'?[8,6,-2,-4][c.i]:0);
  const stiffness=[.07,.1,.065,.085][c.i];
  for(const [key,vkey,target] of [['x','vx',tx],['y','vy',ty],['lean','vl',tl]]){
   if(reducedMotion.matches){c[key]=target;c[vkey]=0}else{c[vkey]=(c[vkey]+(target-c[key])*stiffness*dt)*Math.pow(.72,dt);c[key]+=c[vkey]*dt}
   if(Math.abs(target-c[key])>.025||Math.abs(c[vkey])>.025)moving=true;
  }
  c.el.style.transform=`skewX(${c.lean}deg) scaleY(${1-Math.abs(c.lean)*.0015})`;
  c.face.style.transform=`translate(${c.x}px,${c.y}px) rotate(${-c.lean*.22}deg)`;
  for(const eye of c.eyes)eye.style.transform=`translate(${dx*2.4}px,${dy*2.3}px)`;
  if(c.i===0)c.el.style.clipPath=password.type==='text'?'polygon(0 0,100% 0,87% 46%,100% 72%,100% 100%,0 100%,0 72%,12% 46%)':'polygon(0 0,100% 0,100% 46%,100% 72%,100% 100%,0 100%,0 72%,0 46%)';
 }
 if(moving)frame=requestAnimationFrame(animate);
}
document.addEventListener('pointermove',event=>{pointer={x:event.clientX,y:event.clientY};active=true;wake()});
document.documentElement.addEventListener('pointerleave',()=>{active=false;wake()});
for(const input of document.querySelectorAll('.login-form input')){
 input.addEventListener('focus',()=>{scene.classList.add('attentive');if(input.closest('.password-field'))scene.classList.add('typing');const r=input.getBoundingClientRect();pointer={x:r.left+r.width*.5,y:r.top+r.height*.5};active=true;wake()});
 input.addEventListener('blur',()=>{scene.classList.remove('typing','attentive');wake()});
 input.addEventListener('input',()=>{scene.classList.remove('responding');void scene.offsetWidth;scene.classList.add('responding');wake()});
}
// Each password field has its own show/hide button; the characters look away while a password is visible.
for(const visibility of document.querySelectorAll('.password-toggle')){
 visibility.addEventListener('click',()=>{
  const field=visibility.previousElementSibling,revealed=field.type==='password';field.type=revealed?'text':'password';field.classList.toggle('is-revealed',revealed);password=field;
  scene.classList.toggle('revealed',revealed);
  visibility.setAttribute('aria-pressed',String(revealed));
  visibility.setAttribute('aria-label',revealed?'Нууц үг нуух':'Нууц үг харуулах');wake();
 });
}
// Independent blinks; suspend when the page is hidden or motion is reduced.
let blinkTimer;
function blink(){
 if(!document.hidden&&!reducedMotion.matches){const c=cast[Math.floor(Math.random()*cast.length)];c.el.classList.add('blinking');setTimeout(()=>c.el.classList.remove('blinking'),150)}
 blinkTimer=setTimeout(blink,2200+Math.random()*2200);
}
blinkTimer=setTimeout(blink,2600);
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(blinkTimer);cancelAnimationFrame(frame);frame=0}else{blinkTimer=setTimeout(blink,2600);wake()}});
reducedMotion.addEventListener('change',wake);
if(APP){document.documentElement.dataset.app=APP;document.querySelector('.login-switch').hidden=true;document.querySelector('.staff-public')?.setAttribute('hidden','');keepSet(true);document.querySelectorAll('input[name=keep]').forEach(c=>c.checked=true);setRole(APP==='student'?'student':'staff',false);}
else if(location.hash==='#student')setRole('student',false);

// Forgotten password: a code to the account's verified e-mail, then a new password. Leaders still enter the phone code after.
const forgotForm=document.querySelector('#forgot'),lostForm=document.querySelector('#lost-phone');let forgotStep='login',forgotBack=null;
function forgotShow(step){forgotStep=step;forgotForm.querySelectorAll('[data-forgot-step]').forEach(n=>n.hidden=n.dataset.forgotStep!==step);forgotForm.querySelector('.login-submit').textContent=step==='login'?'Код илгээх':'Нууц үг шинэчлэх';delete forgotForm.querySelector('.login-submit').dataset.label;showError(forgotForm,'');forgotForm.querySelector(step==='login'?'#forgot-login':'#forgot-code').focus();}
document.querySelectorAll('[data-forgot]').forEach(b=>b.addEventListener('click',()=>{forgotBack=b.closest('form');const typed=forgotBack.querySelector('input[autocomplete=username]')?.value||'';document.querySelectorAll('.login-form').forEach(f=>f.hidden=true);forgotForm.hidden=false;forgotForm.elements.login.value=typed;forgotForm.elements.code.value='';forgotForm.elements.password.value='';forgotForm.elements.again.value='';forgotShow('login');}));
forgotForm.querySelector('[data-forgot-back]').addEventListener('click',()=>{forgotForm.hidden=true;(forgotBack||staffForm).hidden=false;});
forgotForm.addEventListener('submit',async e=>{e.preventDefault();showError(forgotForm,'');const f=forgotForm.elements,login=f.login.value.trim();if(!login){showError(forgotForm,'Нэвтрэх нэрээ бичнэ үү.');return;}busy(forgotForm,true);try{
 if(forgotStep==='login'){await RISE.resetSend(login);forgotShow('code');}
 else{if(f.password.value!==f.again.value)throw new Error('Хоёр нууц үг таарахгүй байна.');const r=await RISE.resetFinish(login,f.code.value,f.password.value);forgotForm.hidden=true;const back=forgotBack||staffForm;back.hidden=false;back.querySelector('input[autocomplete=username]').value=login;const pw=back.querySelector('input[type=password],input.is-revealed');pw.value='';pw.focus();showError(back,'');const note=back.querySelector('.login-error');note.textContent='Нууц үг шинэчлэгдлээ. Шинэ нууц үгээрээ нэвтэрнэ үү.'+(r.leader?' Дараа нь утасны кодоо оруулна.':'');note.hidden=false;note.classList.add('is-ok');}
}catch(err){showError(forgotForm,err.message);}finally{busy(forgotForm,false);}});
// Lost authenticator phone: password already accepted; a code to the verified e-mail removes the old phone, then set up the new one.
let lostStep='send';
function lostShow(step){lostStep=step;lostForm.querySelectorAll('[data-lost-step]').forEach(n=>n.hidden=n.dataset.lostStep!==step);const b=lostForm.querySelector('.login-submit');b.textContent=step==='send'?'Имэйлээр код авах':'Баталгаажуулах';delete b.dataset.label;showError(lostForm,'');if(step==='code')lostForm.elements.code.focus();}
document.querySelector('[data-lost-phone]').addEventListener('click',()=>{document.querySelectorAll('.login-form').forEach(f=>f.hidden=true);lostForm.hidden=false;lostForm.elements.code.value='';lostShow('send');});
lostForm.querySelector('[data-lost-back]').addEventListener('click',()=>showTwoStep('verify'));
lostForm.addEventListener('submit',async e=>{e.preventDefault();showError(lostForm,'');busy(lostForm,true);try{
 if(lostStep==='send'){const r=await RISE.phoneSend();document.querySelector('#lost-phone-to').textContent=r.to||'';lostShow('code');}
 else{await RISE.phoneFinish(lostForm.elements.code.value);await showTwoStep('setup');}
}catch(err){showError(lostForm,err.message);}finally{busy(lostForm,false);}});
