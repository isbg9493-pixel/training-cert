// js/pdfpages.js — PDF → 쪽별 JPEG(dataURL)
import { PDFJS_BASE } from './config.js';

export const MAX_PAGES = 40;
const TARGET_WIDTH = 1400;
const QUALITY = 0.72;

let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import(PDFJS_BASE + 'build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.mjs';
  return pdfjs;
}

// onProgress(현재쪽, 전체쪽)
export async function pdfToPageImages(file, onProgress) {
  const lib = await loadPdfjs();
  let doc;
  try {
    doc = await lib.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      cMapUrl: PDFJS_BASE + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: PDFJS_BASE + 'standard_fonts/'
    }).promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error('암호가 걸린 PDF는 쓸 수 없어요.');
    throw new Error('PDF를 열 수 없어요.');
  }
  if (doc.numPages > MAX_PAGES) throw new Error('최대 ' + MAX_PAGES + '쪽까지 올릴 수 있어요(이 파일은 ' + doc.numPages + '쪽). 필요한 쪽만 PDF로 다시 저장해 주세요.');
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    if (onProgress) onProgress(p, doc.numPages);
    const page = await doc.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(3, TARGET_WIDTH / base.width);
    const vp = page.getViewport({ scale: scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    let url = canvas.toDataURL('image/jpeg', QUALITY);
    if (url.length > 2400000) url = canvas.toDataURL('image/jpeg', 0.5);
    out.push(url);
    page.cleanup();
  }
  doc.destroy();
  return out;
}
