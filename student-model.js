// Pure helpers of the student page (dates, amounts, lesson progress). Records come from the server through class-store.js.
((root)=>{
 const date=value=>typeof value==='string'&&/^\d{4}[-.]\d{2}[-.]\d{2}$/.test(value)?value.replaceAll('.','-'):null;
 const amount=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
 function progress(lessons,records,courseId){const own=lessons.filter(l=>l.courseId===courseId),done=own.filter(l=>records[l.id]?.complete===true).length;return {done,total:own.length,percent:own.length?Math.round(done/own.length*100):0};}
 // Where a student stands in a course, from recorded facts only: lessons given by the timetable, exam scores and practice hours.
 function journey({day,sessions=[],safety=null,final=null,hours=0,required=0,pass=70,visits=null}){
  const theory=sessions.filter(s=>s.kind==='theory'),held=theory.filter(s=>s.date<day).length,passed=score=>score!==null&&score>=pass;
  const steps=[{id:'theory',done:passed(safety)||(visits?visits.used>=visits.total:theory.length>0&&held===theory.length),count:visits?visits.used:held,total:visits?visits.total:theory.length},{id:'safety',done:passed(safety),score:safety},
   {id:'practice',done:required>0&&hours>=required,count:hours,total:required},{id:'final',done:passed(final),score:final}];
  const now=steps.find(s=>!s.done);return {steps:steps.map(s=>({...s,now:s===now})),percent:Math.round(steps.filter(s=>s.done).length/steps.length*100),finished:!now};
 }
 const api={date,amount,progress,journey};root.RISE_STUDENT_MODEL=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
