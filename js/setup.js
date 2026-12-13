// js/setup.js — 학교 처음 만들기 (다른 학교 선생님도 이 페이지로 시작)
import { configReady, db, ref, set, push, ensureAuth, serverTimestamp } from './fb.js';
import { $, esc, toast, store, copyText } from './util.js';
import { STAFF_CATEGORIES } from './config.js';

const app = $('#app');

function linkFor(page, sid) { return new URL(page + '?s=' + encodeURIComponent(sid), location.href).href; }

function renderForm() {
  const last = store.get('lastAdminSid');
  app.className = 'wrap narrow';
  app.innerHTML = '<div class="card"><h2>우리 학교 이수증 모음함 만들기</h2>' +
    '<p class="muted small">학교를 하나 만들면 담당자 화면과 교직원 제출 링크가 생겨요. 1분이면 끝나요.</p>' +
    (last ? '<div class="notice info mt">이 컴퓨터에서 만든 학교가 있어요. <a href="admin.html?s=' + encodeURIComponent(last) + '">담당자 화면으로 가기</a></div>' : '') +
    '<div class="form mt" style="display:grid;gap:14px">' +
    '<label class="field"><span>학교 이름</span><input id="name" class="input" maxlength="60" placeholder="예: 한려초등학교"></label>' +
    '<div class="grid2"><label class="field"><span>관리자 코드 (4자 이상)</span><input id="code1" class="input" type="password" maxlength="40"></label>' +
    '<label class="field"><span>한 번 더</span><input id="code2" class="input" type="password" maxlength="40"></label></div>' +
    '<p class="muted small" style="margin:0">관리자 코드는 담당자 화면에 들어갈 때 써요. 다른 담당자와 나눠 쓸 수 있고, 나중에 바꿀 수 있어요. 잊으면 되찾을 수 없으니 잘 적어 두세요.</p>' +
    '<label class="field"><span>내 이름 (선택 · 교직원 명단에 먼저 넣어 둘게요)</span><input id="me" class="input" maxlength="30" placeholder="예: 박광호"></label>' +
    '</div><button id="create" class="btn primary mt" style="width:100%;height:44px">학교 만들기</button></div>';
  $('#create').onclick = create;
  $('#name').focus();
}

async function create() {
  const name = $('#name').value.trim(), a = $('#code1').value.trim(), b = $('#code2').value.trim(), me = $('#me').value.trim();
  if (!name) return toast('학교 이름을 입력해 주세요.', 'err');
  if (a.length < 4) return toast('관리자 코드는 4자 이상이에요.', 'err');
  if (a !== b) return toast('두 코드가 달라요.', 'err');
  const btn = $('#create'); btn.disabled = true; btn.textContent = '만드는 중…';
  try {
    const user = await ensureAuth();
    const sid = push(ref(db, 'schools')).key;
    // 순서 중요: info(owner) → 비밀 코드 → 내 관리자 등록 → 설정·명단
    await set(ref(db, 'schools/' + sid + '/info'), { name: name, owner: user.uid, createdAt: serverTimestamp() });
    await set(ref(db, 'schoolSecrets/' + sid + '/adminCode'), a);
    await set(ref(db, 'schools/' + sid + '/admins/' + user.uid), a);
    await set(ref(db, 'schools/' + sid + '/settings'), { aiEnabled: true });
    try { await set(ref(db, 'schoolList/' + sid), { name: name, at: Date.now() }); } catch (e) { console.warn('학교 목록', e); }   // 담당자 화면 첫 목록
    if (me) await set(push(ref(db, 'schools/' + sid + '/staff')), { name: me, category: STAFF_CATEGORIES[0], order: Date.now() });
    store.set('lastAdminSid', sid);
    renderDone(sid, name);
  } catch (e) {
    console.error(e);
    btn.disabled = false; btn.textContent = '학교 만들기';
    toast('만들지 못했어요. Firebase 설정(익명 로그인·보안 규칙)을 확인해 주세요.', 'err');
  }
}

function renderDone(sid, name) {
  const admin = linkFor('admin.html', sid), teacher = linkFor('index.html', sid);
  app.innerHTML = '<div class="card"><h2>' + esc(name) + ' 준비 완료!</h2>' +
    '<p class="muted small">두 링크를 꼭 보관해 주세요(즐겨찾기 추천).</p><dl class="kv mt">' +
    '<dt>담당자 화면</dt><dd><div class="row"><div class="code grow">' + esc(admin) + '</div><button class="btn sm" data-c="' + esc(admin) + '">복사</button></div></dd>' +
    '<dt>교직원 제출</dt><dd><div class="row mt-s"><div class="code grow">' + esc(teacher) + '</div><button class="btn sm" data-c="' + esc(teacher) + '">복사</button></div></dd></dl>' +
    '<div class="notice info mt">다음 순서: ① 교직원 명단 등록 → ② 연수 만들기(필수 여부·담당자·마감일) → ③ 교직원 제출 링크를 메신저로 보내기</div>' +
    '<a class="btn primary mt" href="' + esc(admin) + '" style="width:100%;justify-content:center;text-decoration:none">담당자 화면으로 가기</a></div>';
  app.onclick = function (e) {
    const b = e.target.closest('[data-c]'); if (b) copyText(b.dataset.c).then(function () { toast('복사했어요.', 'ok'); });
  };
}

if (!configReady) {
  app.innerHTML = '<div class="card center-box"><h2>설정이 아직 안 됐어요</h2><p class="muted"><code>js/config.js</code>에 Firebase 설정값을 넣어 주세요.</p></div>';
} else renderForm();
