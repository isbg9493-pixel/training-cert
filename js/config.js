// js/config.js — 여기만 바꾸면 됨
// ▶ Firebase 콘솔 > 프로젝트 설정(톱니) > 일반 > 내 앱(웹 </>) 의 firebaseConfig 값을 그대로 붙여넣기
export const FIREBASE_CONFIG = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT.firebaseapp.com',
  databaseURL: 'https://YOUR_PROJECT-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'YOUR_PROJECT',
  storageBucket: 'YOUR_PROJECT.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000'
};

// Gemini 모델: 앞에서부터 시도, 없어지거나 한도 초과면 다음 모델로
export const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

export const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
export const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';

export const APP_NAME = '이수증 모음함';
export const MAX_FILE_MB = 15;
export const ACCEPT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const STAFF_CATEGORIES = ['교사', '교육공무직', '행정직', '기타'];
