// js/meeting-teacher.js — 교직원 '교내연수 서명' 탭: 자료 열람(마지막 쪽까지) → 마우스 서명
import { db, ref, get, update, onValue, isDenied, serverTimestamp } from './fb.js';
import { esc, toast, store, todayStr, dday, ddayLabel, ddayClass, fmtDate, fmtTime, isTarget, confirmBox, inYear } from './util.js';

const SIG_W = 360, SIG_H = 140;

// opts: { sid, uid, getMe(): {id,name,category}|null, box: HTMLElement, onCount(n미서명) }
export function mountMeetings(opts) {
  const T = { meetings: {}, state: {}, stateOffs: {}, view: null, pages: null, seen: {}, unlocked: false, saving: false };
  const offMeet = onValue(ref(db, 'schools/' + opts.sid + '/meetings'), function (s) {
    T.meetings = s.val() || {}; syncState(); if (!T.view) renderList();
  });

  function mine() {
    const me = opts.getMe(); if (!me) return [];
    return Object.keys(T.meetings).map(function (id) { return Object.assign({ id: id }, T.meetings[id]); })
      .filter(function (m) { return !m.archived && m.ready !== false && isTarget(m, me) && (!m.year || inYear(me, m.year)); })
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  }
  function syncState() {
    const me = opts.getMe(); const want = {};
    if (me) mine().forEach(function (m) { want[m.id] = true; });
    Object.keys(T.stateOffs).forEach(function (mid) { if (!want[mid] || T.stateOffs[mid].me !== (me && me.id)) { T.stateOffs[mid].off(); delete T.stateOffs[mid]; delete T.state[mid]; } });
    Object.keys(want).forEach(function (mid) {
      if (T.stateOffs[mid]) return;
      const off = onValue(ref(db, 'signState/' + opts.sid + '/' + mid + '/' + me.id), function (s) {
        T.state[mid] = s.val(); if (!T.view) renderList(); else renderPanel(); count();
      }, function (e) { console.warn(e); });
      T.stateOffs[mid] = { off: off, me: me.id };
    });
    count();
  }
  function count() {
    const n = mine().filter(function (m) { return m.open !== false && !T.state[m.id]; }).length;
    if (opts.onCount) opts.onCount(n);
  }
  function whenText(m) { return (m.date ? m.date.replace(/-/g, '. ') + '.' : '') + (m.time ? ' ' + m.time : ''); }

  // ── 목록 ──
  function renderList() {
    const list = mine();
    if (!list.length) { opts.box.innerHTML = '<div class="card empty"><b>서명할 교내연수가 없어요</b>담당자 선생님이 연수자료를 올리면 여기에 보여요.</div>'; return; }
    opts.box.innerHTML = '<div class="course-list">' + list.map(function (m) {
      const st = T.state[m.id], d = dday(m.deadline);
      const mineSig = st && st.uid === opts.uid;
      let action;
      if (st && !mineSig) action = '<span class="muted small">다른 컴퓨터에서 서명함</span>';
      else if (m.open === false) action = st ? '<button class="btn sm" data-open="' + esc(m.id) + '">자료 보기</button>' : '<span class="muted small">서명 마감</span>';
      else action = '<button class="btn ' + (st ? 'sm' : 'primary sm') + '" data-open="' + esc(m.id) + '">' + (st ? '자료 다시 보기' : '자료 보고 서명하기') + '</button>';
      return '<div class="course-card' + (st ? ' done' : '') + '">' +
        '<div class="row"><span class="badge req">교내연수</span>' + (m.deadline ? '<span class="dday ' + ddayClass(d) + '">' + ddayLabel(d) + '</span>' : '') + '</div>' +
        '<div class="title">' + esc(m.title) + '</div>' +
        '<div class="meta"><span>' + esc(whenText(m) || '') + '</span>' + (m.place ? '<span>' + esc(m.place) + '</span>' : '') +
        (m.instructor ? '<span>강사 ' + esc(m.instructor) + '</span>' : '') + '<span>자료 ' + esc(m.pageCount || 0) + '쪽</span></div>' +
        (m.note ? '<div class="note">' + esc(m.note) + '</div>' : '') +
        '<div class="foot"><span>' + (st ? '<span class="badge st-approved">서명 완료</span> <span class="muted small">' + fmtTime(st.at) + '</span>' : '<span class="badge st-none">미서명</span>') + '</span>' + action + '</div></div>';
    }).join('') + '</div>';
  }

  opts.box.addEventListener('click', function (e) {
    const o = e.target.closest('[data-open]'); if (o) { openViewer(o.dataset.open); return; }
    if (e.target.closest('[data-back]')) { closeViewer(); return; }
    if (e.target.closest('[data-clear]')) { clearPad(); return; }
    if (e.target.closest('[data-load]')) { loadSaved(); return; }
    if (e.target.closest('[data-sign]')) { submit(); return; }
    if (e.target.closest('[data-top]')) { const p = opts.box.querySelector('.pages'); if (p) p.scrollTop = 0; }
  });

  // ── 자료 보기 ──
  let observer = null, pad = null;
  async function openViewer(mid) {
    const m = T.meetings[mid]; if (!m) return;
    T.view = mid; T.pages = null; T.seen = {}; T.unlocked = false;
    opts.box.innerHTML = '<div class="row between mb"><button class="btn ghost" data-back>← 목록으로</button><b>' + esc(m.title) + '</b><span></span></div>' +
      '<div class="loading"><div class="spinner"></div>연수자료를 불러오는 중…</div>';
    try {
      const snap = await get(ref(db, 'meetingPages/' + opts.sid + '/' + mid));
      const v = snap.val() || {};
      T.pages = Array.isArray(v) ? v.filter(Boolean) : Object.keys(v).sort(function (a, b) { return a - b; }).map(function (k) { return v[k]; });
    } catch (e) { console.error(e); toast('자료를 불러오지 못했어요.', 'err'); closeViewer(); return; }
    if (T.view !== mid) return;
    if (!T.pages.length) { toast('자료가 아직 없어요.', 'err'); closeViewer(); return; }
    const st = T.state[mid];
    if (st && st.uid === opts.uid) { T.pages.forEach(function (_, i) { T.seen[i] = true; }); T.unlocked = true; }
    opts.box.innerHTML = '<div class="row between mb"><button class="btn ghost" data-back>← 목록으로</button>' +
      '<div style="text-align:center"><b>' + esc(m.title) + '</b><div class="muted small">' + esc(whenText(m)) + (m.place ? ' · ' + esc(m.place) : '') + '</div></div>' +
      '<button class="btn ghost" data-top>맨 위로</button></div>' +
      '<div class="viewer"><div class="pages">' + T.pages.map(function (src, i) {
        return '<img src="' + src + '" data-pg="' + i + '" alt="' + (i + 1) + '쪽"><div class="pg-label">' + (i + 1) + ' / ' + T.pages.length + '</div>';
      }).join('') + '</div><div class="card sign-panel" data-panel></div></div>';
    renderPanel(true);
    // 그림이 다 그려진 뒤에 감시 시작(높이 0일 때 모든 쪽이 '보임'으로 잡히는 것 방지)
    const imgs = Array.from(opts.box.querySelectorAll('[data-pg]'));
    await Promise.all(imgs.map(function (im) { return im.decode ? im.decode().catch(function () {}) : 0; }));
    if (T.view !== mid) return;
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) T.seen[en.target.dataset.pg] = true; });
      if (T.seen[T.pages.length - 1] && !T.unlocked) { T.unlocked = true; toast('자료를 끝까지 봤어요. 이제 서명할 수 있어요.', 'ok'); }
      renderPanel();
    }, { root: opts.box.querySelector('.pages'), threshold: 0.35 });
    imgs.forEach(function (im) { if (im.naturalHeight) observer.observe(im); else T.seen[im.dataset.pg] = true; });
  }

  function closeViewer() {
    if (observer) { observer.disconnect(); observer = null; }
    T.view = null; T.pages = null; pad = null; renderList();
  }

  function renderPanel(force) {
    const panel = opts.box.querySelector('[data-panel]'); if (!panel || !T.pages) return;
    const m = T.meetings[T.view] || {}, me = opts.getMe() || {};
    const seenN = Object.keys(T.seen).length, total = T.pages.length;
    const st = T.state[T.view], otherPc = st && st.uid !== opts.uid;
    const closed = m.open === false;
    // 진행 표시만 바꾸면 되는 경우 서명 패드는 그대로 둠
    const prog = panel.querySelector('[data-prog]');
    if (prog && !force && panel.dataset.unlocked === String(T.unlocked) && panel.dataset.st === String(!!st)) {
      prog.innerHTML = progHtml(seenN, total); return;
    }
    panel.dataset.unlocked = String(T.unlocked); panel.dataset.st = String(!!st);
    const saved = store.get('sig:' + opts.sid + ':' + me.id);
    panel.innerHTML = '<h3>' + esc(me.name || '') + ' 선생님 서명</h3>' +
      '<div data-prog>' + progHtml(seenN, total) + '</div>' +
      (otherPc ? '<div class="notice warn mt">다른 컴퓨터에서 이미 서명했어요. 다시 하려면 담당자에게 서명 삭제를 요청해 주세요.</div>' :
        closed ? '<div class="notice warn mt">서명 받기가 마감됐어요.' + (st ? ' (서명 완료)' : '') + '</div>' :
          '<canvas class="sig-pad mt' + (T.unlocked ? '' : ' locked') + '" data-pad></canvas>' +
          '<div class="row between mt-s"><span class="muted small">' + (T.unlocked ? '마우스로 서명해 주세요.' : '자료를 마지막 쪽까지 보면 서명칸이 열려요.') + '</span>' +
          '<span><button class="btn sm ghost" data-clear>지우기</button>' + (saved ? ' <button class="btn sm ghost" data-load>저장된 서명</button>' : '') + '</span></div>' +
          '<label class="check mt-s small"><input type="checkbox" data-remember' + (saved ? ' checked' : '') + '>이 컴퓨터에 서명 기억하기</label>' +
          (st ? '<div class="notice ok mt">' + fmtTime(st.at) + '에 서명했어요. 다시 서명하면 바뀌어요.</div>' : '') +
          '<button class="btn primary mt" style="width:100%;justify-content:center;height:44px" data-sign' + (T.unlocked ? '' : ' disabled') + '>' + (st ? '서명 다시 제출' : '서명 제출') + '</button>');
    const c = panel.querySelector('[data-pad]');
    if (c) setupPad(c);
  }
  function progHtml(n, total) {
    const pct = T.unlocked ? 100 : Math.round(n / total * 100);
    return '<div class="read-progress"><i style="width:' + pct + '%"></i></div><div class="muted small">' +
      (T.unlocked ? '자료 확인 완료 (' + total + '쪽)' : n + ' / ' + total + '쪽 봤어요') + '</div>';
  }

  // ── 서명 패드 ──
  function setupPad(c) {
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * dpr); c.height = Math.round(rect.height * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 2.6; g.strokeStyle = '#111';
    pad = { c: c, g: g, ink: false, drawing: false, last: null };
    const pos = function (e) { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', function (e) {
      if (!T.unlocked) { toast('자료를 마지막 쪽까지 먼저 봐 주세요.', 'err'); return; }
      c.setPointerCapture(e.pointerId); pad.drawing = true; pad.last = pos(e);
      g.beginPath(); g.arc(pad.last.x, pad.last.y, 1.2, 0, Math.PI * 2); g.fillStyle = '#111'; g.fill(); pad.ink = true;
    });
    c.addEventListener('pointermove', function (e) {
      if (!pad.drawing) return;
      const p = pos(e); g.beginPath(); g.moveTo(pad.last.x, pad.last.y); g.lineTo(p.x, p.y); g.stroke(); pad.last = p; pad.ink = true;
    });
    const end = function () { pad.drawing = false; };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('pointerleave', end);
  }
  function clearPad() {
    if (!pad) return;
    pad.g.save(); pad.g.setTransform(1, 0, 0, 1, 0, 0); pad.g.clearRect(0, 0, pad.c.width, pad.c.height); pad.g.restore(); pad.ink = false;
  }
  function loadSaved() {
    if (!pad || !T.unlocked) return toast('자료를 마지막 쪽까지 먼저 봐 주세요.', 'err');
    const me = opts.getMe(); const saved = store.get('sig:' + opts.sid + ':' + me.id); if (!saved) return;
    const im = new Image();
    im.onload = function () {
      clearPad();
      const r = pad.c.getBoundingClientRect();
      const s = Math.min((r.width - 20) / im.width, (r.height - 20) / im.height, 1.4);
      pad.g.drawImage(im, (r.width - im.width * s) / 2, (r.height - im.height * s) / 2, im.width * s, im.height * s);
      pad.ink = true;
    };
    im.src = saved;
  }
  // 여백 자르고 줄인 PNG
  function exportSig() {
    const c = pad.c, g = c.getContext('2d');
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const pad8 = 8; x0 = Math.max(0, x0 - pad8); y0 = Math.max(0, y0 - pad8); x1 = Math.min(c.width - 1, x1 + pad8); y1 = Math.min(c.height - 1, y1 + pad8);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < 20 || h < 10) return 'small';
    const s = Math.min(1, SIG_W / w, SIG_H / h);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(w * s)); out.height = Math.max(1, Math.round(h * s));
    out.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  async function submit() {
    if (T.saving || !pad) return;
    const me = opts.getMe(), mid = T.view, m = T.meetings[mid];
    if (!T.unlocked) return toast('자료를 마지막 쪽까지 먼저 봐 주세요.', 'err');
    if (!pad.ink) return toast('서명칸에 서명해 주세요.', 'err');
    const sig = exportSig();
    if (!sig || sig === 'small') return toast('서명이 너무 작아요. 크게 다시 써 주세요.', 'err');
    if (m.deadline && todayStr() > m.deadline && !(await confirmBox('서명 마감일(' + fmtDate(m.deadline) + ')이 지났어요. 그래도 서명할까요?', '서명'))) return;
    const remember = opts.box.querySelector('[data-remember]');
    if (remember && remember.checked) store.set('sig:' + opts.sid + ':' + me.id, sig); else store.del('sig:' + opts.sid + ':' + me.id);
    const u = {};
    u['signs/' + opts.sid + '/' + mid + '/' + me.id] = { uid: opts.uid, staffName: me.name, sig: sig, signedAt: serverTimestamp(), viewedAll: true, pages: T.pages.length };
    u['signState/' + opts.sid + '/' + mid + '/' + me.id] = { uid: opts.uid, at: serverTimestamp() };
    T.saving = true;
    const btn = opts.box.querySelector('[data-sign]'); if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
    try {
      await update(ref(db), u);
      toast('서명했어요. 고맙습니다!', 'ok');
      closeViewer();
    } catch (err) {
      console.error(err);
      toast(isDenied(err) ? '서명할 수 없어요. 서명이 마감됐거나 다른 컴퓨터에서 이미 서명했어요.' : '저장 실패: 네트워크를 확인해 주세요.', 'err');
      if (btn) { btn.disabled = false; btn.textContent = '서명 제출'; }
    } finally { T.saving = false; }
  }

  return {
    refresh: function () { syncState(); if (!T.view) renderList(); },
    destroy: function () {
      offMeet(); Object.keys(T.stateOffs).forEach(function (k) { T.stateOffs[k].off(); });
      if (observer) observer.disconnect();
    }
  };
}
