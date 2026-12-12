// js/fb.js — Firebase 초기화 (버전 바꿀 때 아래 주소 5곳 + firebase-ai 1곳 함께)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {
  getDatabase, ref, get, set, update, remove, onValue, push, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js';
import { FIREBASE_CONFIG, GEMINI_MODELS, APP_CHECK_KEY } from './config.js';

export const configReady = !String(FIREBASE_CONFIG.apiKey || '').startsWith('YOUR');
export const app = initializeApp(FIREBASE_CONFIG);

// App Check: 다른 사이트가 이 프로젝트로 Gemini를 쓰는 것을 막음 (다른 Firebase 기능보다 먼저 초기화)
export let appCheckOn = false;
if (APP_CHECK_KEY) {
  try {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(APP_CHECK_KEY), isTokenAutoRefreshEnabled: true });
    appCheckOn = true;
  } catch (e) { console.warn('App Check 초기화 실패', e); }
}
export const auth = getAuth(app);
export const db = getDatabase(app);
export { ref, get, set, update, remove, onValue, push, serverTimestamp };

export async function ensureAuth() {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export function isDenied(err) {
  const s = String((err && (err.code || err.message)) || err).toLowerCase();
  return s.indexOf('permission') >= 0 || s.indexOf('denied') >= 0;
}

// ── Gemini (Firebase AI Logic) ──
let aiMod = null, aiInst = null;
const models = {};
async function getModel(name) {
  if (!aiMod) {
    aiMod = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-ai.js');
    aiInst = aiMod.getAI(app, { backend: new aiMod.GoogleAIBackend() });
  }
  if (!models[name]) {
    models[name] = aiMod.getGenerativeModel(aiInst, {
      model: name,
      generationConfig: { responseMimeType: 'application/json', temperature: 0 }
    });
  }
  return models[name];
}

// parts: [문자열 | {inlineData:{data, mimeType}}]
export async function askGemini(parts) {
  let lastErr = null;
  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    try {
      const model = await getModel(GEMINI_MODELS[i]);
      const res = await model.generateContent(parts);
      return res.response.text();
    } catch (e) {
      lastErr = e;
      console.warn('[Gemini] ' + GEMINI_MODELS[i] + ' 실패', e);
    }
  }
  throw lastErr || new Error('Gemini 호출 실패');
}
