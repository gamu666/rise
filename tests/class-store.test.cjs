const assert=require('node:assert/strict'),path=require('node:path'),C=require(path.join(__dirname,'../class-store.js'));
// Lesson links: only https, YouTube and Drive in their own player, anything else opens in a new tab.
for(const url of ['https://youtu.be/dQw4w9WgXcQ','https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5','https://m.youtube.com/shorts/dQw4w9WgXcQ','https://youtube.com/live/dQw4w9WgXcQ'])assert.equal(C.media(url).src,'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
assert.equal(C.media('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing').src,'https://drive.google.com/file/d/1AbCdEfGhIjKlMn/preview');
assert.equal(C.media('https://a.mn/v.mp4').kind,'video');assert.equal(C.media('https://youtube.com.evil.mn/watch?v=dQw4w9WgXcQ').kind,'link');assert.equal(C.media('https://youtu.be/"><script>').kind,'link');
for(const bad of ['http://a.mn/v.mp4','javascript:alert(1)','data:text/html,x','text',''])assert.equal(C.media(bad),null);
assert.equal(C.fileProblem({name:'A.PDF',size:10}),'');assert(C.fileProblem({name:'a.html',size:10}));assert(C.fileProblem({name:'a.svg',size:10}));assert(C.fileProblem({name:'a.pdf',size:21*1024*1024}));
// What the student page receives: tuition is the fee minus the recorded payments of the same group.
const d=C.studentData({student:{id:'s',name:'Нэр',login:'st1'},groups:[{id:'g',name:'A',course:'Ковш',fee:'900000',due_date:'2027-01-01'},{id:'h',name:'B',course:'Дамп',fee:0}],payments:[{group_id:'g',amount:'300000',paid_on:'2026-12-01',method:'cash'},{group_id:'g',amount:100000,paid_on:'2026-12-02',method:'x'}],progress:{l:'2026-12-01T00:00:00Z'}});
assert.equal(d.enrollments.g.paid,400000);assert.equal(d.enrollments.g.total,900000);assert.equal(d.enrollments.h.paid,0);assert.equal(d.enrollments.g.payments[0].method,'Бэлнээр');assert.equal(d.enrollments.g.payments[1].method,'Бусад');assert(d.progress.l.complete);assert.deepEqual(d.lessons,[]);
// Seats per class (2026-12-24): free seats are counted by the server, because a manager reads only their own students.
{const fs=require('fs'),path=require('path'),read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),js=read('manager-classes.js');
const lines=['  const seatsOf = ','  const seatsText = '].map(x=>js.split('\n').find(l=>l.startsWith(x))).join('\n');
const seats=(all,taken)=>new Function('S',lines+';return g=>[seatsOf(g),seatsText(g)]')({seatsTaken:new Map(taken==null?[]:[['g',taken]])})({id:'g',seats:all});
assert.deepEqual(seats(24,10),[{all:24,taken:10,free:14,full:false},'14 сул суудал']);assert.equal(seats(10,11)[0].free,0);assert.equal(seats(10,10)[1],'дүүрсэн 10/10');
assert.equal(seats(null,3)[0],null);assert.equal(seats(10,null)[0],null,'no server count, no number');
for(const f of ['supabase/schema.sql','supabase/migrations/2026-12-24-call-back-seats.sql']){const sql=read(f);assert(/function public\.class_seats_taken\(\)/.test(sql));assert(/p_seats smallint default null/.test(sql));}}
// Several teachers and the weekly timetable (2026-12-24).
assert.equal(C.weekText([1,2,3,4,5]),'Даваа–Баасан');assert.equal(C.weekText([4,2]),'Мягмар, Пүрэв');assert.equal(C.weekText([0,6,5],true),'Ба–Ня');assert.equal(C.weekText([0,1,2]),'Даваа, Мягмар, Ням');assert.equal(C.weekText([]),'');
assert.equal(C.hours('09:00:00','11:00:00'),'09:00–11:00');assert.equal(C.hours('09:00',null),'09:00');
{const fs=require('fs'),path=require('path'),read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),real=read('rise-real.js'),window={};
new Function('window',real.slice(real.indexOf('window.RISE_COURSES = {'),real.indexOf('\n};\n')+4))(window);const R=window.RISE_COURSES;
for(const h of R.hours){for(const c of h.of)assert(R.list.includes(c),c+' is a course');for(const x of h.at){assert(/^\d\d:\d\d-\d\d:\d\d$/.test(x));const [a,b]=x.split('-');assert(a<b);}assert(h.days.every(d=>d>=0&&d<7));}
// one class can teach several courses: the ХММ set shows by its name and all three share the same hours
const hmm=R.join(R.sets[0].of);assert.equal(hmm,'Экскаватор оператор + Дамп оператор + Ковш оператор');assert.equal(R.short(hmm),'ХММ (3 сургалт)');assert.equal(R.short(hmm+' + Гагнуур'),'ХММ (3 сургалт) + Гагнуур');assert.equal(R.short('Экскаватор оператор + Дамп оператор'),'Экскаватор оператор + Дамп оператор');
assert.ok(R.sets[0].of.every(c=>R.list.includes(c)&&R.hoursOf(c)===R.hoursOf(R.sets[0].of[0])));
assert.deepEqual(R.hoursOf('Маникюр').at,['09:00-11:00','13:00-15:00','16:00-18:00','19:00-21:00']);assert.equal(R.hoursOf('Нярав').at.length,3,'older records without (танхим)');assert.equal(R.hoursOf('Нярав (онлайн)'),null);assert.equal(R.hoursOf('Үсчин').terms.length,2);
const js=read('manager-classes.js'),line=js.split('\n').find(l=>l.startsWith('    const endOf = ')),endOf=new Function(line+';return endOf')();
assert.equal(endOf('2026-12-28',{days:14}),'2027-01-10');assert.equal(endOf('2026-12-29',{days:21}),'2027-01-18');assert.equal(endOf('2026-12-28',{months:1}),'2027-01-27');assert.equal(endOf('2027-01-31',{months:1}),'2027-02-27','a short month');
const sql=read('supabase/schema.sql'),mig=read('supabase/migrations/2026-12-24-class-timetable.sql');
for(const text of [sql,mig]){assert(/p_co_teachers uuid\[\] default null, p_week_days smallint\[\] default null/.test(text));assert.equal((text.match(/me\.id = any \(c\.co_teachers\)/g)||[]).length,3,'every teacher of the class has the same rights');}
const body=t=>t.slice(t.indexOf('create or replace function private.fill_class_sessions'),t.indexOf('  perform private.fill_class_sessions(old, r);'));assert.equal(body(sql),body(read('supabase/migrations/2026-12-25-class-visits.sql')),'schema.sql and the newest migration are the same');
// A class without an end (2026-12-25): the length is a number of visits, counted from each student's own attendance.
assert.deepEqual(R.hoursOf('Маникюр').visits,[7,14,30]);for(const c of ['Маникюр','Сормуус','Үсчин','Нярав (танхим)','Нягтлан (танхим)','Гагнуур'])assert(R.hoursOf(c).visits.every(n=>n>0&&n<=200),c+' opens without dates');for(const c of ['Экскаватор оператор','Сантехник'])assert(!R.hoursOf(c).visits,c+' opens with dates');
const day=n=>new Date(Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}).format(new Date()))+n*864e5).toISOString().slice(0,10),ses=(g,n,kind='theory')=>({group_id:g,day:day(n),time:'09:00',kind});
const home=marks=>C.studentData({student:{id:'s',name:'Нэр',login:'st1'},groups:[{id:'v',name:'Маникюр 09 цаг 7 хоног',course:'Маникюр',visits:7,fee:0},{id:'g',name:'A',course:'Ковш',ends:day(30),fee:0}],
 sessions:[...Array.from({length:40},(_,i)=>ses('v',i-4)),ses('v',35,'exam'),...Array.from({length:20},(_,i)=>ses('g',i))],attendance:marks.map(([n,present])=>({group_id:'v',day:day(n),present}))});
const ahead=h=>h.schedule.filter(x=>x.courseId==='v'&&x.kind==='theory'&&x.date>=day(0)).length;
assert.equal(ahead(home([])),7);assert.equal(ahead(home([[-2,true],[-1,false]])),6,'a missed day is not used up');assert.equal(ahead(home([[-1,true],[0,true]])),6,'five to go and today');
assert.equal(home([[-2,true],[-1,false]]).me.courses[0].used,1);assert.equal(home([]).schedule.filter(x=>x.courseId==='g').length,20,'classes with dates are not cut');assert.equal(home([]).schedule.filter(x=>x.kind==='exam').length,1);
assert.equal(ahead(home(Array.from({length:7},(_,i)=>[-1-i,true]))),0);
const mgr=read('manager.js').split('\n'),fn=x=>mgr.find(l=>l.startsWith('function '+x)),state=new Function(fn('learningState(')+';return learningState')(),soon=new Function('thisMonth',fn('finishingSoon(')+';return finishingSoon')(()=>'2026-12');
const st=(used,paid=1)=>state({registered:'2026.12.01',ends:'',visits:14,used,total:1,paid});assert.equal(st(7).progress,.5);assert.equal(st(7).label,'Суралцаж байгаа');assert.equal(st(14).label,'Төгссөн');assert.equal(st(15,0).label,'Төлбөр дутуу');
assert(soon({visits:14,used:11,ends:''}));assert(!soon({visits:14,used:3,ends:''}));assert(!soon({visits:null,ends:''}));
const J=require('../student-model.js').journey;assert.deepEqual(J({day:day(0),visits:{used:7,total:7}}).steps[0],{id:'theory',done:true,count:7,total:7,now:false});}
// More than 1000 rows are read in pages; refusals become readable text.
(async()=>{
 const all=Array.from({length:2100},(_,i)=>i);assert.equal((await C.pull(()=>({range:async(a,z)=>({data:all.slice(a,z+1),error:null})}))).length,2100);
 await assert.rejects(C.run(Promise.resolve({data:null,error:{message:'new row violates row-level security policy'}})),/эрхгүй/);
 console.log('PASS: lesson link and file rules, tuition from recorded payments, paged reading, readable refusals, class hours and course lengths');
})().catch(e=>{console.error(e);process.exitCode=1;});
