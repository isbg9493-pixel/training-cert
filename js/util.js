// js/util.js — 공통 도우미
export const $ = function (s, el) { return (el || document).querySelector(s); };
export const $$ = function (s, el) { return Array.from((el || document).querySelectorAll(s)); };

export function esc(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

export function getParam(k) { return new URLSearchParams(location.search).get(k); }

export const store = {
  get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } },
  del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* 무시 */ } }
};

let toastTimer = null;
export function toast(msg, type) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.className = 'show ' + (type || 'info');
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.className = ''; }, 3200);
}

export function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function schoolYear() {
  const d = new Date();
  return d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear();
}
export function dday(deadline) {
  if (!deadline) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const d = new Date(deadline + 'T00:00:00');
  if (isNaN(d)) return null;
  return Math.round((d - t) / 86400000);
}
export function ddayLabel(n) {
  if (n === null) return '마감 없음';
  if (n > 0) return 'D-' + n;
  if (n === 0) return 'D-day';
  return '마감 ' + (-n) + '일 지남';
}
export function ddayClass(n) {
  if (n === null) return '';
  if (n < 0) return 'over';
  if (n <= 3) return 'soon';
  return '';
}
export function fmtDate(s) {
  if (!s) return '';
  const p = String(s).split('-');
  return p.length === 3 ? Number(p[1]) + '/' + Number(p[2]) : s;
}
export function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

export function normName(s) { return String(s || '').replace(/\s/g, ''); }
export function normTitle(s) {
  return String(s || '').toLowerCase()
    .replace(/20\d{2}\s*(학년도|년도|년)?/g, '')
    .replace(/\((원격|집합|온라인|오프라인)\)/g, '')
    .replace(/[\s·\-_,.()\[\]「」『』"'“”‘’<>:]/g, '');
}
function bigrams(s) {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}
export function dice(a, b) {
  a = normTitle(a); b = normTitle(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return 0.9;
  const A = bigrams(a), B = bigrams(b);
  if (!A.length || !B.length) return 0;
  const pool = B.slice(); let hit = 0;
  A.forEach(function (g) { const i = pool.indexOf(g); if (i >= 0) { hit++; pool.splice(i, 1); } });
  return (2 * hit) / (A.length + B.length);
}
// 이수증 연수명과 학교 연수 설정의 일치 점수 (0~1)
export function courseScore(certTitle, course) {
  if (!certTitle || !course) return 0;
  let s = dice(certTitle, course.title);
  const kw = String(course.keywords || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean);
  const nt = normTitle(certTitle);
  kw.forEach(function (k) { if (nt.indexOf(normTitle(k)) >= 0) s = Math.max(s, 0.95); });
  return Math.round(s * 100) / 100;
}
export const TITLE_OK = 0.35;

export function isTarget(course, staff) {
  if (!course || !staff) return false;
  const t = course.targetType || 'all';
  if (t === 'all') return true;
  if (t === 'category') return !!(course.targetCategories && course.targetCategories[staff.category || '기타']);
  if (t === 'custom') return !!(course.targetStaff && course.targetStaff[staff.id]);
  return true;
}

// 정렬: 연번(order) 순서 → 없으면 구분·직책·이름
export function sortStaff(list, cats) {
  return list.slice().sort(function (a, b) {
    const oa = typeof a.order === 'number' && a.order < 100000 ? a.order : null;
    const ob = typeof b.order === 'number' && b.order < 100000 ? b.order : null;
    if (oa !== null && ob !== null && oa !== ob) return oa - ob;
    if (oa !== null && ob === null) return -1;
    if (oa === null && ob !== null) return 1;
    const ca = cats.indexOf(a.category), cb = cats.indexOf(b.category);
    const ia = ca < 0 ? 99 : ca, ib = cb < 0 ? 99 : cb;
    if (ia !== ib) return ia - ib;
    const ra = rank(a.position), rb = rank(b.position);
    if (ra !== rb) return ra - rb;
    if ((a.order || 0) !== (b.order || 0)) return (a.order || 0) - (b.order || 0);
    return String(a.name).localeCompare(String(b.name), 'ko');
  });
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove(); return ok;
  }
}

export const STATE_LABEL = { none: '미제출', auto: '자동 확인', check: '확인 필요', approved: '승인', returned: '반려' };

export function stateBadge(state) {
  const s = state || 'none';
  return '<span class="badge st-' + s + '">' + STATE_LABEL[s] + '</span>';
}

// <dialog> 확인창 (alert/confirm 대신)
export function confirmBox(msg, okText, danger) {
  return new Promise(function (resolve) {
    const d = document.createElement('dialog');
    d.className = 'dlg small';
    d.innerHTML = '<p class="dlg-msg">' + esc(msg).replace(/\n/g, '<br>') + '</p>' +
      '<div class="dlg-actions"><button class="btn ghost" data-v="0">취소</button>' +
      '<button class="btn ' + (danger ? 'danger' : 'primary') + '" data-v="1">' + esc(okText || '확인') + '</button></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      d.close(); d.remove(); resolve(b.dataset.v === '1');
    });
    d.addEventListener('cancel', function () { d.remove(); resolve(false); });
    d.showModal();
  });
}
export function promptBox(msg, placeholder, okText) {
  return new Promise(function (resolve) {
    const d = document.createElement('dialog');
    d.className = 'dlg small';
    d.innerHTML = '<p class="dlg-msg">' + esc(msg) + '</p><input class="input" type="text" maxlength="200" placeholder="' + esc(placeholder || '') + '">' +
      '<div class="dlg-actions"><button class="btn ghost" data-v="0">취소</button><button class="btn primary" data-v="1">' + esc(okText || '확인') + '</button></div>';
    document.body.appendChild(d);
    const inp = d.querySelector('input');
    function done(v) { d.close(); d.remove(); resolve(v); }
    d.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-v]'); if (!b) return;
      done(b.dataset.v === '1' ? inp.value.trim() : null);
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) done(inp.value.trim()); });
    d.addEventListener('cancel', function () { d.remove(); resolve(null); });
    d.showModal(); inp.focus();
  });
}

// ── 직책 ──
export function staffLabel(s) { return s ? ((s.position ? s.position + ' ' : '') + (s.name || '')) : ''; }

// 직책으로 구분 추측 (없으면 '')
export function guessCategory(position) {
  const p = String(position || '').replace(/\s/g, '');
  if (!p) return '';
  if (/(지킴이|지원|봉사|참여자|자원)/.test(p)) return '교육활동참여자';
  if (/(강사|원어민)/.test(p)) return '계약제교직원';
  if (/(행정|주무관|조리|실무|사서|복지사|상담사|돌봄|당직|사무|시설|청소|미화|운전)/.test(p)) return '직원';
  if (/(교사|교장|교감|담임|부장|전담|특수|보건|영양|수석)/.test(p) || /^\d{1,2}(반)?$/.test(p) || /^\d-?\d/.test(p)) return '교원';
  return '';
}

// 명단 한 줄 → {name, position, category, no}
// "교감 김철수" / "교감, 김철수" / "교감\t김철수\t교원" / "김철수, 교원" / "김철수"
// 학교 현황 엑셀 줄 그대로("1\t교장\t김명희\tO\t...\t교원\t...")도 됨: 맨 앞 연번은 순서로, 구분은 뒤쪽 칸에서 찾음
export function parseStaffLine(line, cats) {
  let parts = String(line).split(/\t|,/).map(function (p) { return p.trim(); });
  let no = null;
  if (parts.length >= 3 && /^\d{1,3}$/.test(parts[0])) { no = Number(parts[0]); parts = parts.slice(1); }
  const filled = parts.filter(Boolean);
  if (!filled.length) return null;
  let name = '', position = '', category = '';
  const splitSpace = function (t) {
    const tok = t.split(/\s+/).filter(Boolean);
    return tok.length === 1 ? { name: tok[0], position: '' } : { name: tok[tok.length - 1], position: tok.slice(0, -1).join(' ') };
  };
  if (filled.length === 1) { const r = splitSpace(filled[0]); name = r.name; position = r.position; }
  else if (filled.length === 2 && cats.indexOf(filled[1]) >= 0) { const r = splitSpace(filled[0]); name = r.name; position = r.position; category = filled[1]; }
  else {
    position = parts[0] || ''; name = parts[1] || '';
    const found = parts.slice(2).filter(function (p) { return cats.indexOf(p) >= 0; });
    category = found[0] || '';
    if (!name) { const r = splitSpace(position); name = r.name; position = r.position; }
  }
  if (!name || /^\d+$/.test(name)) return null;
  return { name: name.slice(0, 30), position: position.slice(0, 30), category: (category || guessCategory(position)).slice(0, 20), no: no };
}

// 학년도 명단에 들어 있는지 (years가 없는 예전 데이터는 모든 학년도에 포함)
export function inYear(s, year) { return !s.years || !!s.years[year]; }

function rank(p) {
  p = String(p || '');
  if (/^교장/.test(p)) return 0;
  if (/^교감/.test(p)) return 1;
  if (/행정실장/.test(p)) return 2;
  if (/부장|수석/.test(p)) return 3;
  return 5;
}

// ── 학교 찾기 (주소에 ?s= 가 없을 때) ──
// 기기를 바꾸면 이 기기에 학교 기억이 없어서 '학교가 없어요'만 보였다 → 학교를 새로 만드는 일이 생기지 않게,
// 받은 링크(또는 학교 ID)를 붙여 넣어 들어가게 한다. 학교 기록은 기기가 아니라 Firebase 에 있다.
export function schoolIdFrom(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  const m = t.match(/[?&]s=([^&#\s]+)/);
  const id = m ? decodeURIComponent(m[1]) : t;
  return /^[A-Za-z0-9_-]{3,64}$/.test(id) ? id : '';
}
export function findSchoolBox(title, lead, page, withSetup) {
  return '<div class="card center-box"><h2>' + esc(title) + '</h2><p class="muted">' + lead + '</p>' +
    '<label class="field mt"><span>받은 링크 또는 학교 ID</span><input id="findS" class="input" autocomplete="off" placeholder="https://…/' + page + '?s=… 를 붙여 넣기"></label>' +
    '<button id="findGo" class="btn primary mt" style="width:100%">들어가기</button>' +
    (withSetup ? '<p class="muted small mt">학교를 처음 쓰는 경우에만 <a href="setup.html">학교 만들기</a>를 해 주세요. 이미 만든 학교라면 새로 만들지 말고 위에 링크를 넣어 주세요.</p>' : '') +
    '</div>';
}
export function bindFindSchool(page) {
  const go = function () {
    const id = schoolIdFrom($('#findS').value);
    if (!id) return toast('링크나 학교 ID를 확인해 주세요.', 'err');
    location.href = page + '?s=' + encodeURIComponent(id);
  };
  $('#findGo').onclick = go;
  $('#findS').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) go(); });
}
