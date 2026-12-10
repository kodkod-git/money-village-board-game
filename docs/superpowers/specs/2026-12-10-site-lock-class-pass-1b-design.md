# 보안 강화 1-B단계 — 사이트 잠금과 학생 QR 입장권 설계

- 작성일: 2026-12-10
- 근거: `proposal/20261210_security_gate.md` 4장, 1-A 설계(`2026-12-10-auth-foundation-1a-design.md`), 0단계 설계 10장의 후속 과제
- 전제: 1-A(통합 `users`, 서버 세션 쿠키 `mv_session`, `requireRole`, `/login`, `AuthProvider`)가 배포되어 있다.

## 1. 목표와 결정 사항

로그인하지 않은 사람이 API를 직접 불러 아이들 정보와 게임 방을 들여다보는 경로를 서버에서 막는다. 학생은 계정이 없으므로 교사가 보여 주는 수업 QR로 받은 **학생 입장권**으로 그 수업의 게임만 쓴다.

| 항목 | 결정 |
| --- | --- |
| 퀴즈·시너지, 공유 결과 링크 | 2단계(가입)까지 공개 유지. 퀴즈·시너지 결과 API에서 아이 개인정보는 뺀다 |
| 팀 코드 직접 입력 | 입장권이 있거나 로그인한 기기에서만 |
| 입장권 유효 기간 | 발급 당일 한국 시간 자정까지. 수업 QR은 날마다 바뀐다 |
| 결과 페이지 탭(우리 팀·우리 반·전체) | 모두 공개 유지, 교사 이상이 아니면 이름 마스킹 (0단계와 같음) |
| 접근 제어 방식 | 서버 정책 표 + 표에 없는 API는 회원 전용(기본 거부) |

## 2. 학생 입장권 (`server/auth/classPass.js`)

### 2.1 토큰

- 형식: `<classId>.<expUnixSeconds>.<signature>`, 서명은 `HMAC-SHA256(CLASS_PASS_SECRET, "<classId>.<exp>")`의 base64url.
- 비교는 `crypto.timingSafeEqual`로 한다. 형식 오류·서명 불일치·만료는 모두 `null`.
- 만료: 발급 시각이 속한 날의 한국 시간(UTC+9) 다음 자정.
- DB에 저장하지 않는다. 무효화가 필요하면 `CLASS_PASS_SECRET`을 바꾼다(모든 입장권과 그날 QR이 무효).
- `CLASS_PASS_SECRET`: 운영에서 없거나 32자 미만이면 서버가 시작하지 않는다. 개발·테스트에서는 고정 개발값을 쓴다.

### 2.2 발급과 입장

| API | 권한 | 동작 |
| --- | --- | --- |
| `GET /api/admin/classes/:classId/join-link` | 교사 + `hasClassAccess` | `{ url: "<origin>/join?classId=<id>&t=<token>", expiresAt }` |
| `GET /api/rooms/:code/join-link` | 그 방 수업의 입장권 또는 회원 | `{ url: "<origin>/join?code=<CODE>&t=<token>", expiresAt }`. 입장권 소지자에게는 자기 토큰을 그대로, 회원에게는 새로 서명한 토큰을 넣는다. `classId`가 없는 방은 회원만, `t` 없이 돌려준다 |
| `POST /api/class-pass` `{ token }` | 공개 | 토큰이 유효하면 `mv_class_pass` 쿠키(HttpOnly, SameSite=Lax, 운영에서 Secure, 만료는 토큰과 같음)를 걸고 `{ classId, expiresAt }`. 무효면 400 `INVALID_PASS` |
| `GET /api/class-pass/me` | 공개 | 유효한 입장권이 있으면 `{ classId, expiresAt }`, 없으면 401 |

- 새 수업 QR을 찍으면 이전 입장권은 덮어쓴다(한 기기에 입장권 하나).
- `origin`은 요청의 프로토콜과 Host로 만든다(기존 `/api/rooms/:code/qr`와 같은 방식, `trust proxy` 설정 사용).
- 기존 `GET /api/rooms/:code/qr`는 쓰는 곳이 없으므로 지운다.

### 2.3 요청 식별

`/api` 앞의 `loadClassPass` 미들웨어가 쿠키를 확인해 `req.classPass = { classId, expiresAt } | null`을 채운다. 1-A의 `loadSession`(`req.user`)과 함께 쓴다.

## 3. 서버 정책 (`server/auth/accessPolicy.js`)

`/api` 요청마다 정책 표에서 메서드와 경로로 등급을 찾고, 맞지 않으면 401 `AUTH_REQUIRED`(아무 신원 없음) 또는 403 `FORBIDDEN`을 돌려준다. 표는 위에서부터 처음 맞는 줄을 쓴다.

| 등급 | 메서드·경로 |
| --- | --- |
| `public` | `/api/auth/*`, `/api/class-pass`, `/api/class-pass/me`, `GET /api/rooms/health`, `/api/quiz/*`, `/api/synergy/*`, `POST /api/survey/events`, `GET /api/results/:sessionId`, `GET /api/rankings`, `GET /api/official-rankings` |
| `classOrMember` | `POST /api/rooms`, `GET /api/rooms`, `GET /api/rooms/:code`, `GET /api/rooms/:code/kind`, `POST /api/rooms/:code/submit`, `GET /api/rooms/:code/join-link`, `GET /api/classes/:classId/kind`, `POST /api/contests/:classId/players/resolve` |
| `teacher` | `/api/admin/*` (세부 권한은 기존 라우트의 `requireAdmin`/`hasClassAccess`/`isSuper`가 그대로 맡는다) |
| (표에 없음) | `member` |

`classOrMember`는 "회원이면 통과, 아니면 유효한 입장권이 있어야 통과"까지만 정책 미들웨어가 보고, **수업 범위**는 각 라우트가 확인한다.

- 공통 함수 `canUseClass(req, classId)`: 회원이면 `true`, 아니면 `req.classPass?.classId === classId`. `classId`가 `null`(자유 게임 방)이면 회원만 `true`.
- 방 경로(`/api/rooms/:code*`)는 방을 찾은 뒤 `canUseClass(req, room.classId)`, 아니면 403. 방이 없어 404를 줄 때는 결과 `sessionId` 안내를 지금처럼 유지하되, 입장권도 회원도 아니면 401을 먼저 준다(정책 미들웨어).
- `POST /api/rooms`: `canUseClass(req, body.classId ?? null)`.
- `GET /api/rooms?classId=`, `/api/classes/:classId/kind`, `players/resolve`: `canUseClass(req, classId)`.
- `players/resolve`에 요청 제한(IP당 10분 30회)을 건다.
- 이름 마스킹 판단(`isStaff`)은 그대로 둔다.

## 4. 소켓

- `io.use()`에서 handshake 쿠키로 회원 사용자(`sessions.getSessionUser`)와 입장권(`verifyClassPass`)을 확인해 `socket.data.user`, `socket.data.classPass`에 둔다. 확인 실패는 연결을 막지 않는다(퀴즈 등 비로그인 화면도 앱 전체에서 소켓을 연다).
- 세션 확인 결과는 연결 시점 기준이다. 연결 중 로그아웃·만료는 다음 연결부터 반영된다(수업 시간 범위에서는 받아들인다).
- 이벤트별 확인 (`canUseClassSocket(socket, classId)`는 `canUseClass`와 같은 규칙):

| 이벤트 | 확인 |
| --- | --- |
| `join-room` | 방을 찾은 뒤 `canUseClassSocket(socket, room.classId)`, 아니면 콜백 오류 `FORBIDDEN` |
| `watch-class-rooms` | `classId`에 대해 입장권 또는 교사(`roleAtLeast(user.role, 'teacher')`) — 아니면 무시 |
| `character-preview`, `update-player-state`, `update-room-prices`, `kick-player`, `leave-room` | 지금처럼 요청 소켓이 참가 중인 방에만 작용한다(`getRoomBySocketId`). 추가 확인 없음 |

## 5. 화면 (`src/auth/RouteGate.jsx`, `src/auth/ClassPassProvider.jsx`)

- `ClassPassProvider`: 시작할 때 `GET /api/class-pass/me`로 입장권 상태를 가져오고 `redeem(token)`(→ `POST /api/class-pass`)을 제공한다.
- `RouteGate level="member|classOrMember"`: 로딩 중에는 아무것도 그리지 않는다.
  - `member`: 비로그인이면 `/login?next=<현재 경로>`로 보낸다.
  - `classOrMember`: 로그인했거나 입장권이 있으면 통과. 아니면 "선생님이 보여 주는 QR을 찍어 주세요" 안내 화면(`JoinRequired`)을 보여 준다. 안내 화면에는 교사용 "로그인" 링크를 둔다.

| 등급 | 화면 |
| --- | --- |
| 공개 | `/login`, `/quiz`, `/quiz/play`, `/quiz/result/:id`, `/synergy/*`, `/result/:sessionId`, `/result/:sessionId/report`, `/result/:sessionId/guide` |
| `classOrMember` | `/join`, `/join-code`, `/select`, `/lobby`, `/team/:code`, `/team/:code/individual`, `/ranking/official` |
| `member` | `/`, `/about`, `/curriculum`, `/contact`, `/game`, `/ranking` |
| 교사 | `/admin` (1-A 그대로) |

- `/join`: URL에 `t`가 있으면 먼저 `redeem(t)`을 부르고, 주소에서 `t`를 지운 뒤(`replace`) 지금 흐름을 이어 간다. `redeem`이 실패하면 "QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요" 안내.
  - 그래서 `/join`은 `classOrMember` 대신 자체 처리를 한다: `t`가 있으면 교환 후 판정, 없으면 `classOrMember`와 같다.
- `ClassQRModal`: 수업 QR 주소를 `GET /api/admin/classes/:classId/join-link`에서 받는다. "오늘 자정까지 유효" 문구를 표시한다.
- `QRCodeImage`(팀 QR): `GET /api/rooms/:code/join-link`의 주소를 쓴다.
- 화면 잠금은 이동 처리다. 실제 차단은 서버가 한다.

## 6. 0단계 후속 과제 처리

| 과제 | 처리 |
| --- | --- |
| `/api/rooms/:code`, 소켓 `join-room`·`room-updated` 참가자 노출 | 수업 범위 확인으로 같은 수업 학생·회원만 (3·4장) |
| `/api/rooms?classId=` 팀장 이름 노출 | 같은 수업 학생·회원만 |
| `/api/quiz/results/:id`, `/api/synergy/results/:id`의 `select('*')` | 결과 화면이 쓰는 열만 고른다. 이름·성별·나이·연락처류 열은 응답에서 뺀다 |
| `players/resolve` 실명 확인 악용 | 수업 범위 확인 + 요청 제한 |

## 7. 테스트

- `classPass`: 서명·검증, 위조(서명 바꿈·classId 바꿈), 만료(자정 경계, 한국 시간), 형식 오류, 비밀키 확인.
- `accessPolicy`: 등급별 401/403/통과, 표에 없는 경로가 `member`, `canUseClass`(회원·입장권·다른 수업·`classId` null).
- 라우트: 입장권으로 같은 수업 방 조회 200, 다른 수업 403, 신원 없음 401; `join-link` 권한; `POST /api/class-pass` 쿠키 발급·무효 토큰 400; 퀴즈·시너지 결과 응답에 개인정보 열이 없는지.
- 소켓: `join-room` 다른 수업 거부, `watch-class-rooms` 권한.
- 화면: `RouteGate` 이동·안내, `/join?t=` 교환 흐름과 실패 안내, `ClassQRModal`·`QRCodeImage`가 `join-link`를 쓰는지, `/join-code` 안내.

## 8. 배포와 영향

1. Railway에 `CLASS_PASS_SECRET`(32자 이상 무작위 값)을 넣은 뒤 배포한다. 없으면 서버가 시작하지 않는다.
2. 이미 인쇄한 수업 QR과 팀 QR은 쓸 수 없다. 교사 화면에서 그날의 수업 QR을 띄운다.
3. 2단계(가입) 전까지 홈페이지·`/game`·`/ranking`은 교사·마스터만 볼 수 있다. 퀴즈·시너지·공유 결과 링크는 그대로 열려 있다.
4. 배포 후 확인: 휴대폰으로 수업 QR 찍기 → 이름 입력 → 팀 만들기 → 팀 QR로 다른 기기 입장 → 게임 → 결과 → 보고서; 입장권 없는 브라우저에서 `/join-code`·`/lobby`가 안내 화면인지; 카카오 공유 결과 링크가 비로그인으로 열리는지.

## 9. 범위 밖

회원가입과 동의 절차(2단계), 이메일 인증·비밀번호 재설정(1-C), CSP, 결과·랭킹 API의 회원 전용 전환(2단계에서 재검토), 입장권 즉시 회수(교사 버튼).

## 10. 구현 중 조정

- 시너지 결과는 화면이 두 이름을 보여 주므로 `my_name`·`citizen_name`은 남기고 답변 열을 뺐다. 퀴즈 결과는 아이 이름·성별·나이를 뺐다.
- 팀 QR(`/api/rooms/:code/join-link`)은 요청자의 토큰을 재사용하지 않고 항상 새로 서명한다(만료가 같은 날 자정이라 결과가 같다).
- 소켓 신원은 연결 시점의 쿠키로 정해지므로, 화면이 로그인·로그아웃·입장권 발급 직후 공유 소켓을 다시 연결한다(`reconnectSharedSocket`).
- `character-preview`는 요청 소켓이 그 방에 들어가 있을 때만 방송한다.
- 대회 실명 확인 요청 제한은 성공 요청도 센다(`createLimiter`의 `skipSuccessful: false`).
- 미배정(`unassigned`) 가짜 수업에는 수업 QR을 만들지 않는다(서버 400, 화면에서 버튼 숨김). 학생이 보낸 `classId: 'unassigned'`는 수업 없음(null)으로 처리한다.
- 입장권 상태 확인(`/api/class-pass/me`)과 교환(`POST /api/class-pass`)이 겹치면 나중에 시작한 요청의 결과만 반영한다(순번 가드). 처음 `/join?t=`로 들어올 때 늦게 도착한 401이 방금 받은 입장권을 지우는 경쟁을 막는다.
- `/game`은 `classOrMember`다(입장권이 있는 학생도 시작 화면을 쓴다).
- 공식 랭킹 이동 버튼은 로그인한 사용자나 입장권이 있을 때만 보인다.
