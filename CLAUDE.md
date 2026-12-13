# 이수증 모음함 — 프로젝트 규칙집 (CLAUDE.md)

학교 교직원이 연수 이수증(PDF·사진)을 올리면 연수번호·연수명·연수시간·연수기관·이수자 성명·이수일을
자동으로 읽어 연수취합담당자 현황판에 모으는 웹앱. 이 파일은 앞으로 이 저장소를 고칠 때 지켜야 할 규칙이다.

## 1. 기본 구조
- 사용 환경: 주로 **학교 PC(크롬·엣지·웨일)** + **휴대폰·아이패드도 대응**(2026-12-13). PC는 드래그앤드롭·여러 파일 동시 업로드, 표는 넓은 화면 기준.
  휴대폰(≤760px): 한 칸으로 쌓기, 탭·표는 옆으로 밀기, 단추 44px, 입력 글씨 16px, 창은 아래에서 올라옴, 업로드 문구는 '눌러서 고르기'(`.pc-only`/`.m-only`). 태블릿(761~1023px): min-width 해제.
  점검: 가짜 fb.js(메모리 데이터)를 Playwright route 로 끼워 390·820·1280px 로 모든 화면을 찍고 가로 넘침 0 확인.
- **학교 기록은 기기가 아니라 Firebase 에 있다.** 기기에는 마지막 학교 ID(`lastAdminSid`·`lastSid`)만 기억. 새 기기에서 `?s=` 없이 열면
  담당자 화면은 **'어느 학교의 담당자인가요?' 학교 목록**(schoolList)이 나와 고르면 관리자 코드 화면으로(`admin.js pickSchool`, `admin.html?list` 로도). 목록에 없으면 링크·학교 ID 붙여넣기. 교직원 화면은 링크 붙여넣기 칸(`util.findSchoolBox`). → 새 학교를 또 만드는 실수 방지.
  목록은 이 Firebase 를 쓰는 모든 학교 이름이 보인다 → 설정에서 '학교 목록에 보이기'를 끌 수 있음.
- 배포: GitHub Pages (설치 없는 정적 웹). 빌드 도구 없음, ES Module + CDN.
- 백엔드: Firebase Realtime Database + 익명 로그인 + Firebase AI Logic(Gemini Developer API, Spark 무료 요금제).
- 원본 이수증 파일은 **어디에도 저장하지 않는다.** 브라우저에서 읽고 결과 값만 DB에 저장.
- Firebase Storage·Cloud Functions 사용 금지(Blaze 요금제 필요).

## 2. 파일 역할 (역할별 멀티파일)
| 파일 | 역할 |
|---|---|
| `index.html` + `js/teacher.js` | 교직원 제출 화면 (`index.html?s=학교ID`) |
| `admin.html` + `js/admin.js` | 담당자 화면: 현황판·연수 관리·교직원 명단·설정 |
| `setup.html` + `js/setup.js` | 다른 학교가 처음 쓸 때 학교 만들기 |
| `js/config.js` | Firebase 설정값, Gemini 모델 목록, 라이브러리 주소 |
| `js/fb.js` | Firebase 초기화, 익명 로그인, AI 모델 |
| `js/parse.js` | 이수증 글자 → 항목 추출(정규식). 순수 함수, DOM 사용 금지(노드 테스트용) |
| `js/extract.js` | 파일 → 글자/이미지 → parse 또는 Gemini |
| `js/util.js` | 공통 도우미(이스케이프, 토스트, D-day, 유사도 등) |
| `css/style.css` | 디자인 시스템 |
| `js/meeting-admin.js` | 담당자 '교내연수' 탭: 연수 만들기(PDF→쪽 이미지), 서명 현황, 등록부 출력 |
| `js/meeting-teacher.js` | 교직원 '교내연수 서명' 탭: 자료 열람(끝까지 보기), 마우스 서명 |
| `js/pdfpages.js` | PDF → 쪽별 JPEG(dataURL) 변환 |
| `js/register.js` | 서명등록부 A4 인쇄 화면 — **학교 양식**: 「2026. ○○ 연수 등록부」/ 날짜·요일 / 학교명 / 순·성명·직위·서명 2단, 왼쪽 27줄 먼저. 줄 색: 교원 흰색, 행정실·시설·조리 연두(#E2EFDA), 그 밖 직원·강사 노랑(#FFF2CC) |
| `js/hwpx.js` | 서명등록부 한글(hwpx) 생성 — register.js와 같은 양식, OWPML 직접 작성 + JSZip |
| `database.rules.json` | 보안 규칙 (Firebase 콘솔에 붙여넣기) |
| `js/rules-card.js` | 🛡️ 보안 규칙 도우미(자체개발앱 공용): 게시된 규칙이 최신인지(`_rv/{버전}` 읽기) · 규칙 복사 · Firebase 규칙 화면 바로가기 · 예전 규칙이면 화면 위 띠. 담당자 설정 탭 맨 위 |

## 3. 데이터 구조
```
schoolList/{sid}          {name, at}   ← 담당자 화면 첫 '학교 고르기' 목록(로그인한 누구나 읽기). 만들 때·관리자가 들어올 때 올림, settings.hideFromList 면 지움
schools/{sid}/info        {name, owner(uid), createdAt}
schools/{sid}/admins/{uid} = 관리자 코드 문자열   ← 규칙이 비밀 코드와 비교
schools/{sid}/settings    {aiEnabled(bool), activeYear(교직원 화면에 쓰는 학년도), hideFromList(학교 목록에서 숨기기)}
schools/{sid}/staff/{staffId}   {name, position(직위·직책), category(교원/직원/계약제교직원/교육활동참여자),
                                 order(연번, 1~999), years{2026:true, 2027:true}(학년도 명단),
                                 selfAdded, addedBy(uid)}   ← 교직원이 스스로 추가하면 selfAdded:true
schools/{sid}/courses/{cid}     {title, year, required, manager, deadline(YYYY-MM-DD),
                                 minHours, keywords, note, open, archived,
                                 targetType('all'|'category'|'custom'),
                                 targetCategories{구분:true}, targetStaff{staffId:true}, createdAt}
schoolSecrets/{sid}/adminCode   (읽기 불가, 규칙에서만 비교)
submissions/{sid}/{cid}/{staffId} {uid, staffId, staffName, courseId, courseNo, courseName, hours,
                                   credits, org, traineeName, completedDate, method, fileName,
                                   fileSize, checks{nameOk,titleScore,hoursOk,late}, submittedAt,
                                   editedBy, editedAt}
status/{sid}/{cid}/{staffId}    {uid, state, at, memo, by}

# 교내연수 서명등록부
schools/{sid}/meetings/{mid}    {title, year, date(YYYY-MM-DD), time, place, instructor, manager, deadline,
                                 note, pageCount, docName, open, archived, targetType, targetCategories,
                                 targetStaff, createdAt}
meetingPages/{sid}/{mid}/{n}    'data:image/jpeg;base64,...' (쪽 그림, 1쪽 = n 0부터, 2.5MB 미만)
signs/{sid}/{mid}/{staffId}     {uid, staffName, sig('data:image/png;base64,...'), signedAt, viewedAll:true, pages}
signState/{sid}/{mid}/{staffId} {uid, at}   ← 교직원이 자기 서명 여부만 확인하는 공개 표시
```
- **명단은 학년도별**(`years`). 사람 기록은 하나로 유지하고 학년도 소속만 켜고 끔 → 지난 기록 보존.
  새 학년도: 명단 탭에서 「○○학년도 명단 가져오기」→ 떠난 사람 「빼기」→ 새로 온 사람 추가 → 설정에서 교직원 화면 학년도 변경.
  연수·교내연수의 대상은 그 연수 year의 명단에서 고름. years 없는 예전 데이터는 담당자 화면 열 때 activeYear로 자동 이전.
- 명단 붙여넣기: 「직책 이름」 줄, 또는 학교 「교직원 연수 이수 현황」 엑셀 줄 그대로(연번→order, 뒤쪽 칸의 구분 4종 자동 인식). 구분 없으면 직책으로 추측(`guessCategory`).
  교직원은 드롭다운(「직책 이름」)에서 고르고, 없으면 새 항목만 추가 가능(기존 항목 수정 불가). 담당자가 「확인」하면 selfAdded 해제.
- 서명 이미지는 개인정보: signs는 담당자와 본인(uid)만 읽기 가능.
- 교직원은 자기 uid 서명만 다시 쓸 수 있음(삭제는 담당자만). 서명 받기를 닫으면(open=false) 서명 불가.
- submissions.fileSize는 **KB 단위**(규칙의 숫자 상한이 100000이라 바이트로 넣으면 거부됨).
- submissions 키를 추가하면 **반드시 `database.rules.json`의 필드 목록에도 추가**(모르는 키는 거부됨).
- 관리자 판정 = `admins/{uid}` 값이 `schoolSecrets/{sid}/adminCode`와 같음. 코드를 바꾸면 기존 관리자는 자동 해제.

## 4. 상태 흐름
제출 상태(status.state): `없음 → auto(자동 확인) | check(확인 필요) → approved(승인) | returned(반려) → 재제출`
- 교직원은 auto/check만 쓸 수 있음(스스로 승인 불가).
- approved 이후 교직원은 수정·취소 불가. returned면 다른 기기에서도 다시 제출 가능.
- check가 되는 조건: 이수자 성명 ≠ 선택한 이름, 연수명 유사도 < 0.35, 최소 이수시간 미달, 시간 미확인.
- 마감 지나도 제출은 받되 `checks.late = true`로 표시.
- 이수 현황 엑셀(학교 양식): 제목 「2026. ○○학교 교직원 연수 이수 현황」, 연번·직위·성명·구분 + 연수주제마다 이수여부(O,X)·연수명·이수번호·비고, 아래에 구분별 인원·총인원.

교내연수 서명 흐름: `담당자 PDF 올림 → 쪽 그림 저장 → 교직원 자료 열람(마지막 쪽 도달) → 서명 패드 열림 → 서명 저장 → 담당자 등록부 인쇄/hwpx`
- 서명은 여백을 잘라 최대 360×140으로 줄인 PNG. '이 서명 기억하기'는 이 PC localStorage에만 저장.
- PDF 최대 40쪽, 쪽 그림 가로 1400px JPEG 0.72.

인식 흐름(extract):
`PDF → 글자 직접 읽기 → (연수명·시간·성명 모두 찾음) 끝`
`         └ 부족하거나 스캔 PDF → 1쪽을 이미지로 → Gemini`
`사진/캡처 → Gemini` / AI 꺼짐·실패 → 손 입력. 어떤 경우든 **제출 전 교직원이 값을 확인·수정**한다.

## 5. 엣지케이스 체크리스트
- 한글 PDF 글꼴: pdf.js에 cMapUrl 반드시 지정.
- 글자 간격 벌어진 이수증(“홍 길 동”, “과 정 명”) → 라벨 정규식은 글자 사이 공백 허용, 값은 공백 정리.
- 암호 걸린 PDF / 15MB 초과 / 지원하지 않는 형식(hwp 등) → 안내 후 AI 또는 손 입력. (허용: PDF, JPG, PNG, WEBP)
- Gemini 한도 초과(429)·모델 폐지(404) → 다음 모델 시도 → 실패 시 손 입력.
- 기기를 바꾼 교직원: 기존 기록은 다른 uid 소유 → 덮어쓰기 거부 → “담당자에게 반려 요청” 안내.
- 같은 연수에 연수번호가 같은 이수증이 두 명 이상 → 현황판에 “번호 중복” 표시.
- 연수·교직원 삭제 시 관련 submissions/status도 함께 삭제.
- localStorage는 항상 try/catch.

## 6. 디자인 시스템
- 글꼴: Pretendard. 기본 16px, 표 14px.
- 색: `--ink #1d2621` `--paper #f5f4ef` `--surface #fff` `--pine #2f5d50`(주색) `--pine-soft #e4efe9`
  `--amber #d99a1e`(필수·주의) `--red #c2410c`(미제출·오류) `--green #15803d`(완료) `--line #e3e1d8`
- 모서리 12px, 버튼 높이 38px(PC)·44px(휴대폰), 그림자 최소. PC는 1024px 기준 설계, 그보다 좁으면 css 맨 아래 @media 가 맡는다.
- 상태 배지: 미제출(빨강 외곽선) / 확인 필요(호박색) / 자동 확인(연두) / 승인(초록) / 반려(빨강).

## 7. 코딩 규칙
- 파일은 항상 전체로 수정·제공. 화면에 넣는 문자열은 `esc()` 필수.
- Gemini 프롬프트는 문자열 이어붙이기(템플릿 리터럴 X).
- 라이브러리 버전: firebase 12.19.0 (`js/fb.js`), pdfjs-dist 4.10.38 (`js/config.js`).
- 개인정보: 이수증 원본 미보관, AI 사용은 설정에서 끌 수 있어야 함.
- App Check: reCAPTCHA Enterprise(Google Cloud Fraud Defense) 점수 기반 웹 키. `config.js`의 `APP_CHECK_KEY`, 초기화는 `fb.js`에서 initializeApp 직후.

## 8. 보안 규칙을 바꿀 때 (2026-12-13)
- `database.rules.json` 의 `"_rv": {"$v": {".read": "$v === 'r…'"}}` 값과 `js/admin.js` 의 `RULES_VER` 를 **같이** 올린다(예 r20261213a → r20261213b).
- 그러면 담당자 화면이 '⚠️ 다시 게시 필요' 띠를 띄우고, [규칙 복사] → [Firebase 규칙 열기] → 붙여넣기 → [게시] 로 끝난다.
