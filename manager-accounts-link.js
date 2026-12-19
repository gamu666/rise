// 2026-12-19: the general director's account management (create, rename, reset password, reset two-step, close)
// lives on the work page (work.html #/accounts). The dashboard menu links there, so it is not reached only by
// typing the address. The server allows the admin_* functions to the general director alone.
(()=>{
 const menu=document.querySelector('.figma-menu');
 if(!menu||menu.querySelector('#accounts-link'))return;
 const a=document.createElement('button');a.type='button';a.id='accounts-link';a.setAttribute('aria-label','Данс');a.onclick=()=>{location.href='work.html#/accounts';};
 a.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16.5a3.6 3.6 0 0 1 6.4 0M14 10h4M14 13.5h4"/></svg><span class="nav-label">Данс</span>';
 const place=()=>{const after=menu.querySelector('#attendance-toggle')||menu.querySelector('[data-hub="notif"]')||menu.lastElementChild;after.after(a);};
 place();addEventListener('load',place,{once:true});
})();
