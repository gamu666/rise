const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../manager-role-workflows.js'),'utf8'),goalSource=fs.readFileSync(path.join(__dirname,'../manager-goals.js'),'utf8'),directorSource=fs.readFileSync(path.join(__dirname,'../manager-director-views.js'),'utf8');
// The goal page follows the real Ulaanbaatar calendar (2026-11-21), so the fixture registers its students today;
// a registration on the same day number of the previous month must not count towards this month.
const [y,m,d]=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}).format(new Date()).split('-').map(Number),pad=n=>String(n).padStart(2,'0');
const today=`${y}.${pad(m)}.${pad(d)}`,lastMonth=m===1?`${y-1}.12.${pad(d)}`:`${y}.${pad(m-1)}.${pad(d)}`;
const at=ymd=>ymd.replaceAll('.','-')+'T12:00:00+08:00',paid=(registered,amount,day=registered)=>({registered,paid:amount,payments:[{amount,recordedAt:at(day)}]});
const members=[{id:'a',name:'A',rank:1,branch:'One',targets:{revenue:[2000000,5000000,10000000]},students:[paid(today,1000000)]},{id:'b',name:'B',rank:1,branch:'One',students:[paid(lastMonth,500000,today)]},{id:'c',name:'C',rank:1,branch:'Two',students:[paid(today,750000),paid(lastMonth,999999)]}];
const context={Event,window:{addEventListener(){},dispatchEvent(){}},members,branches:['One','Two'],level:4,byId:id=>members.find(m=>m.id===id),openMember(){},workspaceSelect(){},studentOwner:'branch:all',goalToday:d,goalEmptyDay:day=>({day,amount:0,count:0,tasks:0})};vm.createContext(context);vm.runInContext("const dayKey=at=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ulaanbaatar'}).format(new Date(at)).replaceAll('-','.');let goalOwner='branch:all',goalMember=null;let previewDays=[];var doneTasks=[{assignee:'a',completed_at:new Date().toISOString(),title:'T'}];",context);
vm.runInContext(source.split(/\r?\n/).find(l=>l.includes('window.RISE_GOAL_OWNER_CONTEXT=')),context);vm.runInContext(source.split(/\r?\n/).find(l=>l.includes('window.RISE_ROLE_OPEN_MEMBER=openMember;')),context);
vm.runInContext(goalSource.slice(goalSource.indexOf(' function dailyStats(m){'),goalSource.indexOf(' function buckets()')),context);
const owner=()=>context.window.RISE_GOAL_OWNER_CONTEXT(),stats=()=>vm.runInContext("previewDays=window.RISE_GOAL_OWNER_CONTEXT().days;dailyStats('revenue')",context);
assert.equal(owner().targets.revenue[0],4000000);assert.equal(owner().targets.revenue[1],11000000);assert.equal(owner().targets.revenue[2],26000000);assert.equal(stats().pct,56);
assert.equal(owner().days.find(x=>x.day===d).amount,2250000,'last month’s registration on the same day number is left out');
assert.equal(owner().days.find(x=>x.day===d).count,2,'a payment today by someone registered last month is income, not a new student');
context.window.RISE_ROLE_SHOW_GOAL('a');assert.equal(owner().managerRows.length,1);assert.equal(owner().selectedManager.id,'a');assert.equal(owner().targets.revenue[0],2000000);assert.equal(stats().pct,50);
context.window.RISE_ROLE_RETURN_BRANCH();assert.equal(owner().managerRows.length,3,'back returns to where the leader came from (all branches)');
vm.runInContext("goalOwner='branch:0'",context);context.window.RISE_ROLE_SHOW_GOAL('a');assert.equal(owner().days.find(x=>x.day===d).tasks,1,'finished tasks of the person count on their day');context.window.RISE_ROLE_RETURN_BRANCH();assert.equal(owner().managerRows.length,2);assert.equal(owner().targets.revenue[0],3000000);assert.equal(stats().pct,50);
assert.ok(goalSource.includes('ownerContext.targets?.[metric]?.[i]||target'));assert.ok(goalSource.includes('goal-payment-records'));assert.ok(source.includes('choices=level===4?branchChoices:'));
// the general director's Сурагчид lists managers with their income (the hook it calls is defined) and opens their goal detail
assert.ok(directorSource.includes('window.RISE_DIRECTOR_STUDENT_SUMMARY=()=>'));assert.ok(directorSource.includes("row.onclick=()=>window.RISE_ROLE_SHOW_GOAL?.(m.id)"));
// a branch director opens on the branch total, drills into one manager and comes back with one button (2026-12-14)
Object.assign(context,{level:3,teamName:'Салбарын нийт',teamWithSelf:()=>members.filter(m=>m.branch==='One')});
vm.runInContext("goalOwner='team:all';goalMember=null",context);assert.equal(owner().managerRows.length,2);assert.equal(owner().targets.revenue[0],3000000);assert.equal(owner().teamMember,null);assert.equal(owner().targetsSet,false);
context.window.RISE_ROLE_SHOW_GOAL('a');assert.equal(owner().teamMember.name,'A');assert.equal(owner().managerRows,undefined);assert.equal(owner().targetsSet,true);
context.window.RISE_ROLE_RETURN_BRANCH();assert.equal(owner().managerRows.length,2);
console.log('PASS: personal targets, branch target sum, all-branch sum, same denominator for chart/rings, current month only, manager drill-down, branch return and the director manager-income list');
