// js/extract.js — 이수증 파일 → 항목 값
// 흐름: PDF 글자 직접 읽기 → 부족하면 1쪽 이미지를 Gemini로 / 사진은 바로 Gemini / AI 꺼짐·실패 → 손 입력
import { PDFJS_BASE, MAX_FILE_MB, ACCEPT_TYPES } from './config.js';
import { parseCertificate, isComplete, groupLines, parseHours, parseDate, orgFromSigner } from './parse.js';
import { askGemini } from './fb.js';

let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import(PDFJS_BASE + 'build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.mjs';
  return pdfjs;
}

function isPdf(file) { return file.type === 'application/pdf' || /\.pdf$/i.test(file.name); }
function isImage(file) { return /^image\/(jpeg|png|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name); }

export function checkFile(file) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) return '파일이 너무 커요(' + MAX_FILE_MB + 'MB 이하).';
  if (!isPdf(file) && !isImage(file)) {
    if (/\.(hwp|hwpx)$/i.test(file.name)) return '한글 파일은 PDF로 저장(인쇄 → PDF)해서 올려 주세요.';
    return 'PDF, JPG, PNG 파일만 올릴 수 있어요.';
  }
  return '';
}

async function openPdf(file) {
  const lib = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  return lib.getDocument({
    data: data,
    cMapUrl: PDFJS_BASE + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: PDFJS_BASE + 'standard_fonts/'
  }).promise;
}

async function pdfLines(doc) {
  const pages = Math.min(doc.numPages, 2);
  let lines = [];
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.map(function (it) {
      return { str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.hypot(it.transform[2], it.transform[3]) };
    });
    lines = lines.concat(groupLines(items));
  }
  return lines;
}

function canvasToJpegB64(canvas) {
  return canvas.toDataURL('image/jpeg', 0.88).split(',')[1];
}

async function pdfPageImage(doc) {
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2.5, 1700 / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale: scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { data: canvasToJpegB64(canvas), mimeType: 'image/jpeg', preview: canvas.toDataURL('image/jpeg', 0.7) };
}

async function imageToJpeg(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close && bmp.close();
  return { data: canvasToJpegB64(canvas), mimeType: 'image/jpeg', preview: canvas.toDataURL('image/jpeg', 0.7) };
}

const AI_PROMPT =
  '너는 한국 교원 연수 이수증(수료증)을 읽는 도우미야.\n' +
  '이미지에서 아래 항목을 찾아 JSON 객체 하나만 출력해. 설명 문장은 쓰지 마.\n' +
  '{\n' +
  '  "courseNo": 연수번호·이수번호·증서번호 등 증서의 번호 문자열 ("제 2026-123 호"면 "2026-123"),\n' +
  '  "courseName": 연수(과정)명 문자열,\n' +
  '  "hours": 이수시간 숫자 (차시도 시간으로 취급, 단위 없이 숫자만),\n' +
  '  "credits": 학점이 적혀 있으면 숫자,\n' +
  '  "org": 연수기관 이름 ("○○연수원장"처럼 직함이 붙으면 "장"을 뺀 기관명, "○○교육감"이면 "○○교육청"),\n' +
  '  "traineeName": 이수자 성명 (공백 없이),\n' +
  '  "completedDate": 이수일·수료일 (없으면 발급일) "YYYY-MM-DD"\n' +
  '}\n' +
  '보이지 않거나 확실하지 않은 항목은 null. 추측해서 채우지 마. 생년월일 같은 다른 개인정보는 출력하지 마.';

function parseAiJson(text) {
  let s = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  const o = JSON.parse(s);
  function str(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const h = parseHours(String(v));
    return h.hours !== null ? h.hours : (parseFloat(v) || null);
  }
  return {
    courseNo: str(o.courseNo).replace(/^제\s*/, '').replace(/\s*호$/, ''),
    courseName: str(o.courseName),
    hours: num(o.hours),
    credits: num(o.credits),
    org: /(장|교육감)$/.test(str(o.org)) ? orgFromSigner(str(o.org)) : str(o.org),
    traineeName: str(o.traineeName).replace(/\s/g, ''),
    completedDate: parseDate(str(o.completedDate)) || str(o.completedDate)
  };
}

function merge(base, extra) {
  const out = Object.assign({}, base);
  Object.keys(extra).forEach(function (k) {
    const v = extra[k];
    if (v !== null && v !== '' && v !== undefined) out[k] = v;
  });
  return out;
}

const EMPTY = { courseNo: '', courseName: '', hours: null, credits: null, org: '', traineeName: '', completedDate: '' };

// 반환: { data, method: 'pdf'|'ai'|'manual', note, preview }
export async function extractCertificate(file, opts) {
  const aiEnabled = !opts || opts.aiEnabled !== false;
  let data = Object.assign({}, EMPTY);
  let image = null, note = '';

  if (isPdf(file)) {
    let doc = null;
    try { doc = await openPdf(file); } catch (e) {
      if (e && e.name === 'PasswordException') return { data: data, method: 'manual', note: '암호가 걸린 PDF라 읽을 수 없어요. 직접 입력해 주세요.' };
      return { data: data, method: 'manual', note: 'PDF를 열 수 없어요. 직접 입력하거나 캡처 이미지로 올려 주세요.' };
    }
    try {
      const lines = await pdfLines(doc);
      data = merge(data, parseCertificate(lines));
      if (isComplete(data)) {
        let preview = '';
        try { preview = (await pdfPageImage(doc)).preview; } catch (e) { /* 미리보기 없음 */ }
        return { data: data, method: 'pdf', note: '', preview: preview };
      }
    } catch (e) { console.warn('PDF 글자 읽기 실패', e); }
    try { image = await pdfPageImage(doc); } catch (e) { console.warn('PDF 그림 변환 실패', e); }
  } else {
    try { image = await imageToJpeg(file); } catch (e) {
      return { data: data, method: 'manual', note: '이미지를 열 수 없어요. 직접 입력해 주세요.' };
    }
  }

  if (!aiEnabled) {
    return { data: data, method: 'manual', note: '자동으로 다 읽지 못했어요(AI 인식 꺼짐). 빈칸을 채워 주세요.', preview: image && image.preview };
  }
  if (!image) return { data: data, method: 'manual', note: '자동으로 다 읽지 못했어요. 빈칸을 채워 주세요.' };

  try {
    const text = await askGemini([AI_PROMPT, { inlineData: { data: image.data, mimeType: image.mimeType } }]);
    data = merge(data, parseAiJson(text));
    note = isComplete(data) ? '' : '일부 항목을 찾지 못했어요. 빈칸을 확인해 주세요.';
    return { data: data, method: 'ai', note: note, preview: image.preview };
  } catch (e) {
    console.warn('AI 인식 실패', e);
    const msg = String(e && e.message || e);
    note = /429|quota|exhaust/i.test(msg) ? 'AI 인식 한도를 넘었어요. 잠시 후 다시 하거나 직접 입력해 주세요.' : 'AI 인식에 실패했어요. 직접 입력해 주세요.';
    return { data: data, method: 'manual', note: note, preview: image.preview };
  }
}
