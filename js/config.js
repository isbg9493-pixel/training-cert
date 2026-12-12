// js/config.js — 여기만 바꾸면 됨
// ▶ Firebase 콘솔 > 프로젝트 설정(톱니) > 일반 > 내 앱(웹 </>) 의 firebaseConfig 값을 그대로 붙여넣기
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCzZDbnhTai_fC6XCBIRoJ-c53mzF8NrZg',
  authDomain: 'training-cert-7bc65.firebaseapp.com',
  // Realtime Database 주소: 콘솔 > Realtime Database 화면 맨 위 주소와 같아야 함
  databaseURL: 'https://training-cert-7bc65-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'training-cert-7bc65',
  storageBucket: 'training-cert-7bc65.firebasestorage.app',
  messagingSenderId: '780117822962',
  appId: '1:780117822962:web:e59b408e9f4731e8636f6b'
};

// App Check(reCAPTCHA Enterprise) 사이트 키 — Google Cloud 콘솔 > 보안 > Fraud Defense에서 만든 웹 키.
// 비워 두면 App Check 없이 동작(이때는 Firebase 콘솔에서 AI Logic의 App Check '적용'을 꺼야 AI가 됨)
export const APP_CHECK_KEY = '6LeAD0YuAAAAAF7ig1j5zvTIs4WB_Mu7mL_9Nn3r';

// Gemini 모델: 앞에서부터 시도, 없어지거나 한도 초과면 다음 모델로
export const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'];

export const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
export const JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm';
export const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';

export const APP_NAME = '이수증 모음함';
export const MAX_FILE_MB = 15;
export const ACCEPT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
// 학교 안전교육 기준의 구분 (교원·직원·계약제교직원·교육활동참여자)
export const STAFF_CATEGORIES = ['교원', '직원', '계약제교직원', '교육활동참여자'];
