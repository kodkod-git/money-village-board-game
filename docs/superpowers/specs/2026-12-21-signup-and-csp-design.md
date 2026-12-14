# 2단계 회원가입·동의·탈퇴와 CSP 설계 (C·D)

- 작성일: 2026-12-14
- 근거: `proposal/20261214_signup_and_security_followup.md` 5장(C)·6장(D)·10장
- 전제: 가입 전 권한 정리(`2026-12-14-access-cleanup-before-signup-design.md`), 1-C 이메일 인증·비밀번호 재설정(`2026-12-14-email-verification-password-reset-1c-design.md`)이 반영되어 있다.

## 1. 목표와 결정 사항

만 14세 이상이 스스로 가입하고(이메일 인증 필수), 약관·개인정보 동의를 버전과 함께 기록하고, 내 정보를 고치고 탈퇴할 수 있게 한다. 회원 정보를 다루기 시작하므로 CSP를 Report-Only로 먼저 켜고 관찰 뒤 실제 적용한다.

| 항목 | 결정 |
| --- | --- |
| 가입 회원 구분 | `users.self_signup = true`. 미인증 제한·7일 자동 삭제·약관 재동의는 가입 회원에만 적용한다. 마스터가 만든 계정은 지금처럼 동작한다 |
| 미인증 로그인 | 로그인은 되지만 "이메일 인증이 필요해요" 안내(다시 보내기·주소 바로잡기·로그아웃)만 보인다 (10장-2) |
| 공개 화면 | 지금 그대로. 퀴즈·시너지, 공유 결과 링크(이름 마스킹), QR 입장은 로그인 없이 연다 (10장-3 제안) |
| 교사 신청 | 회원 관리 목록 표시와 걸러 보기만. 메일 알림 없음. 승인은 기존 역할 변경 (10장-4) |
| 보관 기간 | 접속 기록 1년, 미인증 가입 계정 7일 (10장-5) |
| 약관·처리방침 | 초안을 쓰고 운영자 정보는 빈칸 표시. 빈칸이 남아 있으면 가입을 열 수 없다 |
| 가입 스위치 | 환경변수 `SIGNUP_ENABLED=true` **그리고** 코드 상수 `SIGNUP_READY === true`일 때만 연다 |
| CSP | 운영에서만. 기본 Report-Only, `CSP_ENFORCE=true`면 실제 적용. 개발(Vite)에는 적용하지 않는다 |

## 2. 데이터

### 2.1 마이그레이션 (`supabase/migrations/2026-12-21-signup.sql`)

1-C와 같은 방식: `IF NOT EXISTS`, 새 테이블은 `GRANT SELECT, INSERT, UPDATE, DELETE … TO service_role`과 `ENABLE ROW LEVEL SECURITY`(정책 없음). BIGSERIAL 테이블은 시퀀스 `USAGE, SELECT`도 `service_role`에 준다.

```sql
ALTER TABLE boardgame.users
  ADD COLUMN IF NOT EXISTS self_signup BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signup_role TEXT CHECK (signup_role IN ('parent', 'teacher', 'other')),
  ADD COLUMN IF NOT EXISTS affiliation TEXT,
  ADD COLUMN IF NOT EXISTS terms_version TEXT,
  ADD COLUMN IF NOT EXISTS privacy_version TEXT,
  ADD COLUMN IF NOT EXISTS marketing_agreed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS boardgame.user_consents (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('age_14', 'terms', 'privacy', 'marketing')),
  version TEXT NOT NULL,
  agreed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS user_consents_user_id_idx ON boardgame.user_consents (user_id);

CREATE TABLE IF NOT EXISTS boardgame.auth_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES boardgame.users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_events_created_at_idx ON boardgame.auth_events (created_at);
```

- `user_consents`는 "누가, 어떤 버전에, 언제" 동의했는지 남기는 기록(추가만 한다. 철회는 `withdrawn_at`).
- `users.terms_version`·`privacy_version`·`marketing_agreed_at`은 현재 상태를 빠르게 읽기 위한 사본이다. 요청마다 동의 기록을 조회하지 않고, 세션이 이미 읽는 사용자 행만으로 재동의 필요 여부를 판단한다. 동의를 기록할 때 두 곳을 함께 쓴다.

**배포 주의**: 사용자 조회 열이 늘어나므로, 마이그레이션 전에 배포하면 1-C 때처럼 관리자 로그인이 전부 깨진다. 마이그레이션은 추가만 하므로 먼저 실행해도 안전하다.

### 2.2 약관 버전 (`shared/legalVersions.js`)

```js
export const LEGAL_VERSIONS = { terms: '2026-12-21', privacy: '2026-12-21', marketing: '2026-12-21' }
export const SIGNUP_READY = false // 약관·처리방침 빈칸을 채우고 전문가 검토 뒤 true
```

서버와 화면이 같은 파일을 가져다 쓴다. 약관을 바꾸면 버전 문자열을 바꾼다.

### 2.3 저장소 어댑터 (`supabaseDb.js`, `memoryDb.js` 같은 모양)

- 사용자 필드: `selfSignup`, `signupRole`, `affiliation`, `termsVersion`, `privacyVersion`, `marketingAgreedAt`, `withdrawnAt`.
- `insertConsents(rows)`, `withdrawMarketingConsent(userId, nowIso)`(철회 안 된 marketing 행에 `withdrawn_at`).
- `insertAuthEvent({ userId, type, ip })`, `deleteAuthEventsBefore(iso)`.
- `deleteUnverifiedSignupsBefore(iso)`: `self_signup AND email_verified_at IS NULL AND withdrawn_at IS NULL AND created_at < iso` 삭제.
- `createUser`가 새 필드를 받을 수 있게 한다.

## 3. 서버

### 3.1 계정 상태와 잠금

`users.js`
- `pendingReason(user)`: 가입 회원이 아니면 `null`. 가입 회원이면 `!emailVerifiedAt` → `'verify'`, `termsVersion`·`privacyVersion`이 `LEGAL_VERSIONS`와 다르면 → `'consent'`, 아니면 `null`.
- `publicUser`에 `selfSignup`, `signupRole`, `affiliation`, `marketingAgreed`(`Boolean(marketingAgreedAt)`), `needsVerification`, `needsConsent`를 더한다.

`middleware.js`
- `requireRole(minRole, { allowPending = false } = {})`: 역할 확인 뒤, `allowPending`이 아니고 `pendingReason(req.user)`가 있으면 403 `{ code: 'EMAIL_UNVERIFIED' | 'CONSENT_REQUIRED' }`.
- `allowPending: true`를 주는 곳: `GET /me`, `POST /logout`, `POST /email/verify/send`, `PUT /me/email`, `POST /consents`. 그 밖의 모든 로그인 경로는 막힌다.
- HTTP 정책 게이트(`accessPolicy`)와 소켓: 가입 회원은 `member`라 이미 게임 경로가 막혀 있다. 교사로 승격된 가입 회원이 미인증이면 게이트의 교사 판단(`isTeacher`)에도 `pendingReason`이 없을 것을 더해 막는다.
- 미인증 가입 회원의 `PUT /me/email`은 현재 비밀번호를 묻지 않는다. 아직 메일함을 증명하지 못한 계정이고 로그인 때 비밀번호를 확인했다. 인증된 계정은 1-C대로 묻는다.

### 3.2 가입 (`server/auth/signupRoutes.js`, `/api/auth` 아래)

`GET /config` → `{ signupEnabled }` (공개).

`POST /signup` 본문: `{ email, password, displayName, signupRole?, affiliation?, consents: { age14, terms, privacy, marketing }, versions: { terms, privacy, marketing }, website }`

1. 가입이 닫혀 있으면 404 `SIGNUP_CLOSED`.
2. `website`(숨은 칸)에 값이 있으면 아무것도 하지 않고 아래 6번과 같은 202.
3. 입력 검사, 틀리면 400 `{ code: 'INVALID_INPUT', field }`: 필수 동의 3개(`age14`, `terms`, `privacy`)가 `true`, 이메일 형식, 비밀번호 8자 이상, 표시 이름 앞뒤 공백 제거 후 1~20자, `signupRole`은 없거나 `parent|teacher|other`, 소속은 40자 이하.
4. `versions.terms`·`versions.privacy`(마케팅에 동의했다면 `versions.marketing`도)가 `LEGAL_VERSIONS`와 다르면 400 `CONSENT_OUTDATED`.
5. 202 `{ message: '메일함을 확인해 주세요' }`로 먼저 응답한다.
6. 응답 뒤 처리(실패는 로그만):
   - **새 주소**: `role='member'`, `self_signup=true`, `username` 없이 계정 생성 → 동의 기록(`age_14`, `terms`, `privacy`, 동의했다면 `marketing`)과 사용자 행의 버전 사본 → `signup` 접속 기록 → 인증 메일.
   - **미인증 가입 계정의 주소**: 비밀번호·이름·역할·소속·동의를 새 입력으로 덮어쓰고 인증 메일을 다시 보낸다. 덮어쓸 때 그 계정의 세션과 인증 토큰을 모두 지운다 (남의 주소로 먼저 가입해 둔 사람의 세션이 남지 않게). 중지·탈퇴한 계정은 덮어쓰지 않고 "이미 가입된" 메일로 간다.
   - **첫 인증**: 가입 계정이 처음 이메일을 인증하면 기존 세션을 모두 끊는다. 인증 뒤 다시 로그인해야 한다.
   - **그 밖에 이미 쓰는 주소**: 아무것도 바꾸지 않고 "이미 가입된 주소예요" 메일(비밀번호 재설정 링크 안내, `/forgot-password` 주소)을 보낸다. 탈퇴 계정은 이메일이 비어 있어 여기 걸리지 않는다.
   - 동시 가입으로 23505가 나면 "이미 쓰는 주소"로 처리한다.
- 요청 제한: IP당 1시간 10회, IP+이메일 10분 3회(성공도 센다). 1시간 창은 `createLimiter`에 `windowMs` 옵션을 더해 만든다.
- 메일 본문: `signupExistingMail({ resetLink })`를 `templates.js`에 더한다. 가입 인증은 1-C의 `verifyEmailMail`을 쓴다.

### 3.3 내 정보·동의·탈퇴 (`server/auth/accountRoutes.js`, `/api/auth` 아래, 로그인 필요)

| 경로 | 동작 |
| --- | --- |
| `PUT /me/profile` | `{ displayName, signupRole?, affiliation? }` 검사(3.2와 같은 규칙) 후 수정, 세션 캐시 비우기. 200 `{ user }` |
| `PUT /me/marketing` | `{ agreed }`. `true`면 marketing 동의 행 추가와 `marketing_agreed_at` 기록, `false`면 철회 처리와 `marketing_agreed_at = null`. 200 `{ user }` |
| `POST /consents` (`allowPending`) | `{ terms, privacy }` 버전이 현재 버전과 같아야 한다(아니면 400 `CONSENT_OUTDATED`). 동의 기록과 버전 사본 갱신. 204 |
| `POST /me/withdraw` | `{ currentPassword }` 확인(없으면 400 `PASSWORD_REQUIRED`, 틀리면 400 `WRONG_PASSWORD`). 마지막 활성 마스터면 409 `LAST_MASTER`. 처리 뒤 쿠키 삭제, 204 |

- 탈퇴 요청 제한: 계정당 10분 5회.
- `users.withdraw(id, now)`: `email`, `username`, `affiliation`, `signup_role`, `terms_version`, `privacy_version`, `marketing_agreed_at` → null, `display_name` → `'탈퇴한 회원'`, `password_hash` → `''`, `withdrawn_at`·`deactivated_at` → 지금. 이어서 marketing 동의 철회, `emailTokens.revokeAll`, `sessions.deleteUserSessions`·`evictUser`, `withdraw` 접속 기록. 행은 지우지 않는다(수업 작성자 등 참조 유지).
- 마지막 활성 마스터 검사는 `userAdminRoutes.js`의 `isLastActiveMaster`를 `users.js`로 옮겨 함께 쓴다.

### 3.4 회원 관리(마스터)

- 목록 응답의 각 사용자에 `selfSignup`, `signupRole`, `emailVerified`, `withdrawnAt`을 더한다.
- 탈퇴한 계정의 역할 변경·비활성화 요청은 409 `WITHDRAWN`.
- 역할 변경·비활성화에 `role_change`, `deactivate` 접속 기록.

### 3.5 접속 기록 (`server/auth/authEvents.js`)

`createAuthEvents({ db })` → `record(type, { userId = null, ip = null })`. 저장 실패는 로그만 남기고 요청을 막지 않는다(await하지 않는다).

| type | 위치 |
| --- | --- |
| `login_ok`, `login_fail` | `/login` (계정이 없으면 `userId` 없음) |
| `signup`, `email_verified` | 가입, `/email/verify` |
| `password_reset`, `password_change` | 재설정 확인, `/me/password` |
| `role_change`, `deactivate`, `withdraw` | 회원 관리, 탈퇴 |

이메일·입력한 아이디·비밀번호는 기록하지 않는다.

### 3.6 정리 작업

`server/index.js`의 `pruneSessions`(시작 때와 하루 한 번)에 더한다. 각각 따로 `.catch`로 로그만.
- `deleteAuthEventsBefore(지금 - 365일)`
- `deleteUnverifiedSignupsBefore(지금 - 7일)`

## 4. 화면

### 4.1 가입 (`/signup`, 공개)

한 화면에 위에서 아래로:
1. **나이 확인**: "만 14세 이상입니다" 필수 체크. "만 14세 미만이에요" 버튼을 누르면 폼 대신 "만 14세 미만은 가입할 수 없어요. 보호자와 함께 학원으로 문의해 주세요"와 "홈으로".
2. **동의**: "전체 동의"(필수·선택 모두 켜고 끔) + `[필수] 이용약관` · `[필수] 개인정보 수집·이용` · `[선택] 소식·마케팅 수신`. 항목마다 "보기" 링크(`/terms`, `/privacy`, 새 탭).
3. **정보 입력**: 이메일, 비밀번호, 비밀번호 확인, 표시 이름, 역할(선택: 학부모·교사·기타), 소속(선택). 교사를 고르면 "교사 권한은 학원 확인 후 부여돼요".
- 숨은 칸 `website`: 화면 밖 위치, `tabIndex={-1}`, `autoComplete="off"`, `aria-hidden`.
- 필수 동의와 입력이 갖춰지기 전에는 "가입하기" 비활성. 비밀번호 확인이 다르면 제출하지 않고 안내.
- 202 → "메일함을 확인해 주세요" 화면(입력한 주소, 스팸함 안내, 24시간 안에 링크를 눌러야 한다는 안내, "로그인으로").
- 400 `CONSENT_OUTDATED` → "약관이 바뀌었어요. 새로고침해 주세요". 그 밖의 400은 서버 문구.
- `GET /api/auth/config`가 `signupEnabled: false`면 "회원가입은 준비 중이에요"만.

### 4.2 로그인 화면

가입이 열려 있으면 "계정은 마스터 관리자에게…" 문구 대신 "회원가입" 링크. 아이디 칸 이름은 "아이디 또는 이메일". 아래에 "이용약관 · 개인정보 처리방침" 링크.

### 4.3 가입 회원 안내 (`RouteGate`)

`member` 이상 잠금(`member`, `classOrMember`, `classOrTeacher`의 로그인 경로, 관리자 화면)에서 `user.needsVerification` 또는 `user.needsConsent`면 원래 화면 대신:
- **`PendingVerification`**: "이메일 인증이 필요해요", 받은 주소, "인증 메일 다시 보내기", "주소 바로잡기"(이메일 칸 → `PUT /me/email`, 성공하면 새 주소로 인증 메일), "로그아웃".
- **`PendingConsent`**: "약관이 바뀌었어요", 바뀐 항목 링크, 동의 체크 2개, "동의하고 계속"(`POST /consents` → `refresh()`), "로그아웃".
- 입장권으로 열리는 경우(`classOrMember`·`classOrTeacher`에서 입장권이 있음)와 공개 화면은 이 안내에 걸리지 않는다.

### 4.4 내 정보 (`/account`, 잠금 `member`)

- 표시 이름, 역할·소속 수정. 소식 수신 동의 토글(언제든 철회).
- 비밀번호 변경·이메일 변경: `AdminSettings.jsx`의 `PasswordForm`·`EmailForm`을 내보내 그대로 쓴다.
- "회원 탈퇴": 펼치면 "탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요" + 현재 비밀번호 + "탈퇴하기". 성공하면 `refresh()` 후 `/`.
- 홈페이지 상단(로그인 상태)과 관리자 설정 화면에 "내 정보" 링크.

### 4.5 회원 관리 (`UserManagement.jsx`)

- 행 배지: `가입 회원`, `교사 신청`(`signupRole==='teacher'`이고 `role==='member'`), `미인증`(이메일 있고 미인증), `탈퇴`.
- 위쪽 걸러 보기: 전체 / 교사 신청 / 탈퇴 포함 여부(기본은 탈퇴 제외).
- 탈퇴한 행은 역할 변경·비활성화 버튼을 숨긴다.

### 4.6 약관·처리방침 (`/terms`, `/privacy`, 공개)

- `src/pages/legal/TermsPage.jsx`, `PrivacyPage.jsx`. 위에 버전·시행일(`LEGAL_VERSIONS`)과 "초안 — 전문가 검토 전" 표시(`SIGNUP_READY`가 false일 때).
- 운영자 정보는 `<Blank>운영자 입력 필요: 학원명</Blank>` 같은 노란 강조 빈칸으로 둔다.
- 처리방침에 담는 내용: 회원 정보(항목·목적·보유기간·파기), 게임·퀴즈·대회에서 처리하는 아이 정보와 보호자 동의는 수강 신청 단계에서 받는다는 점, 처리 위탁·국외 이전(Resend 메일 발송, Supabase DB, Railway 서버, 카카오 공유. 각 서버 위치는 빈칸으로 확인 요청), 제3자 제공 없음, 보유기간(접속 기록 1년, 미인증 가입 계정 7일, 탈퇴 시 식별 정보 즉시 삭제), 안전성 확보 조치, 이용자 권리와 행사 방법(내 정보·탈퇴 화면), 개인정보 보호책임자(빈칸).
- 약관에 담는 내용: 목적, 가입 자격(만 14세 이상), 계정 관리 책임, 서비스 내용과 변경, 금지 행위, 탈퇴와 이용 제한, 책임 제한, 약관 변경과 재동의, 문의처(빈칸).
- 홈페이지 하단(`HomeFooter`), 로그인·가입 화면에 링크.
- **빈칸 잠금**: `src/pages/legal/legal.test.jsx`가 `SIGNUP_READY === true`인데 두 화면에 빈칸이 남아 있으면 실패한다.

## 5. CSP (D)

### 5.1 정책 (`server/csp.js`)

`buildCspDirectives({ appOrigin })`:

```
default-src 'self';
script-src 'self' https://developers.kakao.com https://t1.kakaocdn.net;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net;
font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net;
img-src 'self' data: blob: https:;
connect-src 'self' wss://<APP_ORIGIN의 호스트> https://*.kakao.com;
frame-src https://*.kakao.com;
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';
report-uri /api/csp-report
```

- `script-src`에 `'unsafe-inline'`은 넣지 않는다.
- `connect-src`의 `wss://` 주소는 오래된 Safari가 `'self'`를 웹소켓에 적용하지 않아서 따로 적는다.

### 5.2 적용

- `server/index.js`의 helmet 설정: 운영(`NODE_ENV === 'production'`)이면 `contentSecurityPolicy: { directives, reportOnly: process.env.CSP_ENFORCE !== 'true', useDefaults: false }`, 아니면 `false`.
- 관찰 뒤 `CSP_ENFORCE=true`만 넣으면 실제 적용된다(코드 수정 없음).

### 5.3 위반 보고 (`POST /api/csp-report`)

- 공개 경로. 정책 표(`accessPolicy`)에 public으로 등록. IP당 10분 60회.
- `application/csp-report`(`{ 'csp-report': {...} }`)와 `application/reports+json`(배열) 모두 받는다. 본문 최대 16KB.
- 로그 한 줄: `CSP violation: <effective-directive> | <blocked-uri> | <document-uri의 경로만>`. 쿼리·해시는 잘라 낸다(토큰 노출 방지). 응답 204.

### 5.4 관찰 대상

홈페이지, 로그인·가입, 게임 한 판, 결과 보고서, 카카오 공유(모바일·PC), 퀴즈·시너지, 관리자 화면. 카카오 SDK가 실제로 부르는 도메인(`*.kakao.com`, `*.kakaocdn.net`)을 위반 로그로 확정해 정책에 반영한 뒤 실제 적용한다.

## 6. 테스트

- 서버
  - 가입: 새 주소·이미 쓰는 주소·미인증 가입 주소 덮어쓰기·숨은 칸·스위치 꺼짐에서 응답이 같고, 메일 내용이 경우별로 맞는지. 응답이 메일 발송보다 먼저 오는지. 필수 동의 누락·버전 불일치·입력 오류.
  - 잠금: 미인증·재동의 필요 가입 회원이 `allowPending` 경로만 쓸 수 있는지. 마스터가 만든 미인증 교사는 영향이 없는지(회귀).
  - 내 정보·마케팅 동의·철회, 재동의, 탈퇴(식별 정보 삭제, 로그인 불가, 세션·토큰 삭제, 마지막 마스터 거부).
  - 정리 작업: 7일 지난 미인증 가입 계정과 1년 지난 접속 기록만 지우는지.
  - 접속 기록: 이벤트별 기록, 저장 실패에도 요청 성공.
  - CSP: 운영·개발 헤더 차이, `CSP_ENFORCE`에 따른 헤더 이름. 보고 경로 두 형식, 로그에 쿼리 없음.
  - `accessPolicy.test.js`의 `ALL_ROUTES`에 새 경로 추가.
- 화면: 가입(14세 미만, 전체 동의, 필수 없이 제출 불가, 완료, 준비 중), 안내 두 가지, `/account`(탈퇴 포함), 회원 관리 배지·걸러 보기, 약관 화면, 로그인·하단 링크, 빈칸 잠금.

## 7. 배포

1. Supabase에서 `2026-12-21-signup.sql` 실행. **배포 전에 반드시** (2.1 배포 주의).
2. 배포. `SIGNUP_ENABLED`는 넣지 않는다 → 가입 닫힘, CSP는 Report-Only.
3. 배포 직후 관리자 로그인, 홈페이지, 게임 한 판, 카카오 공유를 확인한다.
4. 1주 동안 CSP 위반 로그를 보고 정책을 고친 뒤 Railway에 `CSP_ENFORCE=true`.
5. 계정 소유자가 약관·처리방침 빈칸을 채우고 전문가 검토를 받는다 → `SIGNUP_READY = true` 커밋 → Railway에 `SIGNUP_ENABLED=true`.
6. 가입을 연 뒤 확인: 가입 → 인증 → 홈페이지, 이미 가입된 주소로 가입 시도 메일, 미인증 로그인 안내, 탈퇴.

## 8. 범위 밖

- 아이 정보 정기 삭제 작업과 수강 신청서 보호자 동의(5.5): 운영 절차와 별도 작업.
- 입장권 즉시 회수(7장): 미루기로 결정.
- CAPTCHA: 남용이 보이면 검토.
- 마스터가 만든 계정의 약관 동의: 학원이 직접 관리하는 계정이라 대상이 아니다.

### 알려진 위험(감수)

- 가입 후 같은 비밀번호로 로그인을 시도하면 그 주소에 인증된 계정이 있는지 알 수 있다. 미인증 로그인을 허용한 결정의 대가이며, 가입 요청 제한(IP당 1시간 10회)으로 대량 조회는 어렵다.
- 마지막 마스터 확인은 원자적이지 않아, 두 마스터가 동시에 탈퇴하거나 강등하면 마스터가 0명이 될 수 있다. 관리자 경로와 같은 수준이다.
- 미인증 가입 계정은 그 주소를 최대 7일간 점유한다. 같은 주소로 바꾸려는 기존 계정은 인증할 때 409를 받는다.
