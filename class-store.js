// Groups, lessons, timetable, attendance and homework on the server, shared by the teacher and student pages
// (supabase/migrations/2026-12-13-classes.sql). The database decides what each account may read or write; this file only
// fetches those rows, gives them the names the pages use (courseId = group id) and sends changes back.
((root) => {
  const BUCKET = 'class-files', FILE_LIMIT = 20 * 1024 * 1024;
  const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  const extension = name => (/\.([a-z0-9]+)$/i.exec(String(name || ''))?.[1] || '').toLowerCase();
  const ACCEPT = Object.keys(TYPES).map(e => '.' + e).join(',');
  const fileProblem = file => !TYPES[extension(file?.name)] ? 'PDF, зураг, Word, PowerPoint, Excel, TXT файл сонгоно уу.' : file.size > FILE_LIMIT ? 'Файл 20 MB-аас бага байна.' : '';

  // How a lesson link is shown: YouTube and Google Drive play in their own frame, a direct MP4/WebM in <video>,
  // anything else opens in a new tab. Only https links are accepted.
  function media(value) {
    let url; try { url = new URL(value); } catch { return null; }
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.replace(/^(www|m|music)\./, ''), id = /^[\w-]{6,20}$/;
    if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const part = url.pathname.split('/').filter(Boolean);
      const video = host === 'youtu.be' ? part[0] : ['embed', 'shorts', 'live'].includes(part[0]) ? part[1] : url.searchParams.get('v');
      if (id.test(video || '')) return { kind: 'frame', src: 'https://www.youtube-nocookie.com/embed/' + video + '?rel=0', url: url.href };
    }
    if (host === 'drive.google.com') {
      const file = /\/file\/d\/([\w-]{10,})/.exec(url.pathname)?.[1] || url.searchParams.get('id');
      if (/^[\w-]{10,}$/.test(file || '')) return { kind: 'frame', src: 'https://drive.google.com/file/d/' + file + '/preview', url: url.href };
    }
    if (/\.(mp4|webm|mov)$/i.test(url.pathname)) return { kind: 'video', src: url.href, url: url.href };
    return { kind: 'link', src: url.href, url: url.href };
  }

  // «Даваа–Баасан», «Мягмар, Пүрэв» or short «Да–Ба» from week day numbers (0 = Sunday); the week starts on Monday.
  const WEEK = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
  function weekText(days, short) {
    const list = [...new Set((days || []).map(Number))].sort((a, b) => (a || 7) - (b || 7)), name = d => short ? WEEK[d].slice(0, 2) : WEEK[d], runs = [];
    for (const d of list) { const last = runs.at(-1); if (last && (last.at(-1) || 7) + 1 === (d || 7)) last.push(d); else runs.push([d]); }
    return runs.map(r => r.length > 2 ? name(r[0]) + '–' + name(r.at(-1)) : r.map(name).join(', ')).join(', ');
  }
  const clock = t => t ? String(t).slice(0, 5) : '', hours = (from, to) => clock(from) + (to ? '–' + clock(to) : '');

  const sb = () => { if (!root.RISE) throw Error('Систем ачаалагдсангүй. Хуудсаа дахин ачаална уу.'); return root.RISE.sb; };
  function friendly(error) {
    const m = String(error?.message || error || '');
    if (/row-level security|permission denied/i.test(m)) return 'Энэ үйлдлийг хийх эрхгүй байна.';
    if (/duplicate key/i.test(m)) return 'Ийм бүртгэл аль хэдийн байна.';
    if (/exceeded the maximum|too large/i.test(m)) return 'Файл 20 MB-аас бага байна.';
    if (/jwt|refresh token/i.test(m)) return 'Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү.';
    return root.RISE ? root.RISE.message(error) : m;
  }
  async function run(query) { const { data, error } = await query; if (error) throw Object.assign(Error(friendly(error)), { code: error.code }); return data; }
  // The API returns at most 1000 rows at a time; a term of attendance is more than that.
  async function pull(build) {
    const rows = [];
    for (let from = 0; ; from += 1000) { const part = await run(build().range(from, from + 999)); rows.push(...part); if (part.length < 1000) return rows; }
  }

  // Balance payments of enrolled people without a class (2026-12-22); empty on a server that does not have the table yet.
  const leadPayments = () => pull(() => sb().from('lead_payments').select('*').order('paid_on').order('id')).catch(e => { if (['42P01', 'PGRST205'].includes(e.code)) return []; throw e; });

  async function upload(folder, file) {
    const problem = fileProblem(file); if (problem) throw Error(problem);
    const ext = extension(file.name), path = folder + '/' + crypto.randomUUID() + '.' + ext;
    await run(sb().storage.from(BUCKET).upload(path, file, { contentType: TYPES[ext], upsert: false }));
    return { path, name: file.name.slice(0, 200), mime: TYPES[ext] };
  }
  // A link that works for ten minutes, for this signed-in person's permitted files only.
  async function fileUrl(path, download) { return (await run(sb().storage.from(BUCKET).createSignedUrl(path, 600, download ? { download } : undefined))).signedUrl; }

  // ───────────── teacher
  const EMPTY = () => ({ status: 'ready', branch: '', courses: [], lessons: [], assignments: [], schedule: [], attendance: [], submissions: [], progress: [], practice: [], exams: [], leaves: [], notices: [] });
  const teacher = {
    async load() {
      const me = await root.RISE.profile();
      if (!me) return { ...EMPTY(), status: 'session' };
      const [groups, branches] = await Promise.all([
        run(sb().from('class_groups').select('id,name,course,starts,ends,visits,practice_hours,teacher_id,co_teachers,week_days,start_time,end_time,room').or(`teacher_id.eq.${me.id},co_teachers.cs.{${me.id}}`).eq('active', true).order('created_at')),
        run(sb().from('branches').select('id,name'))]);
      const out = { ...EMPTY(), branch: branches.find(b => b.id === me.branch_id)?.name || '' };
      if (!groups.length) return out;
      const ids = groups.map(g => g.id), of = (table, columns, ...order) => pull(() => order.reduce((q, o) => q.order(o), sb().from(table).select(columns).in('group_id', ids)));
      const mates = [...new Set(groups.flatMap(g => [g.teacher_id, ...g.co_teachers]))].filter(id => id && id !== me.id);
      const [people, members, lessons, assignments, schedule, attendance, practice, exams, leaves, notices, submissions, progress] = await Promise.all([
        mates.length ? run(sb().from('profiles').select('id,display_name').in('id', mates).eq('active', true)) : [],
        of('class_members', 'group_id,student_id,status,students(name,phone,active)', 'joined_at', 'student_id'),
        of('lessons', '*', 'created_at', 'id'), of('assignments', '*', 'created_at', 'id'), of('class_sessions', '*', 'day', 'start_time', 'id'),
        of('class_attendance', 'group_id,student_id,day,present', 'day', 'student_id', 'group_id'), of('practice_log', '*', 'day', 'id'),
        of('exam_results', '*', 'student_id', 'exam', 'group_id'), of('student_leave', '*', 'created_at', 'id'), of('class_notices', '*', 'created_at', 'id'),
        pull(() => sb().from('submissions').select('*,assignments!inner(group_id)').in('assignments.group_id', ids).order('submitted_at').order('student_id')),
        pull(() => sb().from('lesson_progress').select('lesson_id,student_id,lessons!inner(group_id)').in('lessons.group_id', ids).order('lesson_id').order('student_id'))]);
      out.courses = groups.map(g => ({ id: g.id, name: g.course, group: g.name, starts: g.starts, ends: g.ends, visits: g.visits || null, practice: g.practice_hours,
        when: g.week_days.length ? [weekText(g.week_days) + ' ' + hours(g.start_time, g.end_time), g.room].filter(Boolean).join(' · ') : '',
        teachers: [g.teacher_id, ...g.co_teachers].map(id => people.find(p => p.id === id)?.display_name.replace(/^Салбар\s*\d+\s*·\s*/, '')).filter(Boolean),
        students: members.filter(m => m.group_id === g.id && m.status === 'active' && m.students).map(m => ({ id: m.student_id, name: m.students.name, phone: m.students.phone || '' })).sort((a, b) => a.name.localeCompare(b.name, 'mn')) }));
      out.lessons = lessons.map(lessonRow);
      out.assignments = assignments.map(a => ({ id: a.id, courseId: a.group_id, title: a.title, description: a.description, due: a.due, createdAt: a.created_at }));
      out.schedule = schedule.map(s => ({ id: s.id, courseId: s.group_id, date: s.day, time: clock(s.start_time), end: clock(s.end_time), kind: s.kind, title: s.title || '', location: s.location || '' }));
      out.attendance = attendance.map(a => ({ courseId: a.group_id, studentId: a.student_id, date: a.day, present: a.present }));
      out.practice = practice.map(p => ({ id: p.id, courseId: p.group_id, studentId: p.student_id, date: p.day, hours: Number(p.hours) }));
      out.exams = exams.map(e => ({ courseId: e.group_id, studentId: e.student_id, exam: e.exam, score: e.score, date: e.day }));
      out.leaves = leaves.map(r => ({ id: r.id, courseId: r.group_id, studentId: r.student_id, start: r.start_date, end: r.end_date, reason: r.reason, status: r.status, note: r.note || '' })).reverse();
      out.notices = notices.map(n => ({ id: n.id, courseId: n.group_id, text: n.body, createdAt: n.created_at }));
      out.submissions = submissions.map(s => ({ id: s.assignment_id + ':' + s.student_id, assignmentId: s.assignment_id, studentId: s.student_id, text: s.body || '', filePath: s.file_path, fileName: s.file_name, submittedAt: s.submitted_at,
        review: s.graded_at ? { score: s.score, feedback: s.feedback || '' } : null }));
      out.progress = progress.map(p => ({ lessonId: p.lesson_id, studentId: p.student_id }));
      return out;
    },
    // `lesson` carries either url or a new `file`, or keeps the stored file. A replaced file is removed afterwards.
    async saveLesson(lesson, file) {
      let path = lesson.filePath || null, name = lesson.fileName || null, mime = lesson.mime || null, url = lesson.url || null;
      if (file) ({ path, name, mime } = await upload(lesson.courseId + '/lessons', file)), url = null;
      if (url) path = name = mime = null;
      const row = { group_id: lesson.courseId, title: lesson.title, section: lesson.section || null, description: lesson.description || null, type: lesson.type, status: lesson.status, url, file_path: path, file_name: name, mime };
      try { await run(lesson.id ? sb().from('lessons').update({ ...row, updated_at: new Date().toISOString() }).eq('id', lesson.id).select('id').single() : sb().from('lessons').insert(row).select('id').single()); }
      catch (error) { if (file) removeFile(path); throw error; }
      if (lesson.oldFile && lesson.oldFile !== path) removeFile(lesson.oldFile);
    },
    setLessonStatus: (id, status) => run(sb().from('lessons').update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('id').single()),
    async deleteLesson(lesson) { await run(sb().from('lessons').delete().eq('id', lesson.id).select('id').single()); if (lesson.filePath) removeFile(lesson.filePath); },
    addAssignment: a => run(sb().from('assignments').insert({ group_id: a.courseId, title: a.title, description: a.description, due: a.due }).select('id').single()),
    deleteAssignment: id => run(sb().from('assignments').delete().eq('id', id).select('id').single()),
    addSessions: (courseId, days, s) => run(sb().from('class_sessions').upsert(days.map(day => ({ group_id: courseId, day, start_time: s.time, end_time: s.end || null, kind: s.kind, title: s.title || null, location: s.location || null })), { onConflict: 'group_id,day,start_time', ignoreDuplicates: true }).select('id')),
    deleteSession: id => run(sb().from('class_sessions').delete().eq('id', id).select('id').single()),
    saveAttendance: (courseId, day, marks) => run(sb().from('class_attendance').upsert(marks.map(m => ({ group_id: courseId, student_id: m.studentId, day, present: m.present })), { onConflict: 'group_id,student_id,day' })),
    addPractice: (courseId, studentId, day, hours) => run(sb().from('practice_log').insert({ group_id: courseId, student_id: studentId, day, hours })),
    deletePractice: id => run(sb().from('practice_log').delete().eq('id', id).select('id').single()),
    saveExam: (courseId, studentId, exam, score, day) => run(sb().from('exam_results').upsert({ group_id: courseId, student_id: studentId, exam, score, day, updated_at: new Date().toISOString() }, { onConflict: 'group_id,student_id,exam' })),
    grade: (assignmentId, studentId, score, feedback) => run(sb().rpc('grade_submission', { p_assignment: assignmentId, p_student: studentId, p_score: score, p_feedback: feedback })),
    sendNotice: (courseId, text) => run(sb().from('class_notices').insert({ group_id: courseId, body: text })),
    deleteNotice: id => run(sb().from('class_notices').delete().eq('id', id).select('id').single()),
    decideLeave: (id, status, note) => run(sb().rpc('decide_student_leave', { p_id: id, p_status: status, p_note: note || null }))
  };
  function removeFile(path) { sb().storage.from(BUCKET).remove([path]).catch(() => {}); }
  function lessonRow(l) { return { id: l.id, courseId: l.group_id, title: l.title, section: l.section || '', description: l.description || '', type: l.type, status: l.status || 'ready', url: l.url || '', filePath: l.file_path || '', fileName: l.file_name || '', mime: l.mime || '' }; }

  // ───────────── student
  const METHODS = { transfer: 'Дансаар', cash: 'Бэлнээр', card: 'Картаар', qpay: 'QPay', loan: 'Зээлийн апп', other: 'Бусад' };
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date());
  // How many times a student has come to a class (one attendance mark a day).
  const usedBy = (attendance, group) => attendance.filter(a => a.group_id === group && a.present).length;
  // A class without an end has lessons far ahead: a student sees only as many of them as they still have to come to.
  function ahead(sessions, groups, attendance, day = today()) {
    const left = new Map(groups.filter(g => g.visits).map(g => {
      const came = attendance.some(a => a.group_id === g.id && a.day === day);
      const next = [...new Set(sessions.filter(s => s.group_id === g.id && s.kind === 'theory' && (came ? s.day > day : s.day >= day)).map(s => s.day))].sort();
      return [g.id, new Set(next.slice(Math.max(0, g.visits - usedBy(attendance, g.id))))];
    }));
    return sessions.filter(s => s.kind !== 'theory' || !left.get(s.group_id)?.has(s.day));
  }
  // Turns student_home() into the records the student page reads.
  function studentData(h) {
    const groups = h.groups || [], rows = key => h[key] || [];
    return {
      me: { id: h.student.id, name: h.student.name, login: h.student.login, phone: h.student.phone || '', branch: h.student.branch || '', manager: h.student.manager || null,
        courses: groups.map(g => ({ id: g.id, name: g.course, group: g.name, teacher: g.teacher || '', starts: g.starts, ends: g.ends, visits: g.visits || null, used: usedBy(rows('attendance'), g.id), practice: g.practice_hours })) },
      lessons: rows('lessons').map(lessonRow),
      progress: Object.fromEntries(Object.entries(h.progress || {}).map(([id, at]) => [id, { complete: true, completedAt: at }])),
      schedule: ahead(rows('sessions'), groups, rows('attendance')).map(s => ({ courseId: s.group_id, date: s.day, time: s.time, end: s.end || '', kind: s.kind, title: s.title || '', location: s.location || '' })),
      attendance: rows('attendance').map(a => ({ courseId: a.group_id, date: a.day, present: a.present })),
      practice: rows('practice').map(p => ({ courseId: p.group_id, date: p.day, hours: Number(p.hours) })),
      exams: rows('exams').map(e => ({ courseId: e.group_id, exam: e.exam, score: e.score, date: e.day })),
      enrollments: Object.fromEntries(groups.map(g => { const payments = rows('payments').filter(p => p.group_id === g.id).map(p => ({ amount: Number(p.amount), recordedAt: p.paid_on, method: METHODS[p.method] || METHODS.other }));
        return [g.id, { total: Number(g.fee), paid: payments.reduce((n, p) => n + p.amount, 0), dueDate: g.due_date, payments }]; })),
      certificates: rows('certificates').map(c => ({ courseId: c.group_id, status: c.status })),
      leaves: rows('leaves').map(r => ({ id: r.id, courseId: r.group_id, start: r.start, end: r.end, reason: r.reason, status: r.status, note: r.note || '', createdAt: r.created_at, decidedAt: r.decided_at })),
      notices: rows('notices').map(n => ({ id: n.id, courseId: n.group_id, text: n.body, createdAt: n.created_at, by: n.by || '' }))
    };
  }
  const student = {
    async load() { const h = await run(sb().rpc('student_home')); return h ? studentData(h) : null; },
    completeLesson: id => run(sb().rpc('student_complete_lesson', { p_lesson: id })),
    requestLeave: (courseId, start, end, reason) => run(sb().rpc('student_request_leave', { p_group: courseId, p_start: start, p_end: end, p_reason: reason }))
  };

  // Classes without an end: how many times each student has come. The pages still open if this fails.
  const visitsUsed = () => run(sb().rpc('class_visits')).then(rows => rows || []).catch(() => []);

  const api = { visitsUsed, teacher, student, studentData, weekText, hours, media, fileUrl, fileProblem, run, pull, leadPayments, ACCEPT, METHODS };
  root.RISE_CLASSES = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
