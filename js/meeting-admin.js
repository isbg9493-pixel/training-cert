// js/meeting-admin.js — 담당자 '교내연수' 탭: 연수 만들기(PDF→쪽 그림), 서명 현황, 등록부 출력
import { db, ref, set, update, push, onValue, serverTimestamp } from './fb.js';
import { pdfToPageImages, MAX_PAGES } from './pdfpages.js';
import { printRegister, registerTitle, registerDate } from './register.js';
import { downloadHwpx } from './hwpx.js';
import { esc, toast, todayStr, schoolYear, dday, ddayLabel, ddayClass, fmtDate, fmtTime, isTarget, copyText, confirmBox, staffLabel } from './util.js';

// ctx: { S, sid(), uid(), schedule(), staffList(), categories(), link(page), errToast(e) }
export function meetingAdmin(ctx) {
  const M = { meetings: {}, signs: {}, current: null, filter: 'all', busy: false };

  function subscribe(offs, lost) {
    const sid = ctx.sid();
    offs.push(onValue(ref(db, 'schools/' + sid + '/meetings'), function (s) { M.meetings = s.val() || {}; ctx.schedule(); }, lost));
    offs.push(onValue(ref(db, 'signs/' + sid), function (s) { M.signs = s.val() || {}; ctx.schedule(); }, lost));
  }

  function list(withArchived) {
    return Object.keys(M.meetings).map(function (id) { return Object.assign({ id: id }, M.meetings[id]); })
      .filter(function (m) { return withArchived || !m.archived; })
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  }
  function targets(m) { return ctx.staffList(m.year || schoolYear()).filter(function (s) { return isTarget(m, s); }); }
  function sign(mid, staffId) { return (M.signs[mid] && M.signs[mid][staffId]) || null; }
  function whenText(m) { return (m.date ? m.date.replace(/-/g, '. ') + '.' : '') + (m.time ? ' ' + m.time : ''); }
  function targetLabel(m) {
    if (m.targetType === 'category') return Object.keys(m.targetCategories || {}).join('·') || '없음';
    if (m.targetType === 'custom') return '직접 선택 ' + Object.keys(m.targetStaff || {}).length + '명';
    return '전체';
  }

  // ── 그리기 ──
  function render() {
    if (!Object.keys(ctx.S.staff).length) return '<div class="card empty"><b>먼저 교직원 명단을 등록해 주세요</b></div>';
    const all = list(true);
    const shown = all.filter(function (m) { return !m.archived; });
    let html = '<div class="row between mb"><span class="muted small">교내연수 자료를 올리면 교직원이 끝까지 읽고 마우스로 서명해요. 서명등록부는 인쇄(PDF)나 한글 파일로 뽑아요.</span>' +
      '<button class="btn primary" data-mact="new">+ 새 교내연수</button></div>';
    if (!all.length) return html + '<div class="card empty"><b>교내연수가 없어요</b>「+ 새 교내연수」를 눌러 자료 PDF를 올려 주세요.</div>';
    if (!M.current || !M.meetings[M.current]) M.current = (shown[0] || all[0]).id;
    html += '<div class="chips mb">' + all.map(function (m) {
      const t = targets(m), n = t.filter(function (s) { return sign(m.id, s.id); }).length;
      return '<button class="chip' + (m.id === M.current ? ' on' : '') + '" data-mact="pick" data-id="' + esc(m.id) + '">' +
        (m.archived ? '(보관) ' : '') + esc(m.title.length > 20 ? m.title.slice(0, 20) + '…' : m.title) + ' <span class="cnt">' + n + '/' + t.length + '</span></button>';
    }).join('') + '</div>';
    return html + renderDetail(Object.assign({ id: M.current }, M.meetings[M.current]));
  }

  function renderDetail(m) {
    const t = targets(m);
    const signed = t.filter(function (s) { return sign(m.id, s.id); });
    const pct = t.length ? Math.round(signed.length / t.length * 100) : 0;
    const d = dday(m.deadline);
    let html = '<div class="card"><div class="row between"><div>' +
      '<div class="row">' + (m.ready === false ? '<span class="badge st-check">자료 올리는 중</span>' : m.open === false ? '<span class="badge closed">서명 닫힘</span>' : '<span class="badge st-auto">서명 받는 중</span>') +
      (m.deadline ? '<span class="dday ' + ddayClass(d) + '">' + ddayLabel(d) + '</span>' : '') + '</div>' +
      '<h2 class="mt-s">' + esc(m.title) + '</h2>' +
      '<div class="muted small">' + esc(whenText(m) || '일시 미정') + (m.place ? ' · ' + esc(m.place) : '') + (m.instructor ? ' · 강사 ' + esc(m.instructor) : '') +
      ' · 자료 ' + esc(m.pageCount || 0) + '쪽 · 대상 ' + esc(targetLabel(m)) + '</div></div>' +
      '<div class="row"><button class="btn" data-mact="copyMissing">미서명 명단 복사</button>' +
      '<button class="btn primary" data-mact="print">등록부 인쇄·PDF</button>' +
      '<button class="btn" data-mact="hwpx">한글(hwpx)</button>' +
      '<button class="btn ghost" data-mact="edit">설정</button></div></div>' +
      '<div class="progress mt"><i style="width:' + pct + '%"></i></div></div>';
    html += '<div class="stats mt" style="grid-template-columns:repeat(4,1fr)">' +
      '<div class="stat"><b>' + t.length + '</b><span>대상</span></div>' +
      '<div class="stat green"><b>' + signed.length + '</b><span>서명 (' + pct + '%)</span></div>' +
      '<div class="stat red"><b>' + (t.length - signed.length) + '</b><span>미서명</span></div>' +
      '<div class="stat"><b class="dday ' + ddayClass(d) + '" style="font-size:22px">' + (m.deadline ? ddayLabel(d) : '-') + '</b><span>서명 마감 ' + esc(fmtDate(m.deadline) || '없음') + '</span></div></div>';
    const f = [['all', '전체', t.length], ['none', '미서명', t.length - signed.length], ['done', '서명', signed.length]];
    html += '<div class="row between mt mb"><div class="chips">' + f.map(function (x) {
      return '<button class="chip' + (M.filter === x[0] ? ' on' : '') + '" data-mact="filter" data-v="' + x[0] + '">' + x[1] + ' <span class="cnt">' + x[2] + '</span></button>';
    }).join('') + '</div><div class="row">' +
      '<button class="btn sm ghost" data-mact="toggleOpen">' + (m.open === false ? '서명 다시 받기' : '서명 받기 닫기') + '</button>' +
      '<button class="btn sm ghost" data-mact="archive">' + (m.archived ? '보관 해제' : '보관') + '</button>' +
      '<button class="btn sm ghost text-red" data-mact="delete">삭제</button></div></div>';
    const rows = t.filter(function (s) {
      const sg = sign(m.id, s.id);
      return M.filter === 'all' || (M.filter === 'done' ? sg : !sg);
    });
    html += '<div class="table-wrap"><table class="tbl"><thead><tr><th style="width:50px">#</th><th>이름</th><th>상태</th><th>서명</th><th>서명 시각</th><th></th></tr></thead><tbody>';
    if (!rows.length) html += '<tr><td colspan="6" class="muted" style="text-align:center;padding:30px">해당하는 교직원이 없어요.</td></tr>';
    rows.forEach(function (s, i) {
      const sg = sign(m.id, s.id);
      html += '<tr><td class="muted">' + (i + 1) + '</td><td class="nowrap"><b>' + esc(s.name) + '</b> <span class="muted small">' + esc(s.position || s.category || '') + '</span></td>' +
        '<td>' + (sg ? '<span class="badge st-approved">서명</span>' : '<span class="badge st-none">미서명</span>') + '</td>' +
        '<td>' + (sg ? '<img class="sig-img" src="' + esc(sg.sig) + '" alt="서명">' : '') + '</td>' +
        '<td class="nowrap small">' + (sg ? fmtTime(sg.signedAt) : '') + '</td>' +
        '<td class="actions">' + (sg ? '<button class="btn sm ghost text-red" data-mact="delSign" data-s="' + esc(s.id) + '">서명 삭제</button>' : '') + '</td></tr>';
    });
    return html + '</tbody></table></div>';
  }

  // ── 클릭 ──
  function onClick(e) {
    const b = e.target.closest('[data-mact]'); if (!b) return false;
    const act = b.dataset.mact, m = M.current ? Object.assign({ id: M.current }, M.meetings[M.current]) : null;
    if (act === 'new') meetingDialog(null);
    else if (act === 'edit') meetingDialog(m.id);
    else if (act === 'pick') { M.current = b.dataset.id; M.filter = 'all'; ctx.schedule(); }
    else if (act === 'filter') { M.filter = b.dataset.v; ctx.schedule(); }
    else if (act === 'toggleOpen') update(ref(db, 'schools/' + ctx.sid() + '/meetings/' + m.id), { open: m.open === false }).catch(ctx.errToast);
    else if (act === 'archive') update(ref(db, 'schools/' + ctx.sid() + '/meetings/' + m.id), { archived: !m.archived }).catch(ctx.errToast);
    else if (act === 'delete') deleteMeeting(m);
    else if (act === 'delSign') deleteSign(m, b.dataset.s);
    else if (act === 'copyMissing') copyMissing(m);
    else if (act === 'print') printRegister(registerInfo(m), registerPeople(m));
    else if (act === 'hwpx') {
      toast('한글 파일을 만드는 중…');
      downloadHwpx(registerInfo(m), registerPeople(m), (m.date || todayStr()) + '_' + m.title + '_서명등록부')
        .then(function () { toast('한글 파일을 내려받았어요.', 'ok'); }, function (err) { console.error(err); toast('한글 파일 만들기 실패: ' + err.message, 'err'); });
    }
    return true;
  }

  function registerInfo(m) {
    const y = m.year || ctx.activeYear();
    return { school: ctx.S.info.name || '', titleLine: registerTitle(y, m.title), dateLine: registerDate(m.date, y) };
  }
  function registerPeople(m) {
    return targets(m).map(function (s, i) {
      const sg = sign(m.id, s.id);
      return { no: i + 1, name: s.name, position: s.position || '', category: s.category, sig: sg ? sg.sig : null, signedAt: sg ? sg.signedAt : null };
    });
  }

  function copyMissing(m) {
    const miss = targets(m).filter(function (s) { return !sign(m.id, s.id); });
    if (!miss.length) return toast('모두 서명했어요!', 'ok');
    const text = '[교내연수 서명] ' + m.title + ' 미서명 ' + miss.length + '명' + (m.deadline ? ' (마감 ' + fmtDate(m.deadline) + ')' : '') + '\n' +
      miss.map(function (s) { return s.name; }).join(', ') + '\n\n자료 보고 서명하기: ' + ctx.link('index.html') + '&tab=meet';
    copyText(text).then(function () { toast('미서명 ' + miss.length + '명 명단을 복사했어요.', 'ok'); });
  }

  async function deleteSign(m, staffId) {
    const s = ctx.S.staff[staffId] || {};
    if (!(await confirmBox(s.name + ' 님의 서명을 삭제할까요? 다시 서명해야 해요.', '삭제', true))) return;
    const u = {};
    u['signs/' + ctx.sid() + '/' + m.id + '/' + staffId] = null;
    u['signState/' + ctx.sid() + '/' + m.id + '/' + staffId] = null;
    update(ref(db), u).then(function () { toast('삭제했어요.', 'ok'); }, ctx.errToast);
  }

  async function deleteMeeting(m) {
    const n = Object.keys(M.signs[m.id] || {}).length;
    if (!(await confirmBox('「' + m.title + '」을 삭제할까요?\n자료와 서명 ' + n + '건이 모두 지워지고 되돌릴 수 없어요.\n(등록부를 먼저 인쇄해 두세요.)', '삭제', true))) return;
    const sid = ctx.sid(), u = {};
    u['schools/' + sid + '/meetings/' + m.id] = null;
    u['meetingPages/' + sid + '/' + m.id] = null;
    u['signs/' + sid + '/' + m.id] = null;
    u['signState/' + sid + '/' + m.id] = null;
    update(ref(db), u).then(function () { M.current = null; toast('삭제했어요.', 'ok'); }, ctx.errToast);
  }

  // ── 만들기/수정 ──
  function meetingDialog(id) {
    const m = id ? M.meetings[id] : { open: true, targetType: 'all', date: todayStr() };
    const cats = ctx.categories(), staff = ctx.staffList(m.year || ctx.activeYear());
    const tc = m.targetCategories || {}, ts = m.targetStaff || {};
    const d = document.createElement('dialog'); d.className = 'dlg';
    d.innerHTML = '<h2>' + (id ? '교내연수 설정' : '새 교내연수') + '</h2><div class="form">' +
      '<label class="field"><span>연수명 *</span><input class="input" name="title" maxlength="200" value="' + esc(m.title || '') + '" placeholder="예: 2026 하반기 정보보안 교육"></label>' +
      '<div class="grid3"><label class="field"><span>연수일</span><input class="input" type="date" name="date" value="' + esc(m.date || '') + '"></label>' +
      '<label class="field"><span>시간</span><input class="input" name="time" maxlength="40" value="' + esc(m.time || '') + '" placeholder="예: 15:00~16:00"></label>' +
      '<label class="field"><span>서명 마감일</span><input class="input" type="date" name="deadline" value="' + esc(m.deadline || '') + '"></label></div>' +
      '<div class="grid3"><label class="field"><span>장소</span><input class="input" name="place" maxlength="60" value="' + esc(m.place || '') + '" placeholder="예: 시청각실"></label>' +
      '<label class="field"><span>강사</span><input class="input" name="instructor" maxlength="60" value="' + esc(m.instructor || '') + '"></label>' +
      '<label class="field"><span>연수 담당</span><input class="input" name="manager" list="mStaff" maxlength="30" value="' + esc(m.manager || '') + '">' +
      '<datalist id="mStaff">' + staff.map(function (s) { return '<option value="' + esc(s.name) + '">'; }).join('') + '</datalist></label></div>' +
      '<div class="field"><span style="display:block;font-size:13px;font-weight:600;color:var(--ink-2);margin-bottom:5px">대상</span><div class="row">' +
      [['all', '전체 교직원'], ['category', '구분별'], ['custom', '직접 선택']].map(function (o) {
        return '<label class="check"><input type="radio" name="targetType" value="' + o[0] + '"' + ((m.targetType || 'all') === o[0] ? ' checked' : '') + '>' + o[1] + '</label>';
      }).join('') + '</div>' +
      '<div data-tg="category" class="row mt-s">' + cats.map(function (k) {
        return '<label class="check"><input type="checkbox" name="cat" value="' + esc(k) + '"' + (tc[k] ? ' checked' : '') + '>' + esc(k) + '</label>';
      }).join('') + '</div>' +
      '<div data-tg="custom" class="mt-s"><div class="staff-picks">' + staff.map(function (s) {
        return '<label class="check"><input type="checkbox" name="stf" value="' + esc(s.id) + '"' + (ts[s.id] ? ' checked' : '') + '>' + esc(staffLabel(s)) + '</label>';
      }).join('') + '</div></div></div>' +
      '<label class="field"><span>연수자료 PDF ' + (id ? '(바꿀 때만 · 지금 ' + esc(m.pageCount || 0) + '쪽' + (m.docName ? ' · ' + esc(m.docName) : '') + ')' : '*') + '</span>' +
      '<input class="input" type="file" name="pdf" accept="application/pdf,.pdf" style="padding-top:6px">' +
      '<span class="muted small" style="font-weight:400;margin-top:4px">최대 ' + MAX_PAGES + '쪽. 한글·PPT 자료는 「PDF로 저장」해서 올려 주세요.</span></label>' +
      '<label class="field"><span>교직원 안내 (선택)</span><textarea class="input" name="note" maxlength="500" placeholder="예: 연수에 참석하지 못한 분은 자료를 끝까지 읽고 서명해 주세요.">' + esc(m.note || '') + '</textarea></label>' +
      '<div class="upload-progress" data-prog></div>' +
      '</div><div class="dlg-actions"><button class="btn ghost" data-x>취소</button><button class="btn primary" data-save>' + (id ? '저장' : '만들기') + '</button></div>';
    document.body.appendChild(d);
    const q = function (n) { return d.querySelector('[name="' + n + '"]'); };
    const prog = d.querySelector('[data-prog]');
    const syncTg = function () {
      const v = d.querySelector('[name="targetType"]:checked').value;
      d.querySelectorAll('[data-tg]').forEach(function (el) { el.style.display = el.dataset.tg === v ? '' : 'none'; });
    };
    syncTg();
    d.addEventListener('change', function (e) { if (e.target.name === 'targetType') syncTg(); });
    d.addEventListener('cancel', function (e) { if (M.busy) { e.preventDefault(); return; } d.remove(); });
    d.addEventListener('click', async function (e) {
      if (M.busy) return;
      if (e.target.closest('[data-x]')) { d.close(); d.remove(); return; }
      if (!e.target.closest('[data-save]')) return;
      const title = q('title').value.trim();
      if (!title) return toast('연수명을 입력해 주세요.', 'err');
      const file = q('pdf').files[0];
      if (!id && !file) return toast('연수자료 PDF를 골라 주세요.', 'err');
      if (file && !/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return toast('PDF 파일만 올릴 수 있어요.', 'err');
      const targetType = d.querySelector('[name="targetType"]:checked').value;
      const catMap = {}; d.querySelectorAll('[name="cat"]:checked').forEach(function (x) { catMap[x.value] = true; });
      const stfMap = {}; d.querySelectorAll('[name="stf"]:checked').forEach(function (x) { stfMap[x.value] = true; });
      if (targetType === 'category' && !Object.keys(catMap).length) return toast('대상 구분을 골라 주세요.', 'err');
      if (targetType === 'custom' && !Object.keys(stfMap).length) return toast('대상 교직원을 골라 주세요.', 'err');
      if (id && file && Object.keys(M.signs[id] || {}).length) {
        if (!(await confirmBox('자료를 바꿔도 이미 받은 서명 ' + Object.keys(M.signs[id]).length + '건은 그대로 남아요. 바꿀까요?', '바꾸기'))) return;
      }
      const data = {
        title: title, date: q('date').value || null, time: q('time').value.trim() || null, place: q('place').value.trim() || null,
        instructor: q('instructor').value.trim() || null, manager: q('manager').value.trim() || null, deadline: q('deadline').value || null,
        note: q('note').value.trim() || null, targetType: targetType,
        targetCategories: targetType === 'category' ? catMap : null, targetStaff: targetType === 'custom' ? stfMap : null,
        year: q('date').value ? (Number(q('date').value.slice(5, 7)) < 3 ? Number(q('date').value.slice(0, 4)) - 1 : Number(q('date').value.slice(0, 4))) : ctx.activeYear()
      };
      const btns = d.querySelectorAll('button'); btns.forEach(function (b) { b.disabled = true; });
      M.busy = true;
      try {
        const sid = ctx.sid();
        const mid = id || push(ref(db, 'schools/' + sid + '/meetings')).key;
        let pages = null;
        if (file) {
          pages = await pdfToPageImages(file, function (p, n) { prog.textContent = 'PDF를 그림으로 바꾸는 중… ' + p + ' / ' + n + '쪽'; });
        }
        if (!id) {
          data.createdAt = serverTimestamp(); data.open = true; data.archived = false; data.ready = false; data.pageCount = 0;
          await set(ref(db, 'schools/' + sid + '/meetings/' + mid), data);
        } else {
          if (pages) data.ready = false;
          await update(ref(db, 'schools/' + sid + '/meetings/' + mid), data);
        }
        if (pages) {
          await set(ref(db, 'meetingPages/' + sid + '/' + mid), null);
          for (let i = 0; i < pages.length; i++) {
            prog.textContent = '자료 올리는 중… ' + (i + 1) + ' / ' + pages.length + '쪽';
            await set(ref(db, 'meetingPages/' + sid + '/' + mid + '/' + i), pages[i]);
          }
          await update(ref(db, 'schools/' + sid + '/meetings/' + mid), { pageCount: pages.length, docName: file.name.slice(0, 120), ready: true });
        }
        M.current = mid; M.busy = false;
        d.close(); d.remove();
        toast(id ? '저장했어요.' : '교내연수를 만들었어요. 교직원에게 링크를 보내 주세요.', 'ok');
        ctx.schedule();
      } catch (err) {
        console.error(err); M.busy = false;
        btns.forEach(function (b) { b.disabled = false; });
        prog.textContent = '';
        if (err && err.message && !/permission/i.test(err.message)) toast(err.message, 'err'); else ctx.errToast(err);
      }
    });
    d.showModal(); q('title').focus();
  }

  // 교직원 삭제 시 함께 지울 경로
  function staffCleanup(staffId, u) {
    const sid = ctx.sid(); let n = 0;
    Object.keys(M.signs).forEach(function (mid) {
      if (M.signs[mid][staffId]) { n++; u['signs/' + sid + '/' + mid + '/' + staffId] = null; u['signState/' + sid + '/' + mid + '/' + staffId] = null; }
    });
    Object.keys(M.meetings).forEach(function (mid) {
      const m = M.meetings[mid];
      if (m.targetStaff && m.targetStaff[staffId]) u['schools/' + sid + '/meetings/' + mid + '/targetStaff/' + staffId] = null;
    });
    return n;
  }

  return { subscribe: subscribe, render: render, onClick: onClick, staffCleanup: staffCleanup };
}
