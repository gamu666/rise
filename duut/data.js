// Sample centre: invented people, customers and figures. Same figures every time for the same day.
const TZ = 'Asia/Ulaanbaatar', DAY = 864e5;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
const clock = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date());
const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const weekday = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday = 0
const DAYS = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням'];
const dayText = d => d === today() ? 'Өнөөдөр' : d === shift(today(), 1) ? 'Маргааш' : `${+d.slice(5, 7)} сарын ${+d.slice(8)}, ${DAYS[weekday(d)]}`;

const STAFF = [
  { id: 's1', name: 'Б. Саруул', role: 'Ахлах менежер', branch: 1, target: 6e6 },
  { id: 's2', name: 'Д. Номин', role: 'Менежер', branch: 1, target: 5e6 },
  { id: 's3', name: 'Э. Тэмүүжин', role: 'Менежер', branch: 1, target: 5e6 },
  { id: 's4', name: 'Г. Энэрэл', role: 'Менежер', branch: 2, target: 5e6 },
  { id: 's5', name: 'Н. Билгүүн', role: 'Менежер', branch: 2, target: 4e6 },
  { id: 's6', name: 'О. Номин', role: 'Менежер', branch: 2, target: 4e6 },
  { id: 'dev', name: 'Га', role: 'Хөгжүүлэгч', branch: null, target: 0 },
];
STAFF.forEach((p, i) => { p.pic = `duut/a/${i + 1}.jpg`; });
try { const saved = JSON.parse(localStorage.getItem('voice-names') || '{}'); STAFF.forEach(p => { if (saved[p.id]) p.name = saved[p.id]; }); } catch { /* names stay as they are */ }
const MANAGERS = STAFF.filter(p => p.id !== 'dev'), person = id => STAFF.find(p => p.id === id);
const given = p => p.name.replace(/^[^\s.]{1,3}\.\s*/, ''); // the name without its initial
const words = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

const seed = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

// Income of one manager on one day; none on Sundays.
const income = (p, d) => weekday(d) === 6 || seed(p.id + d) < .25 ? 0 : Math.round(p.target / 6 * (.4 + seed(d + p.id + 'x') * 1.3) / 5e4) * 5e4;

// Morning check-in; work starts at 09:00.
function attendance(p, d) {
  if (d === today() && p.id === 's5') return { state: 'absent', text: 'Ирээгүй' };
  if (d === today() && p.id === 's6') return { state: 'leave', text: 'Чөлөөтэй' };
  if (d === today() && p.id === 's3') return { state: 'late', text: '09:24, хоцорсон' };
  const r = seed('in' + p.id + d);
  if (d !== today() && r < .06) return { state: 'absent', text: 'Ирээгүй' };
  if (d !== today() && r > .88) return { state: 'late', text: '09:' + (10 + Math.round(seed(d + p.id) * 25)) + ', хоцорсон' };
  return { state: 'in', text: '08:' + (35 + Math.round(seed(p.id + 'm' + d) * 23)) };
}

// Each manager's own customers to call today, longest overdue first.
const LEADS = {};
(() => {
  const names = ['Анударь', 'Тэнгис', 'Хулан', 'Ганзориг', 'Мишээл', 'Оюунаа', 'Баярмаа', 'Ананд', 'Сүндэр', 'Цэлмэг', 'Марал', 'Золбоо', 'Уянга', 'Энхрий', 'Дөлгөөн', 'Сарнай', 'Амин', 'Хонгор', 'Нандин', 'Тэргэл', 'Есүй', 'Мандах', 'Гэрэлт', 'Одод', 'Жавхаа', 'Тамир', 'Ивээл'];
  const letters = 'БГДЖМНОСТЦЧЭ', courses = ['Маникюр', 'Ковш', 'Хумсны дизайн', 'Гоо засал', 'Экскаватор'];
  let n = 0;
  [5, 6, 4, 5, 3, 4].forEach((count, m) => {
    LEADS[MANAGERS[m].id] = Array.from({ length: count }, (_, i) => {
      const k = n++, late = i < count % 3 ? 3 - i : 0;
      return { name: `${letters[k * 5 % 12]}. ${names[k]}`, phone: '9900 ' + String(k + 1).padStart(4, '0'), course: courses[k * 3 % 5], late, why: late ? `${late} хоног хэтэрсэн` : i % 2 ? 'Шинэ, залгаагүй' : 'Өнөөдөр залгах' };
    });
  });
})();
