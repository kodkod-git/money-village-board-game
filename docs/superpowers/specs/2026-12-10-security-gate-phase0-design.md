# 보안 강화 0단계 — 즉시 조치 설계

- 작성일: 2026-12-10
- 근거 문서: `proposal/20261210_security_gate.md` 3장 (0단계)
- 범위: 0단계만. 1단계(통합 로그인·사이트 비공개)와 2단계(성인 회원가입·개인정보)는 별도 설계.

## 1. 목표

코드에 하드코딩된 마스터 계정, 기본 JWT 비밀키, 누구나 쓸 수 있는 관리자 가입, 무제한 로그인 시도, 전체 허용 CORS, 공개 API의 아이 실명 노출을 막는다.

## 2. 구조

보안 관련 로직은 새 모듈 `server/security.js`에 순수 함수로 모으고, `server/index.js`에는 연결 코드만 둔다.

| 함수 | 역할 |
| --- | --- |
| `assertJwtSecret(env)` | 운영 환경에서 비밀키 검사, 부족하면 throw |
| `parseAllowedOrigins(env)` | `ALLOWED_ORIGINS`를 배열로. 값이 없으면 로컬 개발 주소(`http://localhost:5173`, `http://localhost:3001`)만 |
| `isOriginAllowed(origin, allowed)` | Origin 없음 → 허용, 목록에 있음 → 허용, 그 외 거부 |
| `maskName(name)` | 이름 마스킹 규칙 (5장) |
| `createLimiter({ key, limit, message })` | `express-rate-limit` 인스턴스 생성. `key`: `'ip'` / `'ip+username'` / `'admin'` |
| `optionalAdmin(req)` | `Authorization` 토큰이 유효하면 관리자 정보, 아니면 `null` (401을 내지 않음) |

새 의존성: `express-rate-limit`, `helmet`, `cors`.

## 3. 비밀키와 마스터 계정 (0-1, 0-2)

- `server/adminAuth.js`: `NODE_ENV=production`에서 `ADMIN_JWT_SECRET`가 없거나 32자 미만이면 서버 시작 시 오류로 종료한다. 개발 환경에서는 기존 기본값을 쓰고 콘솔에 경고를 남긴다.
- `server/admins.js`: `MASTER_PASSWORD = '0000'` 삭제. `seedMasterAdmin()`은 `MASTER_ADMIN_PASSWORD`가 설정되어 있고 `admin` 계정이 없을 때만 생성한다. 환경변수가 없으면 아무 일도 하지 않는다.
- 비밀번호 변경 API `PUT /api/admin/me/password` 추가 (`requireAdmin`). 본문: `{ currentPassword, newPassword }`. 현재 비밀번호가 틀리면 401, 새 비밀번호가 8자 미만이면 400.

## 4. 계정 생성 (0-3)

- `POST /api/admin/signup` 삭제 (요청 시 404).
- `POST /api/admin/accounts` 추가 (`requireAdmin` + `req.admin.isSuper`, 아니면 403). 본문: `{ username, password }`. 아이디 공백 불가, 비밀번호 8자 이상. 중복 아이디는 409. 응답은 `{ id, username }`이며 토큰을 주지 않는다. 새 계정은 항상 `is_super = false`.
- 화면:
  - `src/pages/AdminLogin.jsx`: 회원가입 모드와 전환 버튼 제거, 로그인만 남긴다.
  - 관리자 화면: 마스터에게만 "계정 만들기" 폼(아이디·초기 비밀번호)을 보인다. 모든 관리자에게 "내 비밀번호 변경" 폼을 보인다. 둘 다 `adminFetch` 사용.

## 5. 로그인 시도 제한 (0-4)

- `app.set('trust proxy', 1)` (Railway 프록시 뒤 실제 IP 사용).
- `/api/admin/login`: 제한 두 개를 순서대로 적용한다. 성공한 요청은 횟수에서 제외(`skipSuccessfulRequests`).
  - 키 `IP + 소문자 아이디`: 10분 창에 실패 5회 초과 시 429 `{ error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요' }`.
  - 키 `IP`: 10분 창에 실패 30회 초과 시 같은 429 (아이디를 바꿔 가며 시도하는 비밀번호 스프레잉 방어).
- `/api/admin/accounts`: IP 기준, 10분 창에 실패 5회.
- `/api/admin/me/password`: 로그인한 관리자 계정(`adminId`) 기준, 10분 창에 실패 5회. 같은 IP를 쓰는 다른 관리자에게 영향이 없다.
- 입력 값이 문자열이 아니면(`username`, `password`, `currentPassword`) 500이 아니라 400.
- 저장소는 메모리(단일 서버 인스턴스 전제). 서버 재시작 시 초기화되는 것은 허용한다.

## 6. CORS·보안 헤더·검색 차단 (0-5)

- API: `cors({ origin: (o, cb) => cb(null, isOriginAllowed(o, allowed)) })`.
- Socket.io: `new Server(httpServer, { cors: { origin: allowed }, allowRequest: (req, cb) => cb(null, isOriginAllowed(req.headers.origin, allowed)) })`. 웹소켓은 브라우저 CORS가 적용되지 않으므로 `allowRequest`의 Origin 검사가 실제 차단을 맡는다.
- `helmet({ contentSecurityPolicy: false })`. CSP는 1단계 이후 별도 검토.
- 검색 차단:
  - 모든 응답에 `X-Robots-Tag: noindex, nofollow`.
  - `index.html`에 `<meta name="robots" content="noindex, nofollow">`.
  - `public/robots.txt`: `User-agent: *` / `Disallow: /`.

## 7. 공개 API 이름 마스킹 (0-6)

- 대상: `GET /api/rankings`, `GET /api/official-rankings`, `GET /api/results/:sessionId`의 응답 속 아이 이름(`name` 필드).
- `optionalAdmin(req)`가 관리자를 돌려주면 원본, `null`이면 마스킹한 값을 돌려준다. 토큰이 잘못되었어도 401이 아니라 마스킹 응답.
- 규칙 (`maskName`):
  - 빈 값/1자: 그대로
  - 2자: 첫 글자 + `*` (`김수` → `김*`)
  - 3자 이상: 첫 글자 + 가운데 글자 수만큼 `*` + 끝 글자 (`김민수` → `김*수`, `남궁민호` → `남**호`)
  - 공백이 포함된 영문 이름도 같은 규칙을 문자열 전체에 적용.
- 소속·자산·배지 등 다른 필드는 그대로 둔다.
- 관리자 화면에서 원본을 보도록 `AdminRankingView.jsx`, `AdminClassDashboard.jsx`, `AdminAllResults.jsx`의 해당 `fetch`를 `adminFetch`로 바꾼다.
- 관리자 화면에서 여는 보고서·보호자 안내서는 새 탭이 관리자 로그인(sessionStorage)을 이어받아 실명으로 보인다 (`rel="opener"`, `fetchWithAdminIfAvailable`). 주소를 복사해 다른 기기·브라우저에서 열면 마스킹된다.
- 알려진 영향: 학생용 랭킹·결과·경제 보고서·보호자 가이드에서는 본인 이름도 마스킹되어 보인다. 본인 행은 지금처럼 `playerUuid`로 찾으므로 기능은 그대로 동작한다. (`playerUuid`는 랭킹 화면 링크에 노출되므로 "본인은 실명" 예외를 두지 않는다. 실명 표시는 1단계 로그인 보호 후 다시 검토.)

## 8. 테스트

- `server/security.test.js`: `maskName` 규칙별, `isOriginAllowed`(없음/허용/거부), `parseAllowedOrigins` 기본값, `assertJwtSecret`(운영+없음/짧음 → throw, 개발 → 통과).
- `server/admins.test.js`: `MASTER_ADMIN_PASSWORD` 없으면 시드를 만들지 않음, 있으면 해당 비밀번호로 생성.
- API 테스트 (기존 서버 테스트 방식을 따름):
  - `POST /api/admin/signup` → 404
  - `POST /api/admin/accounts` 비마스터 → 403, 마스터 → 201, 짧은 비밀번호 → 400
  - 로그인 실패 6회째 → 429
  - `/api/rankings` 토큰 없음 → 마스킹, 관리자 토큰 → 원본
- 프론트: `AdminLogin`에 회원가입 전환이 없는지 확인.

## 9. 배포 체크리스트 (계정 소유자)

1. Railway 변수 설정: `ADMIN_JWT_SECRET`(32자 이상 무작위), `ALLOWED_ORIGINS`(운영 도메인 목록). 필요 시 `MASTER_ADMIN_PASSWORD`.
2. 배포 직후 `admin`으로 로그인해 "비밀번호 변경"으로 비밀번호를 즉시 바꾼다. 기존 비밀번호 '0000'은 git 기록에 공개되어 있고, 시드가 기존 계정의 비밀번호를 덮어쓰지 않으므로 직접 바꾸지 않으면 그대로 남는다.
3. 비밀키 변경으로 기존 관리자 토큰은 모두 무효가 되므로 관리자들은 다시 로그인한다.
4. 배포 후 서로 다른 기기에서 로그인 제한이 따로 세지는지 확인한다 (`trust proxy` 홉 수 점검).
5. 배포 후 Supabase `admins` 테이블에서 모르는 계정(공개 가입이 열려 있던 동안 생겼을 수 있음)을 확인하고 삭제한다.

## 10. 범위 밖

CSP, 소속 마스킹, 관리자 접속 기록 보관, 쿠키 기반 인증, 사이트 전체 로그인 보호 — 1·2단계에서 다룬다.

비밀번호를 바꿔도 이미 발급된 토큰(최대 12시간)은 만료 전까지 유효하다 — 1단계 쿠키 세션 전환 때 처리한다.

### 후속 과제 (0단계 리뷰에서 발견, 1단계 로그인 보호와 함께 처리)

- `GET /api/rooms/:code`, 소켓 `join-room`·`room-updated`: 방 코드만 알면 참가자 전체 정보(이름·소속·playerUuid)가 보인다. 1단계 QR 학생 세션으로 막는다.
- `GET /api/rooms?classId=`: 팀장 이름(hostName) 노출.
- `GET /api/quiz/results/:id`, `GET /api/synergy/results/:id`: `select('*')`로 아이 이름·성별·나이가 나간다(id가 uuid라 추측은 어려움). 필요한 열만 고른다.
- `POST /api/contests/:classId/players/resolve`: 실명 존재 여부 확인에 쓰일 수 있어 요청 제한을 검토한다.
- `trust proxy` 홉 수: Railway 앞에 프록시(예: Cloudflare)를 더 두면 값을 바꿔야 한다.
- 카카오 공유: 배포 후 PC·모바일에서 공유 미리보기(썸네일)와 공유 팝업이 동작하는지 확인한다 (`robots.txt`에서 `kakaotalk-scrap`만 허용, helmet `referrerPolicy`·`crossOriginOpenerPolicy` 완화).
