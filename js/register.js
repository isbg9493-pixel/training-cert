// js/register.js — 서명등록부 A4 인쇄 화면 (브라우저 인쇄 → PDF로 저장)
import { esc } from './util.js';

const PER_PAGE = 40; // 한 쪽 2단 × 20줄

// info: {school, title, when, place, instructor, manager, summary}
// people: [{no, name, category, sig, signedAt}]
export function printRegister(info, people) {
  const old = document.getElementById('printRoot'); if (old) old.remove();
  const root = document.createElement('div');
  root.id = 'printRoot';
  const pages = [];
  for (let i = 0; i < Math.max(people.length, 1); i += PER_PAGE) pages.push(people.slice(i, i + PER_PAGE));
  root.innerHTML = pages.map(function (chunk, pi) {
    const half = Math.ceil(PER_PAGE / 2);
    let rows = '';
    for (let r = 0; r < half; r++) {
      const a = chunk[r], b = chunk[r + half];
      rows += '<tr>' + cell(a) + cell(b) + '</tr>';
    }
    return '<section class="rg-page">' +
      (pi === 0 ? '<h1>교내 연수 서명 등록부</h1>' +
        '<table class="rg-info"><tr><th>연 수 명</th><td colspan="3">' + esc(info.title) + '</td></tr>' +
        '<tr><th>일 시</th><td>' + esc(info.when) + '</td><th>장 소</th><td>' + esc(info.place || '') + '</td></tr>' +
        '<tr><th>강 사</th><td>' + esc(info.instructor || '') + '</td><th>서명 현황</th><td>' + esc(info.summary) + '</td></tr></table>'
        : '<div class="rg-cont">' + esc(info.title) + ' (계속 ' + (pi + 1) + '/' + pages.length + ')</div>') +
      '<table class="rg-sign"><thead><tr><th class="n">번호</th><th class="m">성명</th><th class="s">서명</th><th class="n">번호</th><th class="m">성명</th><th class="s">서명</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' +
      '<div class="rg-foot">' + esc(info.school) + (info.manager ? ' · 연수 담당 ' + esc(info.manager) : '') + '<span>' + (pi + 1) + ' / ' + pages.length + '</span></div>' +
      '</section>';
  }).join('');
  document.body.appendChild(root);
  const cleanup = function () { root.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  // 서명 이미지가 다 그려진 뒤 인쇄
  const imgs = Array.from(root.querySelectorAll('img'));
  Promise.all(imgs.map(function (im) { return im.complete ? 0 : new Promise(function (r) { im.onload = im.onerror = r; }); }))
    .then(function () { setTimeout(function () { window.print(); }, 50); });
}

function cell(p) {
  if (!p) return '<td class="n"></td><td class="m"></td><td class="s"></td>';
  return '<td class="n">' + esc(p.no) + '</td><td class="m">' + (p.position ? '<small>' + esc(p.position) + '</small>' : '') + esc(p.name) + '</td>' +
    '<td class="s">' + (p.sig ? '<img src="' + esc(p.sig) + '" alt="서명">' : '') + '</td>';
}
