// js/teacher.js — 교직원 제출 화면 (index.html?s=학교ID)
import { configReady, db, ref, onValue, update, set, push, ensureAuth, isDenied, serverTimestamp } from './fb.js';
import { extractCertificate, checkFile } from './extract.js';
import {
  $, esc, getParam, store, toast, todayStr, dday, ddayLabel, ddayClass, fmtDate, fmtTime,
  normName, courseScore, TITLE_OK, isTarget, sortStaff, stateBadge, confirmBox, staffLabel, guessCategory, inYear, schoolYear, findSchoolBox, bindFindSchool
} from './util.js';
import { STAFF_CATEGORIES } from './config.js';
import { mountMeetings } from './meeting-teacher.js';

const app = $('#app');
const S = {
  sid: getParam('s') || store.get('lastSid'), user: null, info: null, settings: {}, staff: {}, courses: {},
  me: null, status: {}, statusSubs: {}, reviews: [], preselect: null, loaded: { staff: false, courses: false },
  tab: getParam('tab') === 'meet' ? 'meet' : 'cert', meet: null
};
let reviewSeq = 0;

function fail(title, msg) {
  app.innerHTML = '<div class="card center-box"><h2>' + esc(title) + '</h2><p class="muted">' + msg + '</p></div>';
}

async function init() {
  if (!configReady) return fail('설정이 아직 안 됐어요', '<code>js/config.js</code>에 Firebase 설정값을 넣어 주세요.');
  if (!S.sid) { app.innerHTML = findSchoolBox('학교 링크가 필요해요', '담당자 선생님께 받은 <b>제출 링크</b>를 붙여 넣거나, 그 링크로 다시 접속해 주세요. 한 번 들어오면 이 기기가 기억해요.', 'index.html', false); return bindFindSchool('index.html'); }
  try { S.user = await ensureAuth(); } catch (e) {
    console.error(e);
    return fail('접속할 수 없어요', 'Firebase 익명 로그인이 꺼져 있거나 네트워크 문제예요.');
  }
  S.me = store.get('me:' + S.sid);

  onValue(ref(db, 'schools/' + S.sid + '/info'), function (snap) {
    S.info = snap.val();
    if (!S.info) { store.del('lastSid'); return fail('학교를 찾을 수 없어요', '링크가 정확한지 담당자 선생님께 확인해 주세요.'); }
    store.set('lastSid', S.sid);
    $('#schoolName').textContent = S.info.name + ' · 이수증 모음함';
    document.title = S.info.name + ' · 이수증 제출';
  }, function (e) { console.error(e); fail('불러오기 실패', '잠시 후 새로고침해 주세요.'); });
  onValue(ref(db, 'schools/' + S.sid + '/settings'), function (snap) { S.settings = snap.val() || {}; S.loaded.settings = true; renderUploadNote(); route(); });
  onValue(ref(db, 'schools/' + S.sid + '/staff'), function (snap) { S.staff = snap.val() || {}; S.loaded.staff = true; route(); });
  onValue(ref(db, 'schools/' + S.sid + '/courses'), function (snap) { S.courses = snap.val() || {}; S.loaded.courses = true; route(); });

  // 파일을 화면 밖에 떨어뜨려도 브라우저가 열지 않게
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });
}

function activeYear() { return Number(S.settings.activeYear) || schoolYear(); }
// 지금 학년도 명단
function staffList() {
  const y = activeYear();
  return sortStaff(Object.keys(S.staff).map(function (id) { return Object.assign({ id: id }, S.staff[id]); })
    .filter(function (s) { return inYear(s, y); }), STAFF_CATEGORIES);
}
function meObj() { return S.me && S.staff[S.me] && inYear(S.staff[S.me], activeYear()) ? Object.assign({ id: S.me }, S.staff[S.me]) : null; }

function myCourses() {
  const me = meObj(); if (!me) return [];
  return Object.keys(S.courses).map(function (id) { return Object.assign({ id: id }, S.courses[id]); })
    .filter(function (c) { return !c.archived && c.open !== false && isTarget(c, me) && inYear(me, c.year || activeYear()); })
    .sort(function (a, b) {
      if (!!b.required !== !!a.required) return b.required ? 1 : -1;
      return String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'));
    });
}

let routed = '';
function route() {
  if (!S.loaded.staff || !S.loaded.courses || !S.loaded.settings || !S.info) return;
  const me = meObj();
  if (!me) { routed = 'pick'; renderPick(); return; }
  if (routed !== 'main:' + me.id) { routed = 'main:' + me.id; renderMain(); }
  else { renderCourses(); renderReviews(); if (S.meet) S.meet.refresh(); }
  syncStatusSubs();
}

// ── 이름 고르기 (드롭다운 + 직접 추가) ──
function renderPick() {
  $('#topRight').innerHTML = '';
  const list = staffList();
  app.className = 'wrap narrow';
  const groups = {};
  list.forEach(function (s) { const c = s.category || '기타'; (groups[c] = groups[c] || []).push(s); });
  const cats = STAFF_CATEGORIES.concat(Object.keys(groups).filter(function (c) { return STAFF_CATEGORIES.indexOf(c) < 0; }));
  const opts = cats.filter(function (c) { return groups[c]; }).map(function (c) {
    return '<optgroup label="' + esc(c) + '">' + groups[c].map(function (s) {
      return '<option value="' + esc(s.id) + '">' + esc(staffLabel(s)) + '</option>';
    }).join('') + '</optgroup>';
  }).join('');
  app.innerHTML =
    '<div class="card"><h2>누구신가요?</h2><p class="muted small">목록에서 본인을 골라 주세요. 이 컴퓨터에서는 다음부터 자동으로 선택돼요.</p>' +
    (list.length ? '<div class="row mt"><select id="meSel" class="input grow" style="height:44px;font-size:16px"><option value="">— 직책 · 이름 고르기 —</option>' + opts + '</select>' +
      '<button id="meGo" class="btn primary" style="height:44px">시작하기</button></div>'
      : '<div class="notice warn mt">아직 교직원 명단이 없어요. 아래에서 직접 추가할 수 있어요.</div>') +
    '<div class="hr"></div>' +
    '<button id="addToggle" class="btn ghost">목록에 제 이름이 없어요 → 직접 추가</button>' +
    '<div id="addBox" style="display:' + (list.length ? 'none' : 'block') + '" class="mt">' +
    '<div class="grid3"><label class="field"><span>직책</span><input id="addPos" class="input" maxlength="30" placeholder="예: 5-1 담임, 교무실무사"></label>' +
    '<label class="field"><span>이름 *</span><input id="addName" class="input" maxlength="30" placeholder="예: 박광호"></label>' +
    '<label class="field"><span>구분</span><select id="addCat" class="input">' + STAFF_CATEGORIES.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></label></div>' +
    '<p class="muted small mt-s">추가하면 담당자 화면에 「직접 추가」로 표시돼요. 대상을 직접 골라 둔 연수는 담당자가 넣어 줘야 보여요.</p>' +
    '<button id="addGo" class="btn primary mt">추가하고 시작하기</button></div></div>';

  const sel = $('#meSel');
  if (sel) {
    sel.addEventListener('keydown', function (e) { if (e.key === 'Enter' && sel.value) choose(sel.value); });
    $('#meGo').onclick = function () { if (!sel.value) return toast('본인을 골라 주세요.', 'err'); choose(sel.value); };
    sel.focus();
  }
  $('#addToggle').onclick = function () { const box = $('#addBox'); box.style.display = box.style.display === 'none' ? 'block' : 'none'; if (box.style.display === 'block') $('#addName').focus(); };
  $('#addPos').addEventListener('change', function () { const g = guessCategory($('#addPos').value); if (g) $('#addCat').value = g; });
  $('#addGo').onclick = selfAdd;
}

function choose(id) { S.me = id; store.set('me:' + S.sid, id); route(); }

async function selfAdd() {
  const name = $('#addName').value.trim(), position = $('#addPos').value.trim(), category = $('#addCat').value;
  if (!/^[가-힣A-Za-z][가-힣A-Za-z .]{1,29}$/.test(name)) return toast('이름을 확인해 주세요.', 'err');
  const same = staffList().filter(function (s) { return normName(s.name) === normName(name); });
  if (same.length) {
    if (!(await confirmBox('같은 이름이 이미 있어요: ' + same.map(staffLabel).join(', ') + '\n본인이면 목록에서 골라 주세요. 그래도 새로 추가할까요?', '새로 추가'))) return;
  }
  const btn = $('#addGo'); btn.disabled = true;
  try {
    const r = push(ref(db, 'schools/' + S.sid + '/staff'));
    const row = { name: name, category: category, order: 900 + Math.floor(Math.random() * 99), selfAdded: true, addedBy: S.user.uid, years: {} };
    row.years[activeYear()] = true;
    if (position) row.position = position.slice(0, 30);
    await set(r, row);
    toast('추가했어요. 반가워요!', 'ok');
    S.staff[r.key] = row;
    choose(r.key);
  } catch (e) {
    console.error(e); btn.disabled = false;
    toast(isDenied(e) ? '추가할 수 없어요. 담당자에게 명단 등록을 요청해 주세요.' : '추가 실패: 네트워크를 확인해 주세요.', 'err');
  }
}

// ── 메인 ──
function renderMain() {
  const me = meObj();
  app.className = 'wrap';
  $('#topRight').innerHTML = '<span>' + (me.position ? '<span class="muted">' + esc(me.position) + '</span> ' : '') + '<b>' + esc(me.name) + '</b> 님</span><button class="btn sm ghost" id="changeMe">다른 사람으로</button>';
  $('#changeMe').onclick = function () { S.me = null; store.del('me:' + S.sid); S.reviews = []; if (S.meet) { S.meet.destroy(); S.meet = null; } route(); };
  app.innerHTML =
    '<div class="tabs inline mb"><button class="tab" data-ttab="cert">연수 이수증 제출</button><button class="tab" data-ttab="meet">교내연수 서명 <span id="meetCount"></span></button></div>' +
    '<div id="paneMeet"></div><div id="paneCert">' +
    '<div class="section-title" style="margin-top:0"><h2>내 연수</h2><span class="muted small">필수연수가 먼저 보여요</span></div>' +
    '<div id="courses"></div>' +
    '<div class="section-title"><h2>이수증 올리기</h2></div>' +
    '<div class="dropzone" id="drop"><b><span class="pc-only">이수증 파일을 여기에 끌어다 놓거나 클릭해서 고르세요</span><span class="m-only">눌러서 이수증 파일·사진 고르기</span></b>' +
    '<p>PDF · JPG · PNG, 여러 개 한꺼번에 가능 · 연수명을 보고 어느 연수인지 자동으로 맞춰요</p></div>' +
    '<div id="uploadNote"></div>' +
    '<input type="file" id="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" hidden>' +
    '<div id="reviews" class="mt"></div></div>';
  app.querySelectorAll('[data-ttab]').forEach(function (b) { b.onclick = function () { S.tab = b.dataset.ttab; showTab(); }; });
  if (S.meet) S.meet.destroy();
  S.meet = mountMeetings({
    sid: S.sid, uid: S.user.uid, box: $('#paneMeet'),
    getMe: function () { return meObj(); },
    onCount: function (n) { const el = $('#meetCount'); if (el) el.innerHTML = n ? '<span class="badge st-returned" style="margin-left:4px">' + n + '</span>' : ''; }
  });
  showTab();

  const drop = $('#drop'), file = $('#file');
  drop.onclick = function () { S.preselect = null; file.click(); };
  drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
  drop.addEventListener('drop', function (e) {
    e.preventDefault(); drop.classList.remove('over'); S.preselect = null;
    addFiles(Array.from(e.dataTransfer.files || []));
  });
  file.addEventListener('change', function () { addFiles(Array.from(file.files || [])); file.value = ''; });

  $('#courses').addEventListener('click', onCourseClick);
  $('#reviews').addEventListener('click', onReviewClick);
  $('#reviews').addEventListener('input', onReviewInput);
  $('#reviews').addEventListener('change', onReviewChange);
  renderCourses(); renderUploadNote(); renderReviews();
}

function showTab() {
  app.querySelectorAll('[data-ttab]').forEach(function (b) { b.classList.toggle('on', b.dataset.ttab === S.tab); });
  $('#paneCert').style.display = S.tab === 'cert' ? '' : 'none';
  $('#paneMeet').style.display = S.tab === 'meet' ? '' : 'none';
}

function renderUploadNote() {
  const el = $('#uploadNote'); if (!el) return;
  el.innerHTML = '<p class="muted small mt-s">' + (S.settings.aiEnabled === false
    ? 'PDF 이수증은 이 컴퓨터 안에서 글자를 바로 읽어요. 사진·스캔본은 직접 입력해야 해요.'
    : 'PDF 이수증은 이 컴퓨터 안에서 글자를 바로 읽어요. 글자를 못 읽는 PDF·사진은 Google Gemini로 인식해요(성명 포함 이미지가 전송됨).') +
    ' 원본 파일은 어디에도 저장되지 않아요.</p>';
}

function syncStatusSubs() {
  const me = S.me;
  const want = {};
  if (me) myCourses().forEach(function (c) { want[c.id] = true; });
  Object.keys(S.statusSubs).forEach(function (cid) {
    const sub = S.statusSubs[cid];
    if (!want[cid] || sub.me !== me) { sub.off(); delete S.statusSubs[cid]; delete S.status[cid]; }
  });
  Object.keys(want).forEach(function (cid) {
    if (S.statusSubs[cid]) return;
    const off = onValue(ref(db, 'status/' + S.sid + '/' + cid + '/' + me), function (snap) {
      S.status[cid] = snap.val(); renderCourses();
    }, function (e) { console.warn('상태 읽기 실패', e); });
    S.statusSubs[cid] = { off: off, me: me };
  });
}

function renderCourses() {
  const box = $('#courses'); if (!box) return;
  const list = myCourses();
  if (!list.length) { box.innerHTML = '<div class="card empty"><b>지금 제출할 연수가 없어요</b>담당자 선생님이 연수를 등록하면 여기에 보여요.</div>'; return; }
  box.innerHTML = '<div class="course-list">' + list.map(function (c) {
    const st = S.status[c.id];
    const state = st ? st.state : 'none';
    const mine = !st || st.uid === S.user.uid;
    const n = dday(c.deadline);
    let action = '';
    if (state === 'none' || state === 'returned') action = '<button class="btn primary sm" data-up="' + esc(c.id) + '">이수증 올리기</button>';
    else if (state !== 'approved' && mine) action = '<span><button class="btn sm ghost text-red" data-cancel="' + esc(c.id) + '">제출 취소</button> <button class="btn sm" data-up="' + esc(c.id) + '">다시 올리기</button></span>';
    else if (state !== 'approved' && !mine) action = '<span class="muted small">다른 컴퓨터에서 제출함</span>';
    return '<div class="course-card' + (state === 'approved' || state === 'auto' ? ' done' : '') + '">' +
      '<div class="row">' + (c.required ? '<span class="badge req">필수</span>' : '<span class="badge opt">선택</span>') +
      '<span class="dday ' + ddayClass(n) + '">' + ddayLabel(n) + '</span></div>' +
      '<div class="title">' + esc(c.title) + '</div>' +
      '<div class="meta">' + (c.manager ? '<span>담당 ' + esc(c.manager) + '</span>' : '') +
      (c.deadline ? '<span>마감 ' + esc(fmtDate(c.deadline)) + '</span>' : '') +
      (c.minHours ? '<span>' + esc(c.minHours) + '시간 이상</span>' : '') + '</div>' +
      (c.note ? '<div class="note">' + esc(c.note) + '</div>' : '') +
      (state === 'returned' && st.memo ? '<div class="memo-red">반려 사유: ' + esc(st.memo) + '</div>' : '') +
      '<div class="foot"><span>' + stateBadge(state) + (st && st.at ? ' <span class="muted small">' + fmtTime(st.at) + '</span>' : '') + '</span>' + action + '</div>' +
      '</div>';
  }).join('') + '</div>';
}

function onCourseClick(e) {
  const up = e.target.closest('[data-up]');
  if (up) { S.preselect = up.dataset.up; $('#file').click(); return; }
  const cancel = e.target.closest('[data-cancel]');
  if (cancel) cancelSubmission(cancel.dataset.cancel);
}

async function cancelSubmission(cid) {
  const c = S.courses[cid];
  if (!(await confirmBox('「' + (c ? c.title : '') + '」 제출을 취소할까요?', '제출 취소', true))) return;
  const u = {};
  u['submissions/' + S.sid + '/' + cid + '/' + S.me] = null;
  u['status/' + S.sid + '/' + cid + '/' + S.me] = null;
  try { await update(ref(db), u); toast('제출을 취소했어요.', 'ok'); }
  catch (err) { console.error(err); toast(isDenied(err) ? '취소할 수 없어요(이미 승인됐거나 다른 컴퓨터에서 제출).' : '취소 실패: 네트워크를 확인해 주세요.', 'err'); }
}

// ── 업로드 & 확인 ──
function addFiles(files) {
  if (!files.length) return;
  const pre = S.preselect; S.preselect = null;
  files.forEach(function (f) {
    const r = { id: ++reviewSeq, file: f, fileName: f.name, fileSize: f.size, phase: 'reading', data: null, courseId: pre || '', note: '', method: '', preview: '' };
    const bad = checkFile(f);
    if (bad) { r.phase = 'error'; r.note = bad; }
    S.reviews.unshift(r);
  });
  renderReviews();
  // 순서대로 처리(AI 한도 보호)
  (async function () {
    for (const r of S.reviews.slice().reverse()) {
      if (r.phase !== 'reading' || r.busy) continue;
      r.busy = true;
      try {
        const out = await extractCertificate(r.file, { aiEnabled: S.settings.aiEnabled !== false });
        r.data = out.data; r.method = out.method; r.note = out.note || ''; r.preview = out.preview || '';
        if (!r.courseId) r.courseId = bestCourse(r.data.courseName);
        r.phase = 'ready';
      } catch (e) {
        console.error(e);
        r.data = { courseNo: '', courseName: '', hours: null, credits: null, org: '', traineeName: '', completedDate: '' };
        r.method = 'manual'; r.note = '읽는 중 오류가 났어요. 직접 입력해 주세요.'; r.phase = 'ready';
      }
      r.file = null; // 원본은 메모리에서도 바로 버림
      renderReviews();
    }
  })();
}

function bestCourse(title) {
  let best = '', score = 0;
  myCourses().forEach(function (c) { const s = courseScore(title, c); if (s > score) { score = s; best = c.id; } });
  return score >= TITLE_OK ? best : '';
}

function evaluate(r) {
  const me = meObj(), c = S.courses[r.courseId], d = r.data || {};
  const w = [];
  const nameOk = !!d.traineeName && normName(d.traineeName) === normName(me ? me.name : '');
  if (!d.traineeName) w.push('이수자 성명이 비어 있어요.');
  else if (!nameOk) w.push('이수증의 성명(' + d.traineeName + ')이 ' + (me ? me.name : '') + ' 선생님과 달라요.');
  const titleScore = c ? courseScore(d.courseName, Object.assign({ id: r.courseId }, c)) : 0;
  if (c && d.courseName && titleScore < TITLE_OK) w.push('이수증 연수명이 선택한 연수와 많이 달라요. 맞는 연수인지 확인해 주세요.');
  const hours = d.hours === null || d.hours === undefined || d.hours === '' ? null : Number(d.hours);
  let hoursOk = hours !== null && hours > 0;
  if (hours === null) w.push(d.credits ? '시간이 없고 ' + d.credits + '학점만 있어요. 이수시간을 확인해 입력해 주세요.' : '이수시간이 비어 있어요.');
  if (c && c.minHours && hours !== null && hours < Number(c.minHours)) { hoursOk = false; w.push('이수시간(' + hours + ')이 기준(' + c.minHours + '시간)보다 적어요.'); }
  const late = !!(c && c.deadline && todayStr() > c.deadline);
  if (late) w.push('마감일이 지났어요. 제출은 되지만 지각 제출로 표시돼요.');
  const ok = nameOk && (!c || titleScore >= TITLE_OK) && hoursOk;
  return { warnings: w, checks: { nameOk: nameOk, titleScore: titleScore, hoursOk: hoursOk, late: late }, state: ok ? 'auto' : 'check' };
}

const FIELDS = [
  ['courseName', '연수명', 'text'], ['courseNo', '연수번호', 'text'], ['hours', '이수시간(시간)', 'number'],
  ['org', '연수기관', 'text'], ['traineeName', '이수자 성명', 'text'], ['completedDate', '이수일', 'date']
];
const METHOD_LABEL = { pdf: 'PDF 글자를 바로 읽었어요', ai: 'AI(Gemini)로 인식했어요', manual: '직접 입력' };

function renderReviews() {
  const box = $('#reviews'); if (!box) return;
  if (!S.reviews.length) { box.innerHTML = ''; return; }
  const courses = myCourses();
  box.innerHTML = S.reviews.map(function (r) {
    if (r.phase === 'reading') {
      return '<div class="card"><div class="row"><div class="spinner"></div><b>' + esc(r.fileName) + '</b><span class="muted">읽는 중…</span></div></div>';
    }
    if (r.phase === 'error') {
      return '<div class="card"><div class="review-head"><span class="fname">' + esc(r.fileName) + '</span><button class="btn sm ghost" data-rm="' + r.id + '">닫기</button></div><div class="notice err">' + esc(r.note) + '</div></div>';
    }
    if (r.phase === 'done') {
      return '<div class="card"><div class="notice ok" style="margin:0">「' + esc(r.doneTitle) + '」 제출 완료 · ' + esc(r.fileName) + '</div></div>';
    }
    const ev = evaluate(r), d = r.data;
    const warnHtml = warnBlock(r, ev);
    const opts = '<option value="">— 어느 연수의 이수증인가요? —</option>' + courses.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === r.courseId ? ' selected' : '') + '>' + (c.required ? '[필수] ' : '') + esc(c.title) + '</option>';
    }).join('');
    return '<div class="card" data-rid="' + r.id + '">' +
      '<div class="review-head"><span><span class="fname">' + esc(r.fileName) + '</span> <span class="method">' + esc(METHOD_LABEL[r.method] || '') + '</span></span>' +
      '<button class="btn sm ghost" data-rm="' + r.id + '">빼기</button></div>' +
      '<div class="review"><div class="thumb">' + (r.preview ? '<img src="' + r.preview + '" alt="이수증 미리보기">' : '<span class="muted small">미리보기 없음</span>') + '</div>' +
      '<div><label class="field"><span>제출할 연수</span><select class="input" data-course>' + opts + '</select></label>' +
      '<div class="grid2 mt">' + FIELDS.map(function (f) {
        const v = d[f[0]] === null || d[f[0]] === undefined ? '' : d[f[0]];
        const empty = v === '' && f[0] !== 'courseNo';
        return '<label class="field"><span>' + f[1] + '</span><input class="input' + (empty ? ' warn' : '') + '" type="' + f[2] + '" data-k="' + f[0] + '" value="' + esc(v) + '"' + (f[2] === 'number' ? ' min="0" step="0.5"' : '') + '></label>';
      }).join('') + '</div>' +
      '<div class="mt" data-warn>' + warnHtml + '</div>' +
      '<div class="row between"><span class="muted small" data-statemsg>' + stateMsg(ev) + '</span>' +
      '<button class="btn primary" data-submit="' + r.id + '"' + (r.phase === 'saving' ? ' disabled' : '') + '>' + (r.phase === 'saving' ? '제출 중…' : '제출하기') + '</button></div>' +
      '</div></div></div>';
  }).join('');
}

function warnBlock(r, ev) {
  return (r.note ? '<div class="notice warn">' + esc(r.note) + '</div>' : '') +
    (ev.warnings.length ? '<div class="notice warn">' + ev.warnings.map(esc).join('<br>') + '</div>'
      : '<div class="notice ok">확인 완료 — 바로 제출하면 돼요.</div>');
}
function stateMsg(ev) {
  return ev.state === 'auto' ? '제출하면 <b>자동 확인</b>으로 처리돼요.' : '제출하면 담당자가 <b>확인</b>해요.';
}
// 입력칸만 바뀌면 전체를 다시 그리지 않음(바로 제출 버튼을 눌러도 클릭이 사라지지 않게)
function refreshCard(r, card) {
  const ev = evaluate(r);
  card.querySelector('[data-warn]').innerHTML = warnBlock(r, ev);
  card.querySelector('[data-statemsg]').innerHTML = stateMsg(ev);
  card.querySelectorAll('input[data-k]').forEach(function (inp) {
    inp.classList.toggle('warn', inp.value === '' && inp.dataset.k !== 'courseNo');
  });
}

function findReview(el) {
  const card = el.closest('[data-rid]'); if (!card) return null;
  const id = Number(card.dataset.rid);
  return S.reviews.find(function (r) { return r.id === id; });
}
function onReviewInput(e) {
  const r = findReview(e.target); if (!r) return;
  const k = e.target.dataset.k;
  if (k) r.data[k] = k === 'hours' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value.trim();
}
function onReviewChange(e) {
  const r = findReview(e.target); if (!r) return;
  if (e.target.hasAttribute('data-course')) { r.courseId = e.target.value; renderReviews(); return; }
  refreshCard(r, e.target.closest('[data-rid]'));
}
function onReviewClick(e) {
  const rm = e.target.closest('[data-rm]');
  if (rm) { S.reviews = S.reviews.filter(function (r) { return r.id !== Number(rm.dataset.rm); }); renderReviews(); return; }
  const sb = e.target.closest('[data-submit]');
  if (sb) submit(S.reviews.find(function (r) { return r.id === Number(sb.dataset.submit); }));
}

async function submit(r) {
  if (!r || r.phase !== 'ready') return;
  const me = meObj(); const c = S.courses[r.courseId];
  if (!c) return toast('어느 연수의 이수증인지 골라 주세요.', 'err');
  if (!r.data.courseName) return toast('연수명을 입력해 주세요.', 'err');
  const st = S.status[r.courseId];
  if (st && st.state === 'approved') return toast('이미 승인된 연수예요. 바꾸려면 담당자에게 요청해 주세요.', 'err');
  if (st && st.state !== 'returned') {
    if (!(await confirmBox('이미 제출한 이수증이 있어요. 새 이수증으로 바꿀까요?', '바꾸기'))) return;
  }
  const ev = evaluate(r), d = r.data;
  const sub = {
    uid: S.user.uid, staffId: me.id, staffName: me.name, courseId: r.courseId,
    courseNo: String(d.courseNo || '').slice(0, 100), courseName: String(d.courseName).slice(0, 300),
    org: String(d.org || '').slice(0, 150), traineeName: String(d.traineeName || '').slice(0, 40),
    completedDate: String(d.completedDate || '').slice(0, 20), method: r.method || 'manual',
    fileName: String(r.fileName).slice(0, 300), fileSize: Math.round((r.fileSize || 0) / 1024), checks: ev.checks, // KB 단위(규칙 상한 100000)
    submittedAt: serverTimestamp()
  };
  if (d.hours !== null && d.hours !== undefined && d.hours !== '' && isFinite(Number(d.hours))) sub.hours = Number(d.hours);
  if (d.credits !== null && d.credits !== undefined && isFinite(Number(d.credits))) sub.credits = Number(d.credits);
  const u = {};
  u['submissions/' + S.sid + '/' + r.courseId + '/' + me.id] = sub;
  u['status/' + S.sid + '/' + r.courseId + '/' + me.id] = { uid: S.user.uid, state: ev.state, at: serverTimestamp() };
  r.phase = 'saving'; renderReviews();
  try {
    await update(ref(db), u);
    r.phase = 'done'; r.doneTitle = c.title; renderReviews();
    toast('제출했어요!', 'ok');
    setTimeout(function () { S.reviews = S.reviews.filter(function (x) { return x !== r; }); renderReviews(); }, 4000);
  } catch (err) {
    console.error(err);
    r.phase = 'ready'; renderReviews();
    toast(isDenied(err) ? '제출할 수 없어요. 다른 컴퓨터에서 이미 냈거나 마감된 연수예요. 담당자에게 반려를 요청해 주세요.' : '제출 실패: 네트워크를 확인하고 다시 눌러 주세요.', 'err');
  }
}

init();
