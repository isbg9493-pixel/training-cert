// js/parse.js — 이수증 글자에서 항목 뽑기 (순수 함수, DOM 사용 금지)

// 라벨 → 글자 사이 공백 허용 정규식 ("과정명" → "과\s*정\s*명")
function lbl(word) {
  return word.split('').map(function (c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s*');
}

const LABELS = {
  courseNo: ['이수증번호', '연수번호', '이수번호', '증서번호', '발급번호', '수료번호', '과정번호', '연수코드', '등록번호', '증명번호'],
  courseName: ['연수과정명', '교육과정명', '연수명', '과정명', '교육명', '강좌명', '과목명', '연수과정', '교육과정', '프로그램명'],
  hours: ['이수시간', '연수시간', '교육시간', '인정시간', '학습시간', '총시간', '수료시간', '이수시수'],
  org: ['연수기관', '교육기관', '주관기관', '운영기관', '시행기관', '발급기관', '연수기관명', '교육기관명'],
  name: ['성명', '이름', '성함', '수강자', '이수자', '수료자'],
  date: ['이수일자', '이수일', '수료일자', '수료일', '발급일자', '발급일', '이수완료일']
};
// 값이 이 라벨들을 만나면 거기서 자름
const STOP_WORDS = [].concat(LABELS.courseNo, LABELS.courseName, LABELS.hours, LABELS.org, LABELS.name, LABELS.date,
  ['생년월일', '소속', '직위', '직급', '연수기간', '교육기간', '기간', '학점', '이수학점', '주민등록번호', '학교명', '기관명', '이수여부', '성적', '점수']);
const STOP_RE = new RegExp('\\s(?:' + STOP_WORDS.map(lbl).join('|') + ')\\s*[:：]');
const STOP_RE2 = new RegExp('\\s(?:' + ['생년월일', '소속', '직위', '연수기간', '교육기간', '이수시간', '연수시간', '이수학점'].map(lbl).join('|') + ')');

function labelRegex(words) {
  // 라벨 앞은 줄 시작이거나 한글이 아닌 문자
  return new RegExp('(?:^|[^가-힣])(?:' + words.map(lbl).join('|') + ')\\s*(?:[:：]|\\)|\\]|】)?\\s*(.*)$');
}

function cleanValue(v) {
  if (!v) return '';
  v = ' ' + v + ' ';
  const m = v.search(STOP_RE);
  if (m > 0) v = v.slice(0, m);
  const m2 = v.search(STOP_RE2);
  if (m2 > 0) v = v.slice(0, m2);
  v = v.replace(/^[\s:：\-·]+/, '').replace(/[\s:：]+$/, '').trim();
  return collapseSpaced(v);
}

// "학 교 폭 력 예 방" 처럼 한 글자씩 띄운 값 정리
export function collapseSpaced(v) {
  const tokens = v.split(/\s+/).filter(Boolean);
  if (tokens.length >= 3) {
    const singles = tokens.filter(function (t) { return t.length === 1; }).length;
    if (singles / tokens.length >= 0.7) return tokens.join('');
  }
  return v.replace(/\s{2,}/g, ' ');
}

function findLabeled(lines, words) {
  const re = labelRegex(words);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    let v = cleanValue(m[1]);
    if (!v && i + 1 < lines.length) {
      const next = lines[i + 1];
      // 다음 줄이 또 다른 라벨이면 건너뜀
      if (!new RegExp('^\\s*(?:' + STOP_WORDS.map(lbl).join('|') + ')\\s*[:：]').test(next)) v = cleanValue(next);
    }
    if (v) return v;
  }
  return '';
}

function toNum(s) {
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

export function parseHours(text) {
  if (!text) return { hours: null, credits: null };
  let hours = null, credits = null;
  const h = text.match(/(\d+(?:\.\d+)?)\s*(?:시간|차시|h\b|H\b|hr)/);
  if (h) hours = toNum(h[1]);
  const c = text.match(/(\d+(?:\.\d+)?)\s*학점/);
  if (c) credits = toNum(c[1]);
  if (hours === null && credits === null) {
    const only = text.match(/^\s*(\d+(?:\.\d+)?)\s*$/);
    if (only) hours = toNum(only[1]);
  }
  return { hours: hours, credits: credits };
}

export function parseDate(text) {
  if (!text) return '';
  const m = text.match(/(20\d{2})\s*[.년\-/]\s*(\d{1,2})\s*[.월\-/]\s*(\d{1,2})/);
  if (!m) return '';
  return m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
}

export function orgFromSigner(line) {
  let s = line.replace(/\(?\s*직\s*인\s*\)?|\(\s*인\s*\)|\[\s*인\s*\]/g, '').trim();
  s = s.replace(/\s+/g, ' ');
  if (/교육감$/.test(s.replace(/\s/g, ''))) return s.replace(/\s/g, '').replace(/교육감$/, '교육청');
  s = s.replace(/\s*(이사장|총장|회장|센터장|대표이사|대표|원장님)$/, '');
  if (/원장$/.test(s)) s = s.replace(/장$/, '');
  else if (/(연수원|교육원|진흥원|연구원|정보원|평가원|학원|센터|재단|협회|학회|대학교|대학|공단|청|부)장$/.test(s)) s = s.replace(/장$/, '');
  return s.trim();
}

function findOrgBySigner(lines) {
  // 아래쪽부터 "○○연수원장" 같은 발급자 줄 찾기
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 12); i--) {
    const raw = lines[i].trim();
    const compact = raw.replace(/\s/g, '');
    if (compact.length < 4 || compact.length > 40) continue;
    if (/\d{4}/.test(compact)) continue;
    if (/(증명|이수하였|수료하였|확인합니다|위\s*사람)/.test(compact)) continue;
    if (/(연수원장|교육원장|진흥원장|연구원장|정보원장|평가원장|교육감|센터장|이사장|총장|회장|대표이사|대표|원장|청장|장관)(\(?직?인\)?)?$/.test(compact)) {
      const org = orgFromSigner(collapseSpaced(raw));
      if (org.length >= 2) return org;
    }
  }
  return '';
}

function pickName(v) {
  if (!v) return '';
  const compact = v.replace(/\s/g, '');
  const m = compact.match(/^[가-힣]{2,5}/) || compact.match(/[가-힣]{2,5}/);
  if (m) return m[0];
  const e = v.match(/[A-Za-z][A-Za-z .]{1,30}/);
  return e ? e[0].trim() : '';
}

function pickCourseNo(v, text) {
  if (v) {
    const t = v.replace(/^제\s*/, '').replace(/\s*호$/, '').trim();
    const tok = t.split(/\s+/)[0];
    if (tok && /[0-9]/.test(tok)) return tok.replace(/호$/, '');
  }
  const m = text.match(/제\s*([0-9A-Za-z가-힣][0-9A-Za-z가-힣\-_–.]{2,40})\s*호/);
  if (m && /\d/.test(m[1])) return m[1];
  return '';
}

function cleanTitle(v) {
  return (v || '').replace(/^[「『"“'‘<《\[]+|[」』"”'’>》\]]+$/g, '').trim();
}

// lines: 줄 배열(위→아래)
export function parseCertificate(lines) {
  lines = (lines || []).map(function (l) { return String(l).replace(/ /g, ' ').trim(); }).filter(Boolean);
  const text = lines.join('\n');

  const courseNo = pickCourseNo(findLabeled(lines, LABELS.courseNo), text);
  const courseName = cleanTitle(findLabeled(lines, LABELS.courseName));

  let hv = parseHours(findLabeled(lines, LABELS.hours));
  if (hv.hours === null) {
    const all = text.match(/(?:총|이수|인정)?\s*(\d+(?:\.\d+)?)\s*시간/);
    if (all) hv.hours = toNum(all[1]);
  }
  if (hv.credits === null) {
    const c = text.match(/(\d+(?:\.\d+)?)\s*학점/);
    if (c) hv.credits = toNum(c[1]);
  }

  let org = findLabeled(lines, LABELS.org);
  if (!org) org = findOrgBySigner(lines);

  const traineeName = pickName(findLabeled(lines, LABELS.name));

  let completedDate = parseDate(findLabeled(lines, LABELS.date));
  if (!completedDate) {
    // 본문 아래쪽의 마지막 날짜(발급일)
    const dates = text.match(/20\d{2}\s*[.년\-/]\s*\d{1,2}\s*[.월\-/]\s*\d{1,2}\s*일?/g);
    if (dates && dates.length) completedDate = parseDate(dates[dates.length - 1]);
  }

  return {
    courseNo: courseNo,
    courseName: courseName,
    hours: hv.hours,
    credits: hv.credits,
    org: org,
    traineeName: traineeName,
    completedDate: completedDate
  };
}

export function isComplete(r) {
  return !!(r && r.courseName && r.courseName.length >= 3 && (r.hours !== null || r.credits !== null) && r.traineeName);
}

// pdf.js 글자 조각 → 줄 묶기. items: [{str, x, y, w, h}]
export function groupLines(items) {
  const list = items.filter(function (it) { return it.str && it.str.trim() !== ''; })
    .sort(function (a, b) { return b.y - a.y || a.x - b.x; });
  const lines = [];
  list.forEach(function (it) {
    const last = lines[lines.length - 1];
    const tol = Math.max(it.h || 8, last ? last.h : 8) * 0.5;
    if (last && Math.abs(last.y - it.y) <= tol) { last.items.push(it); last.h = Math.max(last.h, it.h || 8); }
    else lines.push({ y: it.y, h: it.h || 8, items: [it] });
  });
  return lines.map(function (ln) {
    ln.items.sort(function (a, b) { return a.x - b.x; });
    let out = '', prev = null;
    ln.items.forEach(function (it) {
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        if (gap > (it.h || 8) * 0.25 && !/\s$/.test(out) && !/^\s/.test(it.str)) out += ' ';
      }
      out += it.str;
      prev = it;
    });
    return out.trim();
  });
}
