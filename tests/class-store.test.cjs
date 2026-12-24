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
// More than 1000 rows are read in pages; refusals become readable text.
(async()=>{
 const all=Array.from({length:2100},(_,i)=>i);assert.equal((await C.pull(()=>({range:async(a,z)=>({data:all.slice(a,z+1),error:null})}))).length,2100);
 await assert.rejects(C.run(Promise.resolve({data:null,error:{message:'new row violates row-level security policy'}})),/эрхгүй/);
 console.log('PASS: lesson link and file rules, tuition from recorded payments, paged reading, readable refusals');
})().catch(e=>{console.error(e);process.exitCode=1;});
