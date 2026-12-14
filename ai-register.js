// AI-аар бүртгэх (owner request 2026-12-14): a box at the top of the registration forms. The manager pastes a chat or a
// photo, the Edge Function read-registration reads it, the form is filled in and the manager checks and saves it as usual.
// The box stays hidden until the server says the AI is connected, so the forms work the same without it.
(() => {
  if (!window.RISE?.sb) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const FIELD = { name: 'нэр', phone: 'утас', course: 'сургалт', source: 'эх сурвалж', total_fee: 'нийт төлбөр', paid: 'төлсөн дүн', paid_on: 'төлсөн огноо' };
  const NO = 'AI-тай холбогдож чадсангүй. Дахин оролдох эсвэл гараар бөглөнө үү.';
  async function call(body) {
    const { data, error } = await RISE.sb.functions.invoke('read-registration', { body });
    if (error) throw Error(NO); if (data?.error) throw Error(data.error); return data || {};
  }
  let ready = null; // asked once per page; a failed question is asked again at the next form
  const connected = () => ready ||= call({ check: true }).then(r => !!r.ready, () => { ready = null; return false; });
  // a photo is made smaller before it leaves the phone: readable handwriting, quick to send, no location data
  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
    const ink = canvas.getContext('2d'); ink.fillStyle = '#fff'; ink.fillRect(0, 0, canvas.width, canvas.height); ink.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { type: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .85).split(',')[1] };
  }
  let found = []; // several people read from one list stay here for the next form on this page

  // fill(person) puts the values into the form and returns { inputs: {field: input}, notes: [text] }
  function attach(form, { courses = [], fill }) {
    const box = document.createElement('section'); box.className = 'ai-fill'; box.hidden = true; box.setAttribute('aria-label', 'AI-аар бөглөх');
    box.innerHTML = `<label>AI-аар бөглөх<textarea rows="3" maxlength="12000" placeholder="Чатаа энд буулгах эсвэл зураг оруулна"></textarea></label>
      <div class="ai-fill-photo" hidden><img alt="Оруулсан зураг"><span></span><button type="button" data-ai="drop" aria-label="Зураг хасах">×</button></div>
      <div class="ai-fill-actions"><button type="button" class="crm-secondary" data-ai="photo">Зураг оруулах</button><button type="button" class="crm-secondary ai-fill-go" data-ai="read">Уншиж бөглөх</button></div>
      <input type="file" accept="image/*" hidden><p class="ai-fill-status" role="status" hidden></p><div class="ai-fill-people" hidden></div>
      <p class="ai-fill-hint">Оруулсан мэдээлэл Claude AI руу илгээгдэнэ. Иргэний үнэмлэхний зураг бүү оруулаарай.</p>`;
    form.prepend(box);
    const $ = s => box.querySelector(s), text = $('textarea'), picker = $('input[type=file]'), status = $('.ai-fill-status'), people = $('.ai-fill-people'), preview = $('.ai-fill-photo');
    let photo = null, busy = false;
    const say = (value, bad = false) => { status.textContent = value; status.hidden = !value; status.classList.toggle('bad', bad); };
    async function take(file) {
      if (!file) return;
      try { photo = await shrink(file); $('img').src = `data:${photo.type};base64,${photo.data}`; preview.querySelector('span').textContent = file.name || 'Зураг'; preview.hidden = false; say(''); }
      catch { say('Энэ зургийг нээж чадсангүй. JPG эсвэл PNG зураг оруулна уу.', true); }
    }
    const drop = () => { photo = null; preview.hidden = true; $('img').removeAttribute('src'); picker.value = ''; };
    function use(person) {
      person.used = true;
      form.querySelectorAll('.ai-check').forEach(x => x.classList.remove('ai-check'));
      const { inputs = {}, notes = [] } = fill(person) || {};
      const doubt = (person.unsure || []).filter(k => inputs[k] && person[k] != null); doubt.forEach(k => inputs[k].classList.add('ai-check'));
      say(['Бөглөлөө. Хадгалахын өмнө шалгаарай.', doubt.length ? 'Эргэлзээтэй: ' + doubt.map(k => FIELD[k]).join(', ') + '.' : '', ...notes].filter(Boolean).join(' '));
      draw();
    }
    function draw() {
      people.hidden = found.length < 2;
      people.innerHTML = people.hidden ? '' : `<span>${found.length} хүн олдлоо. Нэг нэгээр нь бүртгэнэ:</span>` + found.map((p, i) => `<button type="button" data-person="${i}" class="${p.used ? 'used' : ''}">${p.used ? '✓ ' : ''}${esc(p.name || p.phone || 'Нэргүй')}</button>`).join('') + '<button type="button" data-ai="clear">Жагсаалт цэвэрлэх</button>';
      people.querySelectorAll('[data-person]').forEach(b => { b.onclick = () => use(found[b.dataset.person]); });
      const clear = people.querySelector('[data-ai=clear]'); if (clear) clear.onclick = () => { found = []; say(''); draw(); };
    }
    async function read() {
      if (busy) return; if (!text.value.trim() && !photo) { say('Чат, бичвэр эсвэл зураг оруулна уу.', true); text.focus(); return; }
      busy = true; box.querySelectorAll('button').forEach(b => { b.disabled = true; }); say('Уншиж байна…');
      try {
        const list = ((await call({ text: text.value, image: photo, courses })).people || []).filter(p => p && (p.name || p.phone));
        if (!list.length) say('Нэр, утас олдсонгүй. Арай тодорхой бичвэр эсвэл зураг оруулна уу.', true);
        else { found = list; text.value = ''; drop(); if (list.length === 1) use(list[0]); else { say(''); draw(); } }
      } catch (e) { say(e.message || NO, true); }
      finally { busy = false; box.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
    }
    $('[data-ai=photo]').onclick = () => picker.click(); picker.onchange = () => take(picker.files[0]);
    $('[data-ai=drop]').onclick = drop; $('[data-ai=read]').onclick = read;
    text.addEventListener('paste', e => { const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (file) { e.preventDefault(); take(file); } });
    if (found.length && found.every(p => p.used)) found = [];
    draw();
    connected().then(on => { if (on) box.hidden = false; });
  }
  window.RISE_AI = { attach };
})();
