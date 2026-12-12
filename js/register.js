// js/register.js — 서명등록부 A4 인쇄 화면 (학교 양식: 제목 / 날짜·요일 / 학교명 / 순·성명·직위·서명 2단 27줄)
import { esc } from './util.js';

export const ROWS = 27;              // 한 단 줄 수 (왼쪽 27명 → 오른쪽 27명)
export const PER_PAGE = ROWS * 2;
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

// "2026. 정보보안 및 개인정보보호 연수 등록부"
export function registerTitle(year, title) {
  const t = String(title || '').trim();
  const pre = /^20\d{2}/.test(t) ? '' : year + '. ';
  const suf = /등록부$/.test(t) ? '' : (/연수$/.test(t) ? ' 등록부' : ' 연수 등록부');
  return pre + t + suf;
}
// "2026년 12월 16일 수요일" (날짜 없으면 빈칸 양식)
export function registerDate(date, year) {
  if (!date) return (year || '') + '년    월    일    요일';
  const d = new Date(date + 'T00:00:00');
  return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()] + '요일';
}
// 줄 색: 교원 흰색 / 행정실·시설·조리 직원 연두 / 그 밖의 직원·강사 노랑
export function rowShade(p) {
  if (!p) return '';
  const c = p.category || '', pos = String(p.position || '');
  if (!c || c === '교원' || c === '교사') return '';
  if (/(행정실|행정차장|행정사무|사무행정|시설|조리|주무관|당직|청소)/.test(pos.replace(/\s/g, ''))) return 'g'; // 행정실·시설·조리 (교무행정원은 노랑)
  return 'y';
}

// info: {school, titleLine, dateLine}
// people: [{no, name, position, category, sig, signedAt}]
export function printRegister(info, people) {
  const old = document.getElementById('printRoot'); if (old) old.remove();
  const root = document.createElement('div');
  root.id = 'printRoot';
  const pages = [];
  for (let i = 0; i < Math.max(people.length, 1); i += PER_PAGE) pages.push(people.slice(i, i + PER_PAGE));
  root.innerHTML = pages.map(function (chunk, pi) {
    let rows = '';
    for (let r = 0; r < ROWS; r++) rows += '<tr>' + cell(chunk[r]) + cell(chunk[r + ROWS]) + '</tr>';
    return '<section class="rg-page">' +
      '<h1>' + esc(info.titleLine) + '</h1>' +
      '<div class="rg-date">' + esc(info.dateLine) + '</div>' +
      '<div class="rg-school">' + esc(info.school) + (pages.length > 1 ? ' (' + (pi + 1) + '/' + pages.length + ')' : '') + '</div>' +
      '<table class="rg-sign"><thead><tr><th class="n">순</th><th class="m">성명</th><th class="p">직위</th><th class="s">서명</th>' +
      '<th class="n">순</th><th class="m">성명</th><th class="p">직위</th><th class="s">서명</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></section>';
  }).join('');
  document.body.appendChild(root);
  const cleanup = function () { root.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  const imgs = Array.from(root.querySelectorAll('img'));
  Promise.all(imgs.map(function (im) { return im.complete ? 0 : new Promise(function (r) { im.onload = im.onerror = r; }); }))
    .then(function () { setTimeout(function () { window.print(); }, 50); });
}

function cell(p) {
  if (!p) return '<td class="n"></td><td class="m"></td><td class="p"></td><td class="s"></td>';
  const sh = rowShade(p), cls = sh ? ' sh-' + sh : '';
  return '<td class="n' + cls + '">' + esc(p.no) + '</td><td class="m' + cls + '">' + esc(p.name) + '</td>' +
    '<td class="p' + cls + '">' + esc(p.position || '') + '</td>' +
    '<td class="s">' + (p.sig ? '<img src="' + esc(p.sig) + '" alt="서명">' : '') + '</td>';
}
