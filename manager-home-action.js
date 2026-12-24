// Guided registration entry: the typed name opens the Харилцагч form (manager-crm.js), which saves on the server.
(()=>{
 const home=document.querySelector('.ai-home');
 if(!home||home.querySelector('.home-registration-card'))return;
 home.classList.add('has-registration-card');
 const card=document.createElement('button');card.type='button';card.className='home-registration-card';
 card.innerHTML='<span class="home-registration-top"><span class="home-registration-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z"/><path d="M14 3v6h6M8 15h8M12 11v8"/></svg></span><svg class="home-registration-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg></span><strong>Шинэ бүртгэл үүсгэх</strong><span class="home-registration-description">Суралцагчийн мэдээлэл оруулах</span>';
 const row=document.createElement('div');row.className='home-quick-actions';row.append(card);home.append(row);
 // 2026-12-24 (owner): the second card is the day's calls. Numbers and list: manager-crm.js (RISE_CALLS, RISE_OPEN_CALLS).
 const calls=document.createElement('button');calls.type='button';calls.className='home-registration-card home-calls-card';
 calls.innerHTML='<span class="home-registration-top"><span class="home-registration-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg></span>'+card.querySelector('.home-registration-arrow').outerHTML+'</span><strong></strong><span class="home-registration-description"></span>';
 function drawCalls(){
  const c=window.RISE_CALLS?.(),n=c?c.late+c.today+c.fresh:0,parts=c?[[c.late,'хугацаа хэтэрсэн','is-late'],[c.today,'өнөөдөр',''],[c.fresh,'шинэ','']].filter(x=>x[0]).map(([k,text,mark])=>'<span class="'+mark+'">'+k+' '+text+'</span>'):[];
  calls.querySelector('strong').textContent='Өнөөдөр залгах'+(n?' · '+n:'');
  calls.querySelector('.home-registration-description').innerHTML=!c?'Харилцагчийн жагсаалт':n?parts.join(' · '):c.stale?c.stale+' хүнтэй удаан холбогдоогүй':'Залгах хүн алга';
 }
 calls.onclick=()=>window.RISE_OPEN_CALLS?.();addEventListener('rise-calls-change',drawCalls);drawCalls();row.append(calls);
 const composer=home.querySelector('.ai-composer'),prompt=composer.querySelector('textarea'),welcome=home.querySelector('.ai-welcome');let preparing=false;
 // 2026-12-17 (owner): the home cards open their form here, in the AI area, instead of a small window over the page.
 // RISE_HOME_DOCK(dialog, card) moves a page dialog into this area; closing it puts the dialog back and shows the AI again.
 const flow=document.createElement('section');flow.className='home-flow';flow.hidden=true;flow.setAttribute('aria-label','Маягт');home.append(flow);let docked=null;
 const homeShown=()=>home.isConnected&&home.getClientRects().length>0;
 // the form ends 16 px above the cards, wherever the layout puts them
 const fit=()=>{if(flow.hidden)return;flow.style.bottom=Math.max(16,home.clientHeight-row.offsetTop+16)+'px';};addEventListener('resize',fit);
 function undock(){if(!docked)return;const d=docked;docked=null;d.classList.remove('home-docked');document.body.append(d);flow.hidden=true;home.classList.remove('flow-open');home.querySelectorAll('.home-registration-card[aria-pressed=true]').forEach(c=>c.setAttribute('aria-pressed','false'));}
 addEventListener('keydown',e=>{if(e.key!=='Escape'||!docked||!docked.open||document.querySelector('dialog:modal'))return;if(!docked.contains(e.target)&&e.target!==document.body)return;e.preventDefault();e.stopPropagation();docked.close();},true);
 window.RISE_HOME_DOCK=(dialog,from)=>{
  if(!homeShown())return false;
  // phones: the home area is too low for a form, so it opens as a bottom sheet (phone-design.css) like the other forms
  if(document.body.classList.contains('has-phone-bar')&&matchMedia('(max-width:760px)').matches)return false;
  if(docked&&docked!==dialog){const old=docked;undock();if(old.open)old.close();}
  if(docked!==dialog){if(dialog.open)dialog.close();flow.append(dialog);dialog.classList.add('home-docked');docked=dialog;}
  if(!dialog.riseDock){dialog.riseDock=true;const modal=dialog.showModal.bind(dialog);
   dialog.showModal=()=>{if(docked===dialog&&homeShown()){if(!dialog.open)dialog.show();flow.scrollTop=0;return;}if(docked===dialog){undock();if(dialog.open)dialog.close();}modal();};
   dialog.addEventListener('close',()=>setTimeout(()=>{if(docked===dialog&&!dialog.open)undock();},0));
   dialog.addEventListener('click',e=>{if(docked===dialog&&e.target===dialog)e.stopImmediatePropagation();},true);
}
  home.querySelectorAll('.home-registration-card[aria-pressed=true]').forEach(c=>c.setAttribute('aria-pressed','false'));from?.setAttribute('aria-pressed','true');
  flow.hidden=false;home.classList.add('flow-open');fit();return true;};
 card.addEventListener('click',e=>{if(!window.RISE_NEW_LEAD_HOME)return;e.stopImmediatePropagation();window.RISE_NEW_LEAD_HOME(card).then(done=>{if(!done)window.RISE_NEW_LEAD?.();});},true);
 card.addEventListener('click',()=>{preparing=true;card.setAttribute('aria-pressed','true');home.classList.add('registration-started');welcome.querySelector('h1').textContent='Шинэ бүртгэлээ эхлүүлье';welcome.querySelector('p').textContent='Эхлээд суралцагчийн овог, нэрийг бичээрэй.';prompt.placeholder='Суралцагчийн овог, нэр…';prompt.maxLength=60;home.querySelector('.ai-status').textContent='';prompt.focus();});
 composer.addEventListener('submit',event=>{if(!preparing)return;event.preventDefault();event.stopImmediatePropagation();const name=prompt.value.trim();if(!name)return;window.RISE_NEW_LEAD?.(name);preparing=false;card.setAttribute('aria-pressed','false');home.classList.remove('registration-started');welcome.querySelector('h1').textContent=(window.riseGreetName&&riseGreetName())?'Тавтай морил, '+riseGreetName()+'!':'Тавтай морил!';welcome.querySelector('p').textContent='Өнөөдрийн ажилд тань юугаар туслах вэ?';prompt.value='';prompt.removeAttribute('maxlength');prompt.placeholder='Хийх ажлаа бичээрэй…';prompt.dispatchEvent(new Event('input',{bubbles:true}));},true);
})();
