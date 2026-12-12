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

export function sortStaff(list, cats) {
  return list.slice().sort(function (a, b) {
    const ca = cats.indexOf(a.category), cb = cats.indexOf(b.category);
    const ia = ca < 0 ? 99 : ca, ib = cb < 0 ? 99 : cb;
    if (ia !== ib) return ia - ib;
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
