// js/admin.js — 연수취합 담당자 화면 (admin.html?s=학교ID)
import { configReady, db, ref, get, set, update, push, onValue, ensureAuth, isDenied, serverTimestamp } from './fb.js';
import { STAFF_CATEGORIES, XLSX_URL, FIREBASE_CONFIG } from './config.js';
import {
  $, esc, getParam, store, toast, todayStr, schoolYear, dday, ddayLabel, ddayClass, fmtDate, fmtTime,
  normName, courseScore, TITLE_OK, isTarget, sortStaff, stateBadge, STATE_LABEL, copyText, confirmBox, promptBox,
  staffLabel, parseStaffLine, inYear, findSchoolBox, bindFindSchool
} from './util.js';
import { meetingAdmin } from './meeting-admin.js';

const app = $('#app');
const S = {
  sid: getParam('s') || (getParam('list') != null ? null : store.get('lastAdminSid')), user: null,
  info: null, settings: {}, staff: {}, courses: {}, subs: {}, status: {},
  tab: 'board', courseId: null, year: schoolYear(), boardView: 'course', filter: 'all', started: false,
  staffYear: null, migrated: false
};
const offs = [];
const MA = meetingAdmin({
  S: S, sid: function () { return S.sid; }, uid: function () { return S.user.uid; },
  schedule: function () { schedule(); }, staffList: function (y) { return staffList(y); },
  categories: function () { return categories(); }, link: function (p) { return link(p); },
  activeYear: function () { return activeYear(); },
  errToast: function (e) { errToast(e); }
});

function fail(title, msg) {
  $('#topRight').innerHTML = '';
  app.innerHTML = '<div class="card center-box"><h2>' + esc(title) + '</h2><p class="muted">' + msg + '</p></div>';
}
/* 🏫 취합 중인 학교 고르기 (2026-12-13): schoolList 에 있는 학교 이름을 보여 주고, 고르면 그 학교 관리자 코드 화면으로.
   학교 기록은 기기가 아니라 Firebase 에 있으니 기기를 바꿔도 여기서 고르고 코드만 넣으면 된다. */
async function pickSchool() {
  $('#topRight').innerHTML = '';
  app.className = 'wrap';
  app.innerHTML = '<div class="loading"><div class="spinner"></div>학교 목록을 불러오는 중…</div>';
  let list = {};
  try { S.user = S.user || await ensureAuth(); list = (await get(ref(db, 'schoolList'))).val() || {}; }
  catch (e) { console.warn('학교 목록', e); }
  const rows = Object.keys(list).map(function (id) { return { id: id, name: String((list[id] || {}).name || '') }; })
    .filter(function (r) { return r.name; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
  const last = store.get('lastAdminSid');
  const item = function (r) {
    return '<button class="name-btn school-btn" data-pick="' + esc(r.id) + '">' + esc(r.name) + (r.id === last ? ' <small class="muted">· 최근</small>' : '') + '</button>';
  };
  app.innerHTML = '<div class="card center-box"><h2>어느 학교의 담당자인가요?</h2>' +
    '<p class="muted small">학교를 고르고 관리자 코드를 넣으면 들어가요. 학교 기록은 인터넷(Firebase)에 저장돼 있어서 기기를 바꿔도 그대로예요.</p>' +
    (rows.length > 6 ? '<input id="schoolFind" class="input mt" placeholder="학교 이름 찾기" autocomplete="off">' : '') +
    '<div id="schoolRows" class="school-list mt">' + (rows.length ? rows.map(item).join('') : '<p class="muted">아직 목록에 있는 학교가 없어요.</p>') + '</div>' +
    '<details class="mt"><summary class="muted small">목록에 우리 학교가 없어요</summary>' +
    '<p class="muted small">목록에서 숨긴 학교이거나 예전에 만든 학교예요. 담당자 화면 링크(또는 학교 ID)를 넣어 주세요. 한 번 들어오면 목록에 나와요.</p>' +
    '<div class="row"><input id="findS" class="input grow" autocomplete="off" placeholder="admin.html?s=… 링크 붙여 넣기"><button id="findGo" class="btn">들어가기</button></div></details>' +
    '<p class="muted small mt">처음 쓰는 학교라면 <a href="setup.html">학교 만들기</a></p></div>';
  app.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { location.href = 'admin.html?s=' + encodeURIComponent(b.dataset.pick); }; });
  const f = $('#schoolFind');
  if (f) f.addEventListener('input', function () {
    const q = f.value.trim();
    $('#schoolRows').innerHTML = rows.filter(function (r) { return !q || r.name.indexOf(q) >= 0; }).map(item).join('') || '<p class="muted">찾는 학교가 없어요.</p>';
    app.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { location.href = 'admin.html?s=' + encodeURIComponent(b.dataset.pick); }; });
  });
  bindFindSchool('admin.html');
}
/** 이 학교를 목록에 올려 두기 (관리자로 들어올 때마다 이름이 맞는지 확인, '목록에서 숨기기'면 지움) */
function syncSchoolList() {
  const want = S.settings.hideFromList ? null : { name: S.info.name, at: Date.now() };
  get(ref(db, 'schoolList/' + S.sid)).then(function (snap) {
    const cur = snap.val();
    if (!want && cur) return set(ref(db, 'schoolList/' + S.sid), null);
    if (want && (!cur || cur.name !== want.name)) return set(ref(db, 'schoolList/' + S.sid), want);
  }).catch(function (e) { console.warn('학교 목록 맞추기(규칙을 새로 게시했는지 확인)', e); });
}
function findSchool(title, lead) {
  $('#topRight').innerHTML = '';
  app.innerHTML = findSchoolBox(title, lead, 'admin.html', true);
  bindFindSchool('admin.html');
}
function link(page) { return new URL(page + '?s=' + encodeURIComponent(S.sid), location.href).href; }

// ── 시작 & 관리자 확인 ──
async function init() {
  if (!configReady) return fail('설정이 아직 안 됐어요', '<code>js/config.js</code>에 Firebase 설정값을 넣어 주세요.');
  if (!S.sid || getParam('list') != null) return pickSchool();
  try { S.user = await ensureAuth(); } catch (e) { console.error(e); return fail('접속할 수 없어요', 'Firebase 익명 로그인이 켜져 있는지 확인해 주세요.'); }
  let info = null;
  try { info = (await get(ref(db, 'schools/' + S.sid + '/info'))).val(); } catch (e) { console.error(e); }
  if (!info) { store.del('lastAdminSid'); return findSchool('학교를 찾을 수 없어요', '링크가 잘렸거나 다른 학교 링크일 수 있어요. 담당자 화면 링크를 다시 넣어 주세요.'); }
  S.info = info;
  store.set('lastAdminSid', S.sid);   // 다음에 이 기기에서 그냥 admin.html 로 들어와도 이 학교로
  $('#schoolName').textContent = info.name + ' · 이수증 모음함';
  checkAdmin();
}

async function checkAdmin() {
  try {
    await get(ref(db, 'status/' + S.sid));
    start();
  } catch (e) {
    if (!isDenied(e)) { console.error(e); return fail('불러오기 실패', '네트워크를 확인하고 새로고침해 주세요.'); }
    renderLogin();
  }
}

function renderLogin() {
  offs.splice(0).forEach(function (f) { f(); }); S.started = false;
  $('#topRight').innerHTML = '';
  app.className = 'wrap';
  app.innerHTML = '<div class="card center-box"><h2>담당자 확인</h2><p class="muted small">' + esc(S.info.name) +
    '의 관리자 코드를 입력해 주세요. 이 컴퓨터에서는 한 번만 입력하면 돼요.</p>' +
    '<input id="code" class="input mt" type="password" placeholder="관리자 코드" autocomplete="off">' +
    '<button id="go" class="btn primary mt" style="width:100%">들어가기</button>' +
    '<p class="muted small mt"><a href="admin.html?list">← 다른 학교 고르기</a></p></div>';
  const go = async function () {
    const code = $('#code').value.trim();
    if (code.length < 4) return toast('코드를 확인해 주세요.', 'err');
    try { await set(ref(db, 'schools/' + S.sid + '/admins/' + S.user.uid), code); checkAdmin(); }
    catch (e) { toast(isDenied(e) ? '관리자 코드가 맞지 않아요.' : '오류: 네트워크를 확인해 주세요.', 'err'); }
  };
  $('#go').onclick = go;
  $('#code').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) go(); });
  $('#code').focus();
}

function start() {
  if (S.started) return; S.started = true;
  store.set('lastAdminSid', S.sid);
  if (getParam('s') !== S.sid) history.replaceState(null, '', '?s=' + encodeURIComponent(S.sid));
  const lost = function (e) { console.warn(e); if (isDenied(e)) renderLogin(); };
  const sub = function (path, key, fallback) {
    offs.push(onValue(ref(db, path), function (snap) { S[key] = snap.val() || fallback; schedule(); }, lost));
  };
  sub('schools/' + S.sid + '/info', 'info', {});
  sub('schools/' + S.sid + '/settings', 'settings', {});
  sub('schools/' + S.sid + '/staff', 'staff', {});
  sub('schools/' + S.sid + '/courses', 'courses', {});
  sub('submissions/' + S.sid, 'subs', {});
  sub('status/' + S.sid, 'status', {});
  MA.subscribe(offs, lost);
  setTimeout(syncSchoolList, 1500);   // 정보·설정이 들어온 뒤 학교 목록에 올리기
  rulesCard(null);   // 규칙이 옛것이면 화면 위에 띠
  app.addEventListener('click', onClick);
  app.addEventListener('change', onChange);
  app.addEventListener('focusout', function () { if (pending) setTimeout(schedule, 300); });
}

// 입력 중엔 다시 그리지 않음
let raf = 0, pending = false;
function schedule() {
  const a = document.activeElement;
  if (a && app.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'checkbox') { pending = true; return; }
  pending = false;
  cancelAnimationFrame(raf); raf = requestAnimationFrame(render);
}

// ── 데이터 도우미 ──
// year를 주면 그 학년도 명단만
function staffList(year) {
  return sortStaff(Object.keys(S.staff).map(function (id) { return Object.assign({ id: id }, S.staff[id]); })
    .filter(function (s) { return !year || inYear(s, year); }), categories());
}
function activeYear() { return Number(S.settings.activeYear) || schoolYear(); }
function staffYear() { return S.staffYear || activeYear(); }
// 예전 데이터(years 없음)를 지금 학년도 명단으로 한 번 옮김
function migrateYears() {
  if (S.migrated || !S.started) return;
  const u = {}; let n = 0;
  Object.keys(S.staff).forEach(function (id) { if (!S.staff[id].years) { u['schools/' + S.sid + '/staff/' + id + '/years/' + activeYear()] = true; n++; } });
  S.migrated = true;
  if (n) update(ref(db), u).catch(function (e) { console.warn(e); S.migrated = false; });
}
function categories() {
  const set = STAFF_CATEGORIES.slice();
  Object.keys(S.staff).forEach(function (id) { const c = S.staff[id].category; if (c && set.indexOf(c) < 0) set.splice(set.length - 1, 0, c); });
  return set;
}
function allCourses() { return Object.keys(S.courses).map(function (id) { return Object.assign({ id: id }, S.courses[id]); }); }
function coursesOf(year, withArchived) {
  return allCourses().filter(function (c) { return Number(c.year || 0) === Number(year) && (withArchived || !c.archived); })
    .sort(function (a, b) {
      if (!!b.required !== !!a.required) return b.required ? 1 : -1;
      return String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'));
    });
}
function years() {
  const ys = {}; ys[schoolYear()] = true; ys[S.year] = true; ys[activeYear()] = true;
  allCourses().forEach(function (c) { if (c.year) ys[c.year] = true; });
  Object.keys(S.staff).forEach(function (id) { Object.keys(S.staff[id].years || {}).forEach(function (y) { ys[y] = true; }); });
  return Object.keys(ys).map(Number).sort(function (a, b) { return b - a; });
}
function targets(c) { return staffList(c.year || S.year).filter(function (s) { return isTarget(c, s); }); }
function st(cid, sid) { return (S.status[cid] && S.status[cid][sid]) || null; }
function sb(cid, sid) { return (S.subs[cid] && S.subs[cid][sid]) || null; }
function stateOf(cid, sid) { const x = st(cid, sid); return x ? x.state : 'none'; }
function isDone(state) { return state === 'auto' || state === 'approved'; }
function counts(c) {
  const t = targets(c); const r = { target: t.length, done: 0, check: 0, none: 0, returned: 0 };
  t.forEach(function (s) {
    const x = stateOf(c.id, s.id);
    if (isDone(x)) r.done++; else if (x === 'check') r.check++; else if (x === 'returned') r.returned++; else r.none++;
  });
  return r;
}

// ── 그리기 ──
function render() {
  if (!S.started) return;
  if (Object.keys(S.staff).length && S.settings) migrateYears();
  $('#schoolName').textContent = (S.info.name || '') + ' · 이수증 모음함';
  const tabs = [['board', '이수 현황판'], ['courses', '연수 관리'], ['meetings', '교내연수 서명'], ['staff', '교직원 명단'], ['settings', '설정']];
  $('#topRight').innerHTML = '<div class="tabs">' + tabs.map(function (t) {
    return '<button class="tab' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
  }).join('') + '</div><button class="btn sm" id="copyLink">교직원 제출 링크 복사</button>';
  $('#topRight').onclick = function (e) {
    const t = e.target.closest('[data-tab]'); if (t) { S.tab = t.dataset.tab; render(); return; }
    if (e.target.closest('#copyLink')) copyText(link('index.html')).then(function () { toast('제출 링크를 복사했어요. 메신저로 보내 주세요.', 'ok'); });
  };
  app.className = 'wrap';
  if (S.tab === 'board') app.innerHTML = renderBoard();
  else if (S.tab === 'courses') app.innerHTML = renderCourses();
  else if (S.tab === 'meetings') app.innerHTML = MA.render();
  else if (S.tab === 'staff') app.innerHTML = renderStaff();
  else { app.innerHTML = renderSettings(); rulesCard($('#rulesCard')); }
}
/* 🛡️ 보안 규칙: 최신인지 확인 + 복사 + Firebase 콘솔 바로가기 (js/rules-card.js). 규칙을 바꾸면 RULES_VER 와 database.rules.json 의 _rv 를 함께 올린다 */
const RULES_VER = 'r20261213a';
function rulesCard(el) {
  if (!window.RulesCard) return;
  RulesCard.mount({ ver: RULES_VER, projectId: FIREBASE_CONFIG.projectId, dbURL: FIREBASE_CONFIG.databaseURL, card: el || null,
    get: function (p) { return get(ref(db, p)); } });
}

function yearSelect() {
  return '<select class="input" data-act="year" style="width:130px">' + years().map(function (y) {
    return '<option value="' + y + '"' + (y === Number(S.year) ? ' selected' : '') + '>' + y + '학년도</option>';
  }).join('') + '</select>';
}

// ─ 현황판
function renderBoard() {
  if (!Object.keys(S.staff).length) return '<div class="card empty"><b>먼저 교직원 명단을 등록해 주세요</b><button class="btn primary mt" data-tab-go="staff">교직원 명단으로</button></div>';
  const list = coursesOf(S.year);
  let head = '<div class="row between mb"><div class="row">' + yearSelect() +
    '<div class="chips"><button class="chip' + (S.boardView === 'course' ? ' on' : '') + '" data-act="view" data-v="course">연수별</button>' +
    '<button class="chip' + (S.boardView === 'matrix' ? ' on' : '') + '" data-act="view" data-v="matrix">필수연수 한눈에</button></div></div>' +
    '<div class="row"><button class="btn" data-act="exportMatrix">이수 현황 엑셀(학교 양식)</button><button class="btn primary" data-act="newCourse">+ 새 연수</button></div></div>';
  if (!list.length) return head + '<div class="card empty"><b>' + S.year + '학년도 연수가 없어요</b>「+ 새 연수」로 취합할 연수를 만들어 주세요.</div>';
  if (S.boardView === 'matrix') return head + renderMatrix(list);

  if (!S.courseId || !S.courses[S.courseId] || list.every(function (c) { return c.id !== S.courseId; })) S.courseId = list[0].id;
  head += '<div class="chips mb">' + list.map(function (c) {
    const n = counts(c);
    return '<button class="chip' + (c.id === S.courseId ? ' on' : '') + '" data-act="pick" data-id="' + esc(c.id) + '">' +
      (c.required ? '★ ' : '') + esc(c.title.length > 22 ? c.title.slice(0, 22) + '…' : c.title) + ' <span class="cnt">' + n.done + '/' + n.target + '</span></button>';
  }).join('') + '</div>';
  return head + renderCourseBoard(Object.assign({ id: S.courseId }, S.courses[S.courseId]));
}

function dupNos(c) {
  const seen = {}, dup = {};
  Object.keys(S.subs[c.id] || {}).forEach(function (sid) {
    const no = String((S.subs[c.id][sid] || {}).courseNo || '').trim();
    if (!no) return;
    if (seen[no]) dup[no] = true; else seen[no] = true;
  });
  return dup;
}

function renderCourseBoard(c) {
  const n = counts(c), d = dday(c.deadline);
  const pct = n.target ? Math.round(n.done / n.target * 100) : 0;
  const dup = dupNos(c);
  const t = targets(c);
  const autoCount = t.filter(function (s) { return stateOf(c.id, s.id) === 'auto'; }).length;
  const rows = t.filter(function (s) {
    const x = stateOf(c.id, s.id);
    if (S.filter === 'none') return x === 'none' || x === 'returned';
    if (S.filter === 'check') return x === 'check';
    if (S.filter === 'done') return isDone(x);
    return true;
  });
  let html = '<div class="card"><div class="row between"><div>' +
    '<div class="row">' + (c.required ? '<span class="badge req">필수</span>' : '<span class="badge opt">선택</span>') +
    (c.open === false ? '<span class="badge closed">제출 닫힘</span>' : '') +
    '<span class="dday ' + ddayClass(d) + '">' + ddayLabel(d) + '</span></div>' +
    '<h2 class="mt-s">' + esc(c.title) + '</h2>' +
    '<div class="muted small">담당 ' + esc(c.manager || '-') + ' · 마감 ' + esc(c.deadline || '없음') +
    (c.minHours ? ' · ' + esc(c.minHours) + '시간 이상' : '') + ' · 대상 ' + esc(targetLabel(c)) + '</div></div>' +
    '<div class="row"><button class="btn" data-act="copyMissing">미제출 명단 복사</button>' +
    '<button class="btn" data-act="export">엑셀로 내보내기</button>' +
    '<button class="btn ghost" data-act="editCourse" data-id="' + esc(c.id) + '">연수 설정</button></div></div>' +
    '<div class="progress mt"><i style="width:' + pct + '%"></i></div></div>';
  html += '<div class="stats mt">' +
    '<div class="stat"><b>' + n.target + '</b><span>대상</span></div>' +
    '<div class="stat green"><b>' + n.done + '</b><span>완료 (' + pct + '%)</span></div>' +
    '<div class="stat amber"><b>' + n.check + '</b><span>확인 필요</span></div>' +
    '<div class="stat red"><b>' + (n.none + n.returned) + '</b><span>미제출·반려</span></div>' +
    '<div class="stat"><b class="dday ' + ddayClass(d) + '" style="font-size:22px">' + ddayLabel(d) + '</b><span>마감 ' + esc(fmtDate(c.deadline) || '-') + '</span></div></div>';
  const f = [['all', '전체', n.target], ['none', '미제출·반려', n.none + n.returned], ['check', '확인 필요', n.check], ['done', '완료', n.done]];
  html += '<div class="row between mt mb"><div class="chips">' + f.map(function (x) {
    return '<button class="chip' + (S.filter === x[0] ? ' on' : '') + '" data-act="filter" data-v="' + x[0] + '">' + x[1] + ' <span class="cnt">' + x[2] + '</span></button>';
  }).join('') + '</div>' + (autoCount ? '<button class="btn sm" data-act="approveAuto">자동 확인 ' + autoCount + '건 모두 승인</button>' : '') + '</div>';

  html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>이름</th><th>상태</th><th>연수번호</th><th>이수증 연수명</th><th>시간</th><th>연수기관</th><th>이수자</th><th>이수일</th><th>제출</th><th></th></tr></thead><tbody>';
  if (!rows.length) html += '<tr><td colspan="10" class="muted" style="text-align:center;padding:30px">해당하는 교직원이 없어요.</td></tr>';
  rows.forEach(function (s) {
    const x = st(c.id, s.id), state = x ? x.state : 'none', b = sb(c.id, s.id) || {};
    const ck = b.checks || {};
    const nameBad = b.traineeName && normName(b.traineeName) !== normName(s.name);
    const score = b.courseName ? courseScore(b.courseName, c) : 1;
    const hoursBad = c.minHours && b.hours !== undefined && Number(b.hours) < Number(c.minHours);
    let act = '';
    if (state === 'none' || state === 'returned') act = '<button class="btn sm" data-act="direct" data-s="' + esc(s.id) + '">직접 입력</button>';
    if (state === 'auto' || state === 'check') act = '<button class="btn sm primary" data-act="approve" data-s="' + esc(s.id) + '">승인</button> <button class="btn sm" data-act="return" data-s="' + esc(s.id) + '">반려</button>';
    if (state === 'approved') act = '<button class="btn sm ghost" data-act="unapprove" data-s="' + esc(s.id) + '">승인 취소</button>';
    if (state !== 'none') act += ' <button class="btn sm ghost" data-act="edit" data-s="' + esc(s.id) + '">수정</button> <button class="btn sm ghost text-red" data-act="del" data-s="' + esc(s.id) + '">삭제</button>';
    html += '<tr><td class="nowrap"><b>' + esc(s.name) + '</b> <span class="muted small">' + esc(s.position || s.category || '') + '</span></td>' +
      '<td class="nowrap">' + stateBadge(state) + (state === 'returned' && x.memo ? '<div class="muted small ellip" title="' + esc(x.memo) + '">' + esc(x.memo) + '</div>' : '') + '</td>' +
      '<td class="nowrap">' + esc(b.courseNo || '') + (b.courseNo && dup[String(b.courseNo).trim()] ? '<span class="flag">번호 중복</span>' : '') + '</td>' +
      '<td><div class="ellip' + (b.courseName && score < TITLE_OK ? ' mismatch' : '') + '" title="' + esc(b.courseName || '') + '">' + esc(b.courseName || '') + '</div></td>' +
      '<td class="num' + (hoursBad ? ' mismatch' : '') + '">' + esc(b.hours !== undefined ? b.hours : (b.credits ? b.credits + '학점' : '')) + '</td>' +
      '<td><div class="ellip" style="max-width:160px" title="' + esc(b.org || '') + '">' + esc(b.org || '') + '</div></td>' +
      '<td class="nowrap' + (nameBad ? ' mismatch' : '') + '">' + esc(b.traineeName || '') + '</td>' +
      '<td class="nowrap">' + esc(b.completedDate || '') + '</td>' +
      '<td class="nowrap small">' + (b.submittedAt ? fmtTime(b.submittedAt) : '') + (ck.late ? '<span class="flag">지각</span>' : '') + '</td>' +
      '<td class="actions">' + act + '</td></tr>';
  });
  html += '</tbody></table></div>';
  return html;
}

function targetLabel(c) {
  if (c.targetType === 'category') return Object.keys(c.targetCategories || {}).join('·') || '없음';
  if (c.targetType === 'custom') return '직접 선택 ' + Object.keys(c.targetStaff || {}).length + '명';
  return '전체';
}

function renderMatrix(list) {
  const req = list.filter(function (c) { return c.required; });
  if (!req.length) return '<div class="card empty"><b>필수연수가 없어요</b>연수 설정에서 「필수연수」를 켜면 여기에 모여요.</div>';
  const staff = staffList(S.year);
  let html = '<div class="row between mb"><span class="muted small">✓ 완료 · ! 확인 필요 · ↺ 반려 · ○ 미제출 · – 대상 아님 &nbsp; 칸을 누르면 해당 연수로 가요.</span>' +
    '<button class="btn" data-act="exportMatrix">이수 현황 엑셀(학교 양식)</button></div>';
  html += '<div class="table-wrap"><table class="tbl matrix"><thead><tr><th>이름</th><th>직책</th>' + req.map(function (c) {
    const d = dday(c.deadline);
    return '<th class="ctitle" data-act="goCourse" data-id="' + esc(c.id) + '" title="' + esc(c.title) + '">' + esc(c.title) +
      '<div class="dday ' + ddayClass(d) + '">' + ddayLabel(d) + '</div></th>';
  }).join('') + '<th>미완료</th></tr></thead><tbody>';
  staff.forEach(function (s) {
    let left = 0;
    html += '<tr><td class="nowrap"><b>' + esc(s.name) + '</b></td><td class="small muted">' + esc(s.position || s.category || '') + '</td>' + req.map(function (c) {
      if (!isTarget(c, s)) return '<td class="cell c-na">–</td>';
      const x = stateOf(c.id, s.id);
      if (!isDone(x)) left++;
      const sym = isDone(x) ? ['✓', 'c-ok'] : x === 'check' ? ['!', 'c-check'] : x === 'returned' ? ['↺', 'c-ret'] : ['○', 'c-none'];
      return '<td class="cell ' + sym[1] + '" data-act="goCourse" data-id="' + esc(c.id) + '" title="' + esc(STATE_LABEL[x]) + '">' + sym[0] + '</td>';
    }).join('') + '<td class="num">' + (left ? '<b style="color:var(--red)">' + left + '</b>' : '<span class="c-ok">0</span>') + '</td></tr>';
  });
  html += '<tr><td colspan="2"><b>완료율</b></td>' + req.map(function (c) {
    const n = counts(c); return '<td class="cell small">' + (n.target ? Math.round(n.done / n.target * 100) : 0) + '%</td>';
  }).join('') + '<td></td></tr></tbody></table></div>';
  return html;
}

// ─ 연수 관리
function renderCourses() {
  const list = coursesOf(S.year, true);
  let html = '<div class="row between mb"><div class="row">' + yearSelect() + '<span class="muted small">보관한 연수는 현황판과 교직원 화면에서 숨겨져요.</span></div>' +
    '<button class="btn primary" data-act="newCourse">+ 새 연수</button></div>';
  if (!list.length) return html + '<div class="card empty"><b>연수가 없어요</b>「+ 새 연수」를 눌러 시작해 주세요.</div>';
  html += '<div class="table-wrap"><table class="tbl"><thead><tr><th>연수명</th><th>구분</th><th>연수취합담당자</th><th>마감</th><th>대상</th><th>완료</th><th>상태</th><th></th></tr></thead><tbody>';
  list.forEach(function (c) {
    const n = counts(c), d = dday(c.deadline);
    html += '<tr><td><b>' + esc(c.title) + '</b>' + (c.keywords ? '<div class="muted small">키워드: ' + esc(c.keywords) + '</div>' : '') + '</td>' +
      '<td>' + (c.required ? '<span class="badge req">필수</span>' : '<span class="badge opt">선택</span>') + '</td>' +
      '<td>' + esc(c.manager || '-') + '</td>' +
      '<td class="nowrap">' + esc(c.deadline || '-') + ' <span class="dday ' + ddayClass(d) + '">' + (c.deadline ? ddayLabel(d) : '') + '</span></td>' +
      '<td class="small">' + esc(targetLabel(c)) + ' (' + n.target + ')</td>' +
      '<td class="num">' + n.done + '/' + n.target + '</td>' +
      '<td>' + (c.archived ? '<span class="badge closed">보관</span>' : c.open === false ? '<span class="badge closed">제출 닫힘</span>' : '<span class="badge st-auto">받는 중</span>') + '</td>' +
      '<td class="actions"><button class="btn sm" data-act="editCourse" data-id="' + esc(c.id) + '">수정</button> ' +
      '<button class="btn sm ghost" data-act="archive" data-id="' + esc(c.id) + '">' + (c.archived ? '복원' : '보관') + '</button> ' +
      '<button class="btn sm ghost text-red" data-act="delCourse" data-id="' + esc(c.id) + '">삭제</button></td></tr>';
  });
  return html + '</tbody></table></div>';
}

// ─ 교직원 명단
function renderStaff() {
  const y = staffYear(), cats = categories();
  const list = staffList(y);
  const prev = staffList(y - 1).filter(function (s) { return s.years && s.years[y - 1]; });
  const others = staffList().filter(function (s) { return !inYear(s, y); });
  const pending = list.filter(function (s) { return s.selfAdded; });
  const ys = years();
  let html = '<div class="row between mb"><div class="row"><select class="input" data-act="staffYear" style="width:150px">' + ys.map(function (v) {
    return '<option value="' + v + '"' + (v === y ? ' selected' : '') + '>' + v + '학년도 명단</option>';
  }).join('') + (ys.indexOf(y + 1) < 0 ? '<option value="' + (y + 1) + '">' + (y + 1) + '학년도 명단 만들기…</option>' : '') + '</select>' +
    (y === activeYear() ? '<span class="badge st-auto">교직원 화면에 쓰는 학년도</span>' : '<button class="btn sm" data-act="setActive" data-v="' + y + '">이 학년도를 교직원 화면에 쓰기</button>') +
    '</div><span class="muted small">학년도마다 명단이 따로예요. 연수·교내연수는 그 학년도 명단에서 대상을 골라요.</span></div>';
  if (!list.length && prev.length) {
    html += '<div class="card"><h3>' + y + '학년도 명단이 비어 있어요</h3><p class="muted small">' + (y - 1) + '학년도 명단(' + prev.length + '명)을 그대로 가져온 뒤, 떠난 사람은 「빼기」, 새로 온 사람은 아래에서 추가하면 돼요. 직책은 표에서 바로 고칠 수 있어요.</p>' +
      '<button class="btn primary mt-s" data-act="copyPrev">' + (y - 1) + '학년도 명단 가져오기</button></div>';
  }
  html += '<div class="card mt"><h3>' + y + '학년도 명단에 추가</h3><p class="muted small">한 줄에 한 명씩 「직책 이름」(예: 교감 김철수, 51 박광호). ' +
    '학교 이수 현황 엑셀에서 「연번 · 직위 · 성명 …」 줄을 통째로 복사해 붙여넣어도 돼요(연번 순서와 교원·직원·계약제교직원·교육활동참여자 구분을 알아서 읽어요). 이미 있는 사람은 이 학년도 명단에 다시 넣고 직책을 고쳐요.</p>' +
    '<div class="row mt-s" style="align-items:flex-start"><textarea id="bulk" class="input grow" placeholder="1&#9;교장&#9;김명희&#10;2&#9;교감&#9;천민정&#10;또는&#10;교무부장 전담 김정수&#10;행정실장 손지흔"></textarea>' +
    '<div style="width:200px"><label class="field"><span>구분을 모르면</span><select id="bulkCat" class="input">' +
    cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
    '<button class="btn primary mt" style="width:100%" data-act="bulkAdd">명단에 추가</button></div></div></div>';
  if (pending.length) html += '<div class="notice warn mt">교직원이 직접 추가한 사람이 ' + pending.length + '명 있어요: ' + pending.map(function (s) { return esc(staffLabel(s)); }).join(', ') +
    '. 맞으면 「확인」, 잘못 들어왔으면 「삭제」를 눌러 주세요.</div>';
  const cnt = {}; list.forEach(function (s) { cnt[s.category || '기타'] = (cnt[s.category || '기타'] || 0) + 1; });
  html += '<div class="section-title"><h2>' + y + '학년도 ' + list.length + '명</h2><span class="muted small">' +
    Object.keys(cnt).map(function (k) { return esc(k) + ' ' + cnt[k]; }).join(' · ') + ' &nbsp;|&nbsp; 고치면 바로 저장돼요. 연번 순서대로 등록부에 들어가요.</span></div>';
  if (!list.length) return html + '<div class="card empty"><b>아직 명단이 없어요</b></div>';
  html += '<div class="table-wrap"><table class="tbl"><thead><tr><th style="width:80px">연번</th><th>직위·직책</th><th>성명</th><th>구분</th><th>이수 제출</th><th></th></tr></thead><tbody>';
  list.forEach(function (s, i) {
    let n = 0; Object.keys(S.status).forEach(function (cid) { if (S.status[cid][s.id]) n++; });
    const ord = typeof s.order === 'number' && s.order < 100000 ? s.order : '';
    html += '<tr><td><input class="input" type="number" min="1" max="999" style="width:64px" data-staff-ord="' + esc(s.id) + '" value="' + esc(ord) + '" placeholder="' + (i + 1) + '"></td>' +
      '<td><input class="input" style="max-width:180px" data-staff-pos="' + esc(s.id) + '" value="' + esc(s.position || '') + '" maxlength="30" placeholder="직책"></td>' +
      '<td class="nowrap"><input class="input" style="max-width:130px" data-staff-name="' + esc(s.id) + '" value="' + esc(s.name) + '" maxlength="30">' +
      (s.selfAdded ? ' <span class="badge st-check">직접 추가</span>' : '') + '</td>' +
      '<td><select class="input" style="max-width:160px" data-staff-cat="' + esc(s.id) + '">' + cats.map(function (c) {
        return '<option' + (c === (s.category || '') ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + (cats.indexOf(s.category) < 0 ? '<option selected>' + esc(s.category || '') + '</option>' : '') + '</select></td><td class="num">' + n + '</td>' +
      '<td class="actions">' + (s.selfAdded ? '<button class="btn sm" data-act="okStaff" data-id="' + esc(s.id) + '">확인</button> ' : '') +
      '<button class="btn sm ghost" data-act="outYear" data-id="' + esc(s.id) + '">이 학년도에서 빼기</button> ' +
      '<button class="btn sm ghost text-red" data-act="delStaff" data-id="' + esc(s.id) + '">완전 삭제</button></td></tr>';
  });
  html += '</tbody></table></div>';
  if (others.length) html += '<p class="muted small mt">이 학년도 명단에 없는 예전 교직원 ' + others.length + '명: ' + others.slice(0, 30).map(function (s) {
    return '<button class="btn link" data-act="inYear" data-id="' + esc(s.id) + '">+ ' + esc(staffLabel(s)) + '</button>';
  }).join(' ') + '</p>';
  return html;
}

// ─ 설정
function renderSettings() {
  return '<div id="rulesCard"></div>' +
    '<div class="card"><h3>학교 이름</h3><div class="row"><input id="schoolNameInput" class="input" style="max-width:320px" maxlength="60" value="' + esc(S.info.name || '') + '">' +
    '<button class="btn" data-act="saveName">저장</button></div>' +
    '<label class="switch mt"><input type="checkbox" data-act="listShow"' + (S.settings.hideFromList ? '' : ' checked') + '><i></i><span>담당자 화면 첫 학교 목록에 보이기</span></label>' +
    '<p class="muted small mt-s">켜 두면 어느 기기에서든 담당자 화면에서 학교를 골라 관리자 코드로 들어와요. 끄면 이 학교는 목록에 안 보이고 링크로만 들어와요(다른 학교에 우리 학교 이름이 보이는 게 싫을 때).</p></div>' +
    '<div class="card"><h3>교직원 화면에 쓰는 학년도</h3><div class="row"><select class="input" style="width:160px" data-act="activeYearSel">' + years().map(function (v) {
      return '<option value="' + v + '"' + (v === activeYear() ? ' selected' : '') + '>' + v + '학년도</option>';
    }).join('') + '</select><span class="muted small">교직원이 이름을 고를 때 이 학년도 명단이 보여요. 3월에 새 학년도 명단을 만든 뒤 바꿔 주세요.</span></div></div>' +
    '<div class="card"><h3>링크</h3><dl class="kv">' +
    '<dt>교직원 제출</dt><dd><div class="row"><div class="code grow">' + esc(link('index.html')) + '</div><button class="btn sm" data-act="copy" data-v="' + esc(link('index.html')) + '">복사</button></div></dd>' +
    '<dt>담당자 화면</dt><dd><div class="row mt-s"><div class="code grow">' + esc(link('admin.html')) + '</div><button class="btn sm" data-act="copy" data-v="' + esc(link('admin.html')) + '">복사</button></div>' +
    '<p class="muted small">다른 담당자에게는 이 링크와 관리자 코드를 함께 알려 주세요.</p></dd></dl></div>' +
    '<div class="card"><h3>AI 인식 (Google Gemini)</h3><label class="switch"><input type="checkbox" data-act="ai"' + (S.settings.aiEnabled !== false ? ' checked' : '') + '><i></i><span>사진·스캔 PDF를 AI로 읽기</span></label>' +
    '<p class="muted small mt-s">끄면 글자가 들어 있는 PDF만 자동으로 읽고, 나머지는 교직원이 직접 입력해요. 켜면 이수증 이미지(성명 포함)가 Google로 전송돼요. ' +
    '무료 Gemini API는 입력 내용이 Google의 서비스 개선에 쓰일 수 있으니 학교 개인정보 처리 기준에 맞춰 결정해 주세요. 원본 파일은 어떤 경우에도 저장하지 않아요.</p></div>' +
    '<div class="card"><h3>관리자 코드 바꾸기</h3><p class="muted small">바꾸면 다른 담당자 컴퓨터는 새 코드를 다시 입력해야 해요.</p>' +
    '<div class="row mt-s"><input id="code1" class="input" type="password" style="max-width:200px" placeholder="새 코드 (4자 이상)">' +
    '<input id="code2" class="input" type="password" style="max-width:200px" placeholder="한 번 더"><button class="btn" data-act="changeCode">바꾸기</button></div></div>';
}

// ── 이벤트 ──
function onChange(e) {
  const t = e.target;
  if (t.dataset.act === 'year') { S.year = Number(t.value); S.courseId = null; render(); return; }
  if (t.dataset.act === 'listShow') { S.settings.hideFromList = !t.checked; set(ref(db, 'schools/' + S.sid + '/settings/hideFromList'), !t.checked).then(function () { syncSchoolList(); toast(t.checked ? '학교 목록에 보여요.' : '학교 목록에서 숨겼어요. 링크로만 들어와요.', 'ok'); }, errToast); return; }
  if (t.dataset.act === 'ai') { set(ref(db, 'schools/' + S.sid + '/settings/aiEnabled'), t.checked).then(function () { toast(t.checked ? 'AI 인식을 켰어요.' : 'AI 인식을 껐어요.', 'ok'); }, errToast); return; }
  if (t.dataset.staffName) {
    const name = t.value.trim(), id = t.dataset.staffName;
    if (!name) { t.value = S.staff[id].name; return toast('이름을 비울 수 없어요.', 'err'); }
    if (name === S.staff[id].name) return;
    update(ref(db, 'schools/' + S.sid + '/staff/' + id), { name: name }).then(function () { toast('저장했어요.', 'ok'); }, errToast);
    return;
  }
  if (t.dataset.act === 'activeYearSel') { set(ref(db, 'schools/' + S.sid + '/settings/activeYear'), Number(t.value)).then(function () { toast(t.value + '학년도를 교직원 화면에 써요.', 'ok'); }, errToast); return; }
  if (t.dataset.act === 'staffYear') { S.staffYear = Number(t.value); render(); return; }
  if (t.dataset.staffOrd !== undefined) {
    const oid = t.dataset.staffOrd, ov = t.value === '' ? null : Math.max(1, Math.min(999, Math.round(Number(t.value))));
    update(ref(db, 'schools/' + S.sid + '/staff/' + oid), { order: ov }).then(function () { toast('순서를 바꿨어요.', 'ok'); }, errToast);
    return;
  }
  if (t.dataset.staffPos !== undefined) {
    const pid = t.dataset.staffPos, pv = t.value.trim().slice(0, 30);
    if (pv === (S.staff[pid].position || '')) return;
    update(ref(db, 'schools/' + S.sid + '/staff/' + pid), { position: pv || null }).then(function () { toast('저장했어요.', 'ok'); }, errToast);
    return;
  }
  if (t.dataset.staffCat) update(ref(db, 'schools/' + S.sid + '/staff/' + t.dataset.staffCat), { category: t.value }).then(function () { toast('저장했어요.', 'ok'); }, errToast);
}

function errToast(e) { console.error(e); toast(isDenied(e) ? '권한이 없어요. 관리자 코드를 다시 확인해 주세요.' : '저장 실패: 네트워크를 확인해 주세요.', 'err'); }

function onClick(e) {
  const go = e.target.closest('[data-tab-go]'); if (go) { S.tab = go.dataset.tabGo; render(); return; }
  if (MA.onClick(e)) return;
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT' || b.type === 'checkbox') return;
  const act = b.dataset.act, cid = S.courseId, staffId = b.dataset.s;
  const map = {
    view: function () { S.boardView = b.dataset.v; render(); },
    pick: function () { S.courseId = b.dataset.id; S.filter = 'all'; render(); },
    goCourse: function () { S.courseId = b.dataset.id; S.boardView = 'course'; S.filter = 'all'; render(); },
    filter: function () { S.filter = b.dataset.v; render(); },
    newCourse: function () { courseDialog(null); },
    editCourse: function () { courseDialog(b.dataset.id); },
    archive: function () { const c = S.courses[b.dataset.id]; update(ref(db, 'schools/' + S.sid + '/courses/' + b.dataset.id), { archived: !c.archived }).catch(errToast); },
    delCourse: function () { deleteCourse(b.dataset.id); },
    copyMissing: copyMissing,
    export: function () { exportCourse(Object.assign({ id: cid }, S.courses[cid])); },
    exportMatrix: exportMatrix,
    approve: function () { setState(cid, staffId, 'approved'); },
    unapprove: function () { setState(cid, staffId, 'check'); },
    approveAuto: approveAuto,
    return: function () { returnSub(cid, staffId); },
    del: function () { deleteSub(cid, staffId); },
    edit: function () { subDialog(cid, staffId, false); },
    direct: function () { subDialog(cid, staffId, true); },
    bulkAdd: bulkAdd,
    delStaff: function () { deleteStaff(b.dataset.id); },
    setActive: function () { set(ref(db, 'schools/' + S.sid + '/settings/activeYear'), Number(b.dataset.v)).then(function () { toast(b.dataset.v + '학년도를 교직원 화면에 써요.', 'ok'); }, errToast); },
    copyPrev: copyPrevYear,
    outYear: function () { outOfYear(b.dataset.id); },
    inYear: function () { const u = {}; u['schools/' + S.sid + '/staff/' + b.dataset.id + '/years/' + staffYear()] = true; update(ref(db), u).then(function () { toast('이 학년도 명단에 넣었어요.', 'ok'); }, errToast); },
    okStaff: function () { update(ref(db, 'schools/' + S.sid + '/staff/' + b.dataset.id), { selfAdded: null, addedBy: null }).then(function () { toast('확인했어요.', 'ok'); }, errToast); },
    saveName: saveSchoolName,
    copy: function () { copyText(b.dataset.v).then(function () { toast('복사했어요.', 'ok'); }); },
    changeCode: changeCode
  };
  if (map[act]) map[act]();
}

// ── 연수 만들기/수정 ──
function courseDialog(id) {
  const c = id ? S.courses[id] : { year: S.year, required: true, open: true, targetType: 'all' };
  const cats = categories(), staff = staffList(c.year || S.year);
  const tc = c.targetCategories || {}, ts = c.targetStaff || {};
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = '<h2>' + (id ? '연수 설정 수정' : '새 연수 만들기') + '</h2><div class="form">' +
    '<label class="field"><span>연수명 *</span><input class="input" name="title" maxlength="200" value="' + esc(c.title || '') + '" placeholder="예: 2026 정보보안 및 개인정보보호 연수"></label>' +
    '<div class="grid3"><label class="field"><span>학년도</span><input class="input" name="year" type="number" value="' + esc(c.year || S.year) + '"></label>' +
    '<label class="field"><span>마감일</span><input class="input" name="deadline" type="date" value="' + esc(c.deadline || '') + '"></label>' +
    '<label class="field"><span>최소 이수시간 (선택)</span><input class="input" name="minHours" type="number" min="0" step="0.5" value="' + esc(c.minHours || '') + '" placeholder="예: 15"></label></div>' +
    '<div class="grid2"><label class="field"><span>연수취합담당자</span><input class="input" name="manager" list="staffNames" maxlength="30" value="' + esc(c.manager || '') + '" placeholder="이름">' +
    '<datalist id="staffNames">' + staff.map(function (s) { return '<option value="' + esc(s.name) + '">'; }).join('') + '</datalist></label>' +
    '<div class="field"><span style="display:block;font-size:13px;font-weight:600;color:var(--ink-2);margin-bottom:5px">구분</span><div class="row" style="height:38px">' +
    '<label class="switch"><input type="checkbox" name="required"' + (c.required ? ' checked' : '') + '><i></i><span>필수연수</span></label>' +
    '<label class="switch"><input type="checkbox" name="open"' + (c.open !== false ? ' checked' : '') + '><i></i><span>제출 받기</span></label></div></div></div>' +
    '<div class="field"><span style="display:block;font-size:13px;font-weight:600;color:var(--ink-2);margin-bottom:5px">대상</span><div class="row">' +
    [['all', '전체 교직원'], ['category', '구분별'], ['custom', '직접 선택']].map(function (o) {
      return '<label class="check"><input type="radio" name="targetType" value="' + o[0] + '"' + ((c.targetType || 'all') === o[0] ? ' checked' : '') + '>' + o[1] + '</label>';
    }).join('') + '</div>' +
    '<div data-tg="category" class="row mt-s">' + cats.map(function (k) {
      return '<label class="check"><input type="checkbox" name="cat" value="' + esc(k) + '"' + (tc[k] ? ' checked' : '') + '>' + esc(k) + '</label>';
    }).join('') + '</div>' +
    '<div data-tg="custom" class="mt-s"><div class="row mb" style="margin-bottom:6px"><button type="button" class="btn sm" data-all="1">모두 선택</button><button type="button" class="btn sm" data-all="0">모두 해제</button></div><div class="staff-picks">' + staff.map(function (s) {
      return '<label class="check"><input type="checkbox" name="stf" value="' + esc(s.id) + '"' + (ts[s.id] ? ' checked' : '') + '>' + esc(staffLabel(s)) + '</label>';
    }).join('') + '</div></div></div>' +
    '<label class="field"><span>인정 키워드 (선택)</span><input class="input" name="keywords" maxlength="200" value="' + esc(c.keywords || '') + '" placeholder="쉼표로 구분 · 예: 개인정보, 정보보안">' +
    '<span class="muted small" style="font-weight:400;margin-top:4px">이수증 연수명에 이 단어가 들어가면 같은 연수로 자동 인정해요. 연수명이 해마다·기관마다 다를 때 써요.</span></label>' +
    '<label class="field"><span>교직원 안내 (선택)</span><textarea class="input" name="note" maxlength="500" placeholder="예: 중앙교육연수원 「개인정보보호」 과정 3시간 이상 이수 후 이수증 PDF 제출">' + esc(c.note || '') + '</textarea></label>' +
    '</div><div class="dlg-actions"><button class="btn ghost" data-x>취소</button><button class="btn primary" data-save>' + (id ? '저장' : '만들기') + '</button></div>';
  document.body.appendChild(d);
  const q = function (n) { return d.querySelector('[name="' + n + '"]'); };
  const syncTg = function () {
    const v = d.querySelector('[name="targetType"]:checked').value;
    d.querySelectorAll('[data-tg]').forEach(function (el) { el.style.display = el.dataset.tg === v ? '' : 'none'; });
  };
  syncTg();
  d.addEventListener('change', function (e) { if (e.target.name === 'targetType') syncTg(); });
  d.addEventListener('cancel', function () { d.remove(); });
  d.addEventListener('click', async function (e) {
    const all = e.target.closest('[data-all]');
    if (all) { d.querySelectorAll('[name="stf"]').forEach(function (x) { x.checked = all.dataset.all === '1'; }); return; }
    if (e.target.closest('[data-x]')) { d.close(); d.remove(); return; }
    if (!e.target.closest('[data-save]')) return;
    const title = q('title').value.trim();
    if (!title) return toast('연수명을 입력해 주세요.', 'err');
    const targetType = d.querySelector('[name="targetType"]:checked').value;
    const catMap = {}; d.querySelectorAll('[name="cat"]:checked').forEach(function (x) { catMap[x.value] = true; });
    const stfMap = {}; d.querySelectorAll('[name="stf"]:checked').forEach(function (x) { stfMap[x.value] = true; });
    if (targetType === 'category' && !Object.keys(catMap).length) return toast('대상 구분을 하나 이상 골라 주세요.', 'err');
    if (targetType === 'custom' && !Object.keys(stfMap).length) return toast('대상 교직원을 한 명 이상 골라 주세요.', 'err');
    const data = {
      title: title, year: Number(q('year').value) || S.year, deadline: q('deadline').value || null,
      minHours: q('minHours').value === '' ? null : Number(q('minHours').value),
      manager: q('manager').value.trim() || null, required: q('required').checked, open: q('open').checked,
      targetType: targetType, targetCategories: targetType === 'category' ? catMap : null,
      targetStaff: targetType === 'custom' ? stfMap : null,
      keywords: q('keywords').value.trim() || null, note: q('note').value.trim() || null
    };
    try {
      if (id) await update(ref(db, 'schools/' + S.sid + '/courses/' + id), data);
      else {
        data.createdAt = serverTimestamp(); data.archived = false;
        const r = push(ref(db, 'schools/' + S.sid + '/courses'));
        await set(r, data); S.courseId = r.key;
      }
      S.year = data.year; d.close(); d.remove(); toast(id ? '저장했어요.' : '연수를 만들었어요. 교직원에게 제출 링크를 보내 주세요.', 'ok');
      if (!id) { S.tab = 'board'; S.boardView = 'course'; }
      render();
    } catch (err) { errToast(err); }
  });
  d.showModal(); q('title').focus();
}

async function deleteCourse(id) {
  const c = S.courses[id]; const n = Object.keys(S.status[id] || {}).length;
  if (!(await confirmBox('「' + c.title + '」 연수를 삭제할까요?\n제출된 이수 기록 ' + n + '건도 함께 지워지고 되돌릴 수 없어요.\n(기록을 남기려면 「보관」을 쓰세요.)', '삭제', true))) return;
  const u = {};
  u['schools/' + S.sid + '/courses/' + id] = null;
  u['submissions/' + S.sid + '/' + id] = null;
  u['status/' + S.sid + '/' + id] = null;
  update(ref(db), u).then(function () { toast('삭제했어요.', 'ok'); }, errToast);
}

// ── 제출 처리 ──
function setState(cid, staffId, state) {
  update(ref(db, 'status/' + S.sid + '/' + cid + '/' + staffId), { state: state, at: serverTimestamp(), by: S.user.uid, memo: null })
    .then(function () { toast(state === 'approved' ? '승인했어요.' : '승인을 취소했어요.', 'ok'); }, errToast);
}
async function approveAuto() {
  const c = Object.assign({ id: S.courseId }, S.courses[S.courseId]);
  const ids = targets(c).filter(function (s) { return stateOf(c.id, s.id) === 'auto'; }).map(function (s) { return s.id; });
  if (!ids.length) return;
  if (!(await confirmBox('자동 확인된 ' + ids.length + '건을 모두 승인할까요?', '모두 승인'))) return;
  const u = {};
  ids.forEach(function (sid) {
    const base = 'status/' + S.sid + '/' + c.id + '/' + sid + '/';
    u[base + 'state'] = 'approved'; u[base + 'at'] = serverTimestamp(); u[base + 'by'] = S.user.uid;
  });
  update(ref(db), u).then(function () { toast(ids.length + '건 승인했어요.', 'ok'); }, errToast);
}
async function returnSub(cid, staffId) {
  const memo = await promptBox((S.staff[staffId] || {}).name + ' 선생님 이수증을 반려할까요? 사유를 적어 주세요.', '예: 다른 연수의 이수증이에요', '반려');
  if (memo === null) return;
  update(ref(db, 'status/' + S.sid + '/' + cid + '/' + staffId), { state: 'returned', memo: memo.slice(0, 300) || '다시 제출해 주세요.', at: serverTimestamp(), by: S.user.uid })
    .then(function () { toast('반려했어요. 교직원 화면에 사유가 보여요.', 'ok'); }, errToast);
}
async function deleteSub(cid, staffId) {
  if (!(await confirmBox((S.staff[staffId] || {}).name + ' 선생님의 제출 기록을 삭제할까요?\n미제출 상태로 돌아가요.', '삭제', true))) return;
  const u = {};
  u['submissions/' + S.sid + '/' + cid + '/' + staffId] = null;
  u['status/' + S.sid + '/' + cid + '/' + staffId] = null;
  update(ref(db), u).then(function () { toast('삭제했어요.', 'ok'); }, errToast);
}

const SUB_FIELDS = [
  ['courseName', '연수명 *', 'text'], ['courseNo', '연수번호', 'text'], ['hours', '이수시간(시간)', 'number'],
  ['org', '연수기관', 'text'], ['traineeName', '이수자 성명', 'text'], ['completedDate', '이수일', 'date']
];
function subDialog(cid, staffId, isNew) {
  const s = S.staff[staffId] || {}, c = S.courses[cid] || {};
  const b = isNew ? { traineeName: s.name, courseName: c.title } : (sb(cid, staffId) || {});
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = '<h2>' + esc(s.name) + ' · ' + (isNew ? '직접 입력' : '이수 정보 수정') + '</h2>' +
    '<p class="muted small">' + esc(c.title) + (isNew ? ' — 종이 이수증 등을 담당자가 대신 입력해요. 저장하면 바로 승인돼요.' : ' — 저장하면 승인 상태가 돼요.') + '</p>' +
    '<div class="form grid2 mt">' + SUB_FIELDS.map(function (f) {
      const v = b[f[0]] === undefined || b[f[0]] === null ? '' : b[f[0]];
      return '<label class="field"><span>' + f[1] + '</span><input class="input" name="' + f[0] + '" type="' + f[2] + '" value="' + esc(v) + '"' + (f[2] === 'number' ? ' min="0" step="0.5"' : '') + '></label>';
    }).join('') + '</div><div class="dlg-actions"><button class="btn ghost" data-x>취소</button><button class="btn primary" data-save>저장·승인</button></div>';
  document.body.appendChild(d);
  d.addEventListener('cancel', function () { d.remove(); });
  d.addEventListener('click', function (e) {
    if (e.target.closest('[data-x]')) { d.close(); d.remove(); return; }
    if (!e.target.closest('[data-save]')) return;
    const v = function (n) { return d.querySelector('[name="' + n + '"]').value.trim(); };
    if (!v('courseName')) return toast('연수명을 입력해 주세요.', 'err');
    const old = sb(cid, staffId) || {};
    const data = {
      uid: old.uid || S.user.uid, staffId: staffId, staffName: s.name || '', courseId: cid,
      courseNo: v('courseNo'), courseName: v('courseName'), org: v('org'), traineeName: v('traineeName'),
      completedDate: v('completedDate'), method: isNew ? 'admin' : (old.method || 'manual'),
      fileName: old.fileName || '', fileSize: old.fileSize || 0, checks: old.checks || { edited: true },
      submittedAt: old.submittedAt || serverTimestamp(), editedBy: S.user.uid, editedAt: serverTimestamp()
    };
    if (v('hours') !== '') data.hours = Number(v('hours'));
    if (old.credits !== undefined) data.credits = old.credits;
    const u = {};
    u['submissions/' + S.sid + '/' + cid + '/' + staffId] = data;
    u['status/' + S.sid + '/' + cid + '/' + staffId] = { uid: (st(cid, staffId) || {}).uid || S.user.uid, state: 'approved', at: serverTimestamp(), by: S.user.uid };
    update(ref(db), u).then(function () { d.close(); d.remove(); toast('저장했어요.', 'ok'); }, errToast);
  });
  d.showModal();
}

// ── 명단 ──
function bulkAdd() {
  const y = staffYear(), text = $('#bulk').value, def = $('#bulkCat').value, cats = categories();
  const lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
  if (!lines.length) return toast('「직책 이름」을 입력해 주세요.', 'err');
  const byName = {}; Object.keys(S.staff).forEach(function (id) { byName[normName(S.staff[id].name)] = id; });
  let maxOrd = 0; staffList(y).forEach(function (s) { if (typeof s.order === 'number' && s.order < 100000) maxOrd = Math.max(maxOrd, s.order); });
  const u = {}, seen = {}; let added = 0, updated = 0;
  lines.forEach(function (l) {
    const r = parseStaffLine(l, cats); if (!r) return;
    const key = normName(r.name); if (seen[key]) return; seen[key] = true;
    const ord = r.no || ++maxOrd;
    const id = byName[key];
    if (id) {
      const base = 'schools/' + S.sid + '/staff/' + id + '/';
      u[base + 'years/' + y] = true; u[base + 'order'] = ord;
      if (r.position) u[base + 'position'] = r.position;
      if (r.category) u[base + 'category'] = r.category;
      updated++;
    } else {
      const nid = push(ref(db, 'schools/' + S.sid + '/staff')).key;
      const row = { name: r.name, category: r.category || def, order: ord, years: {} };
      row.years[y] = true;
      if (r.position) row.position = r.position;
      u['schools/' + S.sid + '/staff/' + nid] = row;
      added++;
    }
  });
  if (!added && !updated) return toast('읽을 수 있는 이름이 없어요.', 'err');
  update(ref(db), u).then(function () {
    $('#bulk').value = '';
    toast(y + '학년도 명단: 새로 ' + added + '명, 기존 ' + updated + '명 반영했어요.', 'ok');
    schedule();
  }, errToast);
}
async function copyPrevYear() {
  const y = staffYear();
  const prev = staffList(y - 1).filter(function (s) { return s.years && s.years[y - 1]; });
  if (!prev.length) return toast((y - 1) + '학년도 명단이 없어요.', 'err');
  if (!(await confirmBox((y - 1) + '학년도 명단 ' + prev.length + '명을 ' + y + '학년도 명단으로 가져올까요?\n가져온 뒤 떠난 사람은 「빼기」, 새로 온 사람은 「추가」하면 돼요.', '가져오기'))) return;
  const u = {};
  prev.forEach(function (s) { u['schools/' + S.sid + '/staff/' + s.id + '/years/' + y] = true; });
  update(ref(db), u).then(function () { toast(prev.length + '명을 가져왔어요.', 'ok'); }, errToast);
}
async function outOfYear(id) {
  const s = S.staff[id], y = staffYear();
  if (!(await confirmBox(staffLabel(s) + ' 님을 ' + y + '학년도 명단에서 뺄까요?\n지난 학년도 기록은 그대로 남아요.', '빼기'))) return;
  const u = {}; u['schools/' + S.sid + '/staff/' + id + '/years/' + y] = null;
  update(ref(db), u).then(function () { toast('뺐어요.', 'ok'); }, errToast);
}
async function deleteStaff(id) {
  const s = S.staff[id]; let n = 0; const u = {};
  Object.keys(S.status).forEach(function (cid) { if (S.status[cid][id]) { n++; u['status/' + S.sid + '/' + cid + '/' + id] = null; } });
  Object.keys(S.subs).forEach(function (cid) { if (S.subs[cid][id]) u['submissions/' + S.sid + '/' + cid + '/' + id] = null; });
  const ns = MA.staffCleanup(id, u);
  if (!(await confirmBox(s.name + ' 님을 명단에서 삭제할까요?' + (n || ns ? '\n이수 기록 ' + n + '건, 교내연수 서명 ' + ns + '건도 함께 지워져요.' : ''), '삭제', true))) return;
  u['schools/' + S.sid + '/staff/' + id] = null;
  allCourses().forEach(function (c) { if (c.targetStaff && c.targetStaff[id]) u['schools/' + S.sid + '/courses/' + c.id + '/targetStaff/' + id] = null; });
  update(ref(db), u).then(function () { toast('삭제했어요.', 'ok'); }, errToast);
}

// ── 설정 ──
function saveSchoolName() {
  const name = $('#schoolNameInput').value.trim();
  if (!name) return toast('학교 이름을 입력해 주세요.', 'err');
  update(ref(db, 'schools/' + S.sid + '/info'), { name: name }).then(function () { toast('저장했어요.', 'ok'); S.info.name = name; syncSchoolList(); }, errToast);
}
async function changeCode() {
  const a = $('#code1').value.trim(), b = $('#code2').value.trim();
  if (a.length < 4) return toast('4자 이상으로 정해 주세요.', 'err');
  if (a !== b) return toast('두 코드가 달라요.', 'err');
  if (!(await confirmBox('관리자 코드를 바꿀까요? 다른 담당자는 새 코드로 다시 들어와야 해요.', '바꾸기'))) return;
  try {
    offs.splice(0).forEach(function (f) { f(); });
    await set(ref(db, 'schoolSecrets/' + S.sid + '/adminCode'), a);
    await set(ref(db, 'schools/' + S.sid + '/admins/' + S.user.uid), a);
    toast('바꿨어요.', 'ok'); setTimeout(function () { location.reload(); }, 600);
  } catch (e) { errToast(e); setTimeout(function () { location.reload(); }, 1500); }
}

// ── 내보내기·복사 ──
function copyMissing() {
  const c = Object.assign({ id: S.courseId }, S.courses[S.courseId]);
  const miss = targets(c).filter(function (s) { const x = stateOf(c.id, s.id); return x === 'none' || x === 'returned'; });
  if (!miss.length) return toast('미제출자가 없어요!', 'ok');
  const text = '[' + c.title + '] 이수증 미제출 ' + miss.length + '명' + (c.deadline ? ' (마감 ' + fmtDate(c.deadline) + ')' : '') + '\n' +
    miss.map(function (s) { return s.name; }).join(', ') + '\n\n제출: ' + link('index.html');
  copyText(text).then(function () { toast('미제출 ' + miss.length + '명 명단을 복사했어요. 메신저에 붙여넣으세요.', 'ok'); });
}

function courseRows(c) {
  const rows = [['번호', '이름', '직책', '구분', '상태', '연수번호', '이수증 연수명', '이수시간', '학점', '연수기관', '이수자 성명', '이수일', '제출일시', '인식 방법', '비고']];
  targets(c).forEach(function (s, i) {
    const x = st(c.id, s.id), b = sb(c.id, s.id) || {}, ck = b.checks || {};
    const notes = [];
    if (b.traineeName && normName(b.traineeName) !== normName(s.name)) notes.push('성명 불일치');
    if (ck.late) notes.push('지각 제출');
    if (x && x.state === 'returned' && x.memo) notes.push('반려: ' + x.memo);
    rows.push([i + 1, s.name, s.position || '', s.category || '', STATE_LABEL[x ? x.state : 'none'], b.courseNo || '', b.courseName || '',
      b.hours !== undefined ? b.hours : '', b.credits !== undefined ? b.credits : '', b.org || '', b.traineeName || '', b.completedDate || '',
      b.submittedAt ? new Date(b.submittedAt).toLocaleString('ko-KR') : '', { pdf: 'PDF', ai: 'AI', manual: '직접', admin: '담당자 입력' }[b.method] || '', notes.join(', ')]);
  });
  return rows;
}
function exportCourse(c) { downloadBook([{ name: c.title, rows: courseRows(c) }], (S.info.name || '') + '_' + c.title + '_이수현황_' + todayStr()); }
// 학교 양식 「교직원 연수 이수 현황」: 연번·직위·성명·구분 + 연수주제마다 이수여부(O,X)·연수명·이수번호·비고
function exportMatrix() {
  const list = coursesOf(S.year);
  if (!list.length) return toast('이 학년도 연수가 없어요.', 'err');
  const staff = staffList(S.year);
  const title = S.year + '. ' + (S.info.name || '') + ' 교직원 연수 이수 현황';
  const top = [title], h1 = ['구분', '', '', ''], h2 = ['연번', '직위', '성명', '구분'];
  const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 + list.length * 4 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } }];
  list.forEach(function (c, i) {
    const col = 4 + i * 4;
    h1.push('연수주제' + (i + 1) + ': ' + c.title + (c.required ? '' : ' (선택)'), '', '', '');
    h2.push('이수여부(O,X)', '연수명', '이수번호', '비고');
    merges.push({ s: { r: 1, c: col }, e: { r: 1, c: col + 3 } });
  });
  const rows = [top, h1, h2];
  const cnt = {};
  staff.forEach(function (s, i) {
    const ord = typeof s.order === 'number' && s.order < 100000 ? s.order : i + 1;
    cnt[s.category || '기타'] = (cnt[s.category || '기타'] || 0) + 1;
    const row = [ord, s.position || '', s.name, s.category || ''];
    list.forEach(function (c) {
      if (!isTarget(c, s)) { row.push('-', '해당없음', '', ''); return; }
      const x = stateOf(c.id, s.id), b = sb(c.id, s.id) || {}, stx = st(c.id, s.id) || {};
      const note = x === 'check' ? '확인 필요' : x === 'returned' ? '반려' + (stx.memo ? ': ' + stx.memo : '') : (b.checks && b.checks.late ? '지각 제출' : '');
      row.push(isDone(x) ? 'O' : (x === 'none' ? 'X' : '△'), b.courseName || '', b.courseNo || '', note);
    });
    rows.push(row);
  });
  rows.push([]);
  Object.keys(cnt).forEach(function (k) { rows.push(['', '', '', k, cnt[k] + '명']); });
  rows.push(['', '', '', '총인원', staff.length + '명']);
  const sheets = [{ name: '이수 현황', rows: rows, merges: merges, cols: [6, 14, 9, 12].concat(list.reduce(function (a) { return a.concat([8, 34, 24, 12]); }, [])) }]
    .concat(list.map(function (c) { return { name: c.title, rows: courseRows(c) }; }));
  downloadBook(sheets, (S.info.name || '') + '_' + S.year + '학년도_교직원_연수_이수_현황_' + todayStr());
}
function safeSheet(name, used) {
  let n = String(name).replace(/[\[\]:*?/\\]/g, ' ').slice(0, 28).trim() || '시트';
  let k = n, i = 2; while (used[k]) k = n.slice(0, 25) + '(' + (i++) + ')';
  used[k] = true; return k;
}
async function downloadBook(sheets, filename) {
  filename = filename.replace(/[\\/:*?"<>|]/g, ' ');
  try {
    const XLSX = await import(XLSX_URL);
    const wb = XLSX.utils.book_new(); const used = {};
    sheets.forEach(function (sh) {
      const ws = XLSX.utils.aoa_to_sheet(sh.rows);
      if (sh.merges) ws['!merges'] = sh.merges;
      if (sh.cols) { ws['!cols'] = sh.cols.map(function (w) { return { wch: w }; }); XLSX.utils.book_append_sheet(wb, ws, safeSheet(sh.name, used)); return; }
      ws['!cols'] = sh.rows[0].map(function (h, i) {
        let w = String(h).length * 2;
        sh.rows.forEach(function (r) { w = Math.max(w, String(r[i] === undefined ? '' : r[i]).length * 1.6); });
        return { wch: Math.min(50, Math.max(6, Math.round(w))) };
      });
      XLSX.utils.book_append_sheet(wb, ws, safeSheet(sh.name, used));
    });
    XLSX.writeFile(wb, filename + '.xlsx');
  } catch (e) {
    console.warn('xlsx 실패, CSV로 저장', e);
    const csv = sheets[0].rows.map(function (r) { return r.map(function (v) { const s = String(v === undefined ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename + '.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
}

init();
