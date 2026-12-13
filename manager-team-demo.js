// The leader's real team (owner request 2026-12-13; the sample people are gone). manager-crm.js reads the staff list and
// the enrolments this account may see, and keeps them for the tab in sessionStorage 'rise-real-team-v1'; they are read
// here before the team, goal and leaderboard views use them. Without that cache the team is empty, never invented.
(()=>{
 let team=[];
 try{const auth=JSON.parse(localStorage.getItem('rise-auth')||'null'),uid=auth&&auth.user&&auth.user.id,c=JSON.parse(sessionStorage.getItem('rise-real-team-v1')||'null');if(c&&uid&&c.uid===uid&&Array.isArray(c.team)){window.RISE_REAL_TEAM=true;team=c.team;}}catch{}
 window.RISE_TEAM_ROSTER=team;
})();
