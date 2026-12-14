# 보안 강화 1-C단계 — 이메일 인증과 비밀번호 재설정 설계

- 작성일: 2026-12-14
- 근거: `proposal/20261214_signup_and_security_followup.md` 4장, 1-A 설계(`2026-12-10-auth-foundation-1a-design.md`)
- 전제: 1-A(통합 `users`, 세션 쿠키 `mv_session`, `users.js`·`sessions.js`·저장소 어댑터), 가입 전 권한 정리(`2026-12-14-access-cleanup-before-signup-design.md`)가 반영되어 있다.

## 1. 목표와 결정 사항

계정의 이메일을 인증할 수 있게 하고, 인증된 이메일로 비밀번호를 스스로 재설정할 수 있게 한다. 2단계(회원가입)의 가입 인증 메일도 이 기반을 쓴다.

| 항목 | 결정 |
| --- | --- |
| 메일 발송 | Supabase Auth 메일은 쓰지 않는다. 서버가 Resend HTTP API로 직접 보낸다 |
| 발신 주소 | 계정 소유자의 도메인. 주소는 환경변수 `MAIL_FROM`으로 받는다 |
| 운영 환경변수 누락 | `RESEND_API_KEY`, `MAIL_FROM`, `APP_ORIGIN` 중 하나라도 없으면 서버가 시작하지 않는다 (0단계·1-B와 같음) |
| 토큰 저장 | DB 테이블 `user_email_tokens`에 SHA-256만 저장한다 (세션과 같은 방식). 한 번만 쓸 수 있고, 같은 목적의 새 토큰을 만들면 이전 토큰은 지운다 |
| 기존 계정 | 모두 미인증으로 시작한다. 인증은 권장만 하고 강제하지 않는다 |
| 아이디만 있는 계정 | 스스로 재설정할 수 없다. 마스터 초기화도 없다 (1-A 결정 유지) |

## 2. 메일 발송 (`server/mail/`)

### 2.1 설정 (`server/mail/config.js`)

`resolveMailConfig(env = process.env)` → `{ mode, apiKey, from, appOrigin }`

- 운영(`NODE_ENV === 'production'`): `mode: 'resend'`. `RESEND_API_KEY`, `MAIL_FROM`, `APP_ORIGIN`이 비어 있으면 예외를 던진다. `APP_ORIGIN`이 `https://`로 시작하지 않아도 예외. 끝의 `/`는 떼어 낸다.
- 그 밖: `mode: 'memory'`. `APP_ORIGIN` 기본값 `http://localhost:5173`.
- `server/index.js`는 시작할 때 한 번 부른다. 예외가 나면 서버가 뜨지 않는다.

### 2.2 발송기 (`server/mail/mailer.js`)

`createMailer({ config, fetchImpl = fetch })` → `{ send({ to, subject, text, html }), sent }`

- `resend` 모드: `POST https://api.resend.com/emails`, 헤더 `Authorization: Bearer <apiKey>`, `Content-Type: application/json`, 본문 `{ from, to: [to], subject, text, html }`. 응답이 2xx가 아니면 상태 코드를 담은 예외를 던진다. 응답 본문에 키가 섞일 수 없으므로 로그에는 상태 코드만 남긴다.
- `memory` 모드: 보내지 않고 `sent` 배열에 쌓고, 콘솔에 받는 사람과 제목, 본문의 링크를 찍는다. 테스트는 `sent`로 확인한다.

### 2.3 메일 내용 (`server/mail/templates.js`)

순수 함수. 각각 `{ subject, text, html }`을 돌려준다. 한국어 짧은 본문, 추적 픽셀·외부 이미지 없음. HTML 안의 값은 이스케이프한다.

| 함수 | 받는 사람 | 내용 |
| --- | --- | --- |
| `verifyEmailMail({ link })` | 인증할 주소 | 이메일 인증 링크, 24시간 유효 |
| `changeEmailMail({ link })` | 새 주소 | 이메일 변경 인증 링크, 24시간 유효. 인증해야 바뀐다 |
| `emailChangeNoticeMail({ newEmail })` | 이전 주소 | 이메일 변경이 요청되었다는 알림. 본인이 아니면 비밀번호를 바꾸라는 안내 |
| `resetPasswordMail({ link })` | 인증된 주소 | 비밀번호 재설정 링크, 30분 유효. 요청하지 않았으면 무시하라는 안내 |

### 2.4 링크

`buildEmailLink(appOrigin, path, token)` → `${appOrigin}${path}?token=${encodeURIComponent(token)}`

- 경로: `/verify-email`, `/reset-password`.
- 요청의 Host 헤더는 쓰지 않는다. Host를 조작해 재설정 링크를 공격자 도메인으로 보내는 공격을 막기 위해서다. 그래서 QR용 `buildJoinUrl`과는 별개다.

### 2.5 발송 실패

- 서버 로그에 남긴다.
- 로그인한 본인의 요청(인증 메일, 이메일 변경)은 503 `MAIL_FAILED` "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요".
- 비밀번호 재설정 요청은 계정 존재 여부를 숨겨야 하므로 실패해도 202 그대로(3.3).

## 3. 데이터와 토큰

### 3.1 마이그레이션 (`supabase/migrations/2026-12-14-email-tokens.sql`)

```sql
ALTER TABLE boardgame.users ADD COLUMN email_verified_at TIMESTAMPTZ;

CREATE TABLE boardgame.user_email_tokens (
  id TEXT PRIMARY KEY,              -- 토큰의 SHA-256 (hex). 원본은 저장하지 않는다
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  email TEXT NOT NULL,              -- 이 토큰이 확인하는 주소 (이메일 변경이면 새 주소)
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_email_tokens_user_id_idx ON boardgame.user_email_tokens (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.user_email_tokens TO service_role;
ALTER TABLE boardgame.user_email_tokens ENABLE ROW LEVEL SECURITY;
```

- 정책은 두지 않는다. 서비스 롤만 접근한다 (`2026-12-10-users-and-sessions.sql`의 `user_sessions`와 같은 GRANT·RLS 구문).
- `supabase/schema.sql`에는 1-A 인증 테이블도 들어 있지 않으므로 반영하지 않는다. 마이그레이션 파일이 기준이다.

### 3.2 저장소 어댑터

`server/auth/supabaseDb.js`와 테스트용 `server/auth/memoryDb.js`가 같은 모양을 지킨다.

- 사용자 필드 `emailVerifiedAt` ↔ 열 `email_verified_at` (`USER_COLUMNS`, `USER_FIELD_TO_COLUMN`, `toUser`, `USER_DEFAULTS`에 추가).
- `insertEmailToken({ id, userId, purpose, email, expiresAt })`
- `deleteUnusedEmailTokens(userId, purpose)`: `used_at IS NULL`인 같은 목적의 토큰을 지운다.
- `consumeEmailToken(id, purpose, nowIso)`: `id`가 같고, `purpose`가 같고, `used_at IS NULL`이고, `expires_at > nowIso`인 행 하나의 `used_at`을 `nowIso`로 바꾸고 `{ userId, email }`을 돌려준다. 맞는 행이 없으면 `null`. Supabase에서는 조건부 `update(...).select().maybeSingle()` 한 번으로 처리해, 같은 링크를 동시에 두 번 눌러도 한 번만 성공한다.
- `deleteExpiredEmailTokens(nowIso)`: `expires_at <= nowIso`인 행을 지운다.

### 3.3 토큰 서비스 (`server/auth/emailTokens.js`)

`createEmailTokenService({ db, now = () => Date.now() })`

- `TOKEN_TTL_MS = { verify_email: 24시간, reset_password: 30분 }`
- `issue(userId, purpose, email)` → 원본 토큰 문자열
  1. `deleteUnusedEmailTokens(userId, purpose)`
  2. `crypto.randomBytes(32).toString('base64url')`
  3. `insertEmailToken({ id: hashToken(token), ... })` (`hashToken`은 `sessions.js`의 것을 쓴다)
- `consume(token, purpose)` → `{ userId, email }` 또는 `null`. 문자열이 아니거나 길이가 43자가 아니거나 base64url 문자가 아니면 DB를 읽지 않고 `null`.
- `revokeAll(userId)`: 그 계정의 미사용 토큰을 모든 목적에서 지운다. 비밀번호 변경·재설정, 이메일 지우기 때 부른다.
- `pruneExpired()`: `deleteExpiredEmailTokens`. `server/index.js`에서 서버 시작 때 세션 정리(`sessions.pruneExpired`)와 함께 부른다.

### 3.4 계정 서비스 (`server/auth/users.js`)

- `publicUser`에 `emailVerified: Boolean(user.email && user.emailVerifiedAt)`를 추가한다. 화면은 이 값만 본다.
- `findActiveByEmail(email)`: 소문자 정규화 후 찾고, 비활성 계정이면 `null`.
- `confirmEmail(id, email, now = new Date())`: `email`(정규화)과 `emailVerifiedAt`을 함께 바꾼다. 다른 계정이 그 주소를 쓰면 저장소가 23505를 던진다.
- `updateEmail(id, email)`은 지우기(`null`) 전용으로 남기고, 지울 때 `emailVerifiedAt`도 `null`로 만든다.
- 마스터가 회원 관리에서 만든 계정의 이메일은 미인증으로 시작한다.

## 4. API (`/api/auth`, `server/auth/routes.js`)

정책 표에서 `/api/auth`는 이미 public이다. 로그인이 필요한 경로는 지금처럼 라우터 안에서 `requireRole('member')`로 확인한다. `createAuthRouter`에 `mailer`, `mailConfig`(링크용 `appOrigin`), `emailTokens`, 그리고 아래 제한기를 주입한다.

### 4.1 경로

| 메서드·경로 | 로그인 | 본문 | 동작과 응답 |
| --- | --- | --- | --- |
| `POST /email/verify/send` | 필요 | — | 내 현재 이메일로 `verifyEmailMail`을 보낸다. 202. 이메일이 없으면 400 `NO_EMAIL`, 이미 인증됐으면 400 `ALREADY_VERIFIED`, 발송 실패 503 `MAIL_FAILED` |
| `POST /email/verify` | 불필요 | `{ token }` | `consume(token, 'verify_email')` → 계정이 없거나 비활성이면 400 → `confirmEmail` → `sessions.evictUser` → 200 `{ email }`. 토큰이 틀리거나 만료·사용됐으면 400 `INVALID_TOKEN`. 주소를 다른 계정이 쓰고 있으면 409 `EMAIL_TAKEN` |
| `PUT /me/email` | 필요 | `{ email, currentPassword? }` | 4.2 |
| `POST /password-reset/request` | 불필요 | `{ email }` | 4.3 |
| `POST /password-reset/confirm` | 불필요 | `{ token, newPassword }` | 4.4 |

### 4.2 `PUT /me/email` (1-A 동작 변경)

- `email === ''`(지우기): 지금처럼 아이디가 있는 계정만 가능. 바로 지우고 인증 상태도 비운다. 200 `{ user }`. 그 계정의 미사용 토큰도 모두 지운다(`revokeAll`).
- 형식이 틀리면 400 (지금과 같음).
- 새 주소(정규화 후 지금 주소와 다름): 바로 바꾸지 않는다.
  0. 본문의 `currentPassword`를 확인한다. 없으면 400 `PASSWORD_REQUIRED`, 틀리면 400 `WRONG_PASSWORD`. 이메일은 비밀번호 재설정 수단이므로, 세션만 가진 사람이 주소를 바꿔 계정을 가져가지 못하게 하기 위해서다. 같은 주소로 다시 보내기와 지우기는 묻지 않는다.
  1. `issue(userId, 'verify_email', newEmail)` → `changeEmailMail`을 새 주소로 보낸다. 실패하면 503 `MAIL_FAILED`.
  2. 지금 주소가 있으면 `emailChangeNoticeMail`을 지금 주소로 보낸다. 이 알림의 실패는 로그만 남긴다.
  3. 202 `{ pendingEmail }`.
- 지금 주소와 같고 미인증: `verifyEmailMail`을 다시 보낸다. 202 `{ pendingEmail }`.
- 지금 주소와 같고 인증됨: 400 `ALREADY_VERIFIED`.
- **미리 중복 확인을 하지 않는다.** 가입이 열리면 누구나 이 API로 가입 여부를 떠볼 수 있기 때문이다. 중복은 인증할 때 409로 드러난다.

### 4.3 `POST /password-reset/request`

- `email`이 문자열이 아니거나 형식이 틀리면 400 "이메일 형식이 올바르지 않습니다". 형식 검사는 계정 존재와 무관하므로 가입 여부가 드러나지 않는다.
- 응답: 항상 202 `{ message: '가입된 인증 이메일이면 재설정 메일을 보냈어요' }`.
- 응답을 먼저 보내고, 발송은 기다리지 않는다. 발송 시간 차이로 가입 여부를 알아내지 못하게 하기 위해서다.
  - `findActiveByEmail(email)` → 계정이 있고 `emailVerified`이면 `issue(userId, 'reset_password', email)` → `resetPasswordMail`. 실패는 로그만 남긴다.

### 4.4 `POST /password-reset/confirm`

1. `newPassword`가 `MIN_PASSWORD_LENGTH` 미만이면 400. **토큰을 쓰기 전에** 확인해 링크가 소모되지 않게 한다.
2. `consume(token, 'reset_password')` → 없으면 400 `INVALID_TOKEN`.
3. 계정이 없거나 비활성이면 400 `INVALID_TOKEN`.
3-1. 계정의 이메일이 인증 상태가 아니거나 토큰의 주소와 다르면 400 `INVALID_TOKEN`(링크가 나간 뒤 주소가 바뀐 경우).
4. `updatePassword` → `emailTokens.revokeAll(userId)` → `sessions.deleteUserSessions(userId)`(예외 없이 전부) → `sessions.evictUser(userId)` → 204.

### 4.5 요청 제한

`server/security.js`의 `createLimiter` keyGenerator에 `key: 'ip+email'`을 추가한다: `${ip}|${String(req.body?.email ?? '').trim().toLowerCase()}`.

| 경로 | 제한 (창 10분) |
| --- | --- |
| `POST /email/verify/send`, `PUT /me/email` | 계정(`user`) 3회, 성공도 센다. 두 경로가 한 제한기를 같이 쓴다 |
| `POST /password-reset/request` | IP 10회 + IP·이메일 3회, 성공도 센다 |
| `POST /email/verify`, `POST /password-reset/confirm` | IP 30회 |

### 4.6 토큰 노출 방지

- 토큰은 항상 POST 본문으로 받는다. 메일 보안 검사기가 링크를 미리 열어도 서버에서 토큰이 소모되지 않는다.
- 서버가 `/verify-email`, `/reset-password` 화면(HTML)을 내보낼 때 `Referrer-Policy: no-referrer`를 붙인다 (`server/index.js`, 정적 파일 처리보다 앞). 사이트 전체는 카카오 공유 때문에 `strict-origin-when-cross-origin`을 유지한다.

## 5. 화면

### 5.1 새 화면 (로그인 없이 열림, `src/App.jsx`에 RouteGate 없이 추가)

`LoginPage.module.css` 스타일을 재사용한다.

| 경로 | 파일 | 내용 |
| --- | --- | --- |
| `/forgot-password` | `src/pages/ForgotPasswordPage.jsx` | 이메일 입력 → 결과와 관계없이 "가입된 인증 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요". 아래에 "아이디로만 로그인하는 계정은 관리자에게 문의해 주세요" 안내와 `/login` 링크 |
| `/reset-password` | `src/pages/ResetPasswordPage.jsx` | 새 비밀번호 두 번 입력(8자 이상, 같아야 함) → 성공 "비밀번호를 바꿨어요" + `/login` 링크. 400 `INVALID_TOKEN`이면 "링크가 만료되었어요" + `/forgot-password` 링크 |
| `/verify-email` | `src/pages/VerifyEmailPage.jsx` | 열리면 바로 `POST /api/auth/email/verify` → 성공 "이메일을 인증했어요". 실패 "링크가 만료되었어요", 409면 "이미 다른 계정이 쓰는 주소예요". 로그인 상태면 "인증 메일 다시 보내기" 버튼 |

- 두 링크 화면은 처음 그릴 때 `?token=`을 읽어 상태에 담고, 바로 `navigate(pathname, { replace: true })`로 주소창에서 지운 뒤 POST한다. 토큰이 없으면 `/verify-email`은 "링크가 올바르지 않아요", `/reset-password`는 "링크가 만료되었어요"(다시 받기 링크)를 보여 준다.
- `/verify-email` 성공 후 로그인 상태면 `AuthProvider.refresh()`로 사용자 정보를 다시 받는다.
- `/login`(`LoginPage.jsx`)에 "비밀번호를 잊었어요" 링크(`/forgot-password`)를 추가한다.

### 5.2 관리자 설정 (`src/pages/AdminSettings.jsx`의 `EmailForm`)

- 새 주소로 바꿀 때 쓰는 '비밀번호 확인' 칸(현재 비밀번호).
- 이메일 칸 옆에 "인증됨" / "미인증" 표시.
- 미인증이면 "인증 메일 보내기" 버튼 → `POST /api/auth/email/verify/send` → "메일을 보냈어요. 메일함을 확인해 주세요".
- 새 주소 저장 결과가 202이면 "새 주소로 인증 메일을 보냈어요. 메일의 링크를 누르면 바뀌어요"를 보여 주고, 칸에는 지금 주소를 그대로 둔다.
- 503이면 서버 문구를 그대로 보여 준다.

### 5.3 인증 안내

- 관리자 화면(`src/pages/AdminDashboard.jsx`) 위쪽에, 로그인한 사용자의 `emailVerified`가 `false`이면 "이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요" 안내와 "설정으로" 버튼(설정 섹션으로 이동)을 보여 준다. 강제하지 않는다.
- `AuthProvider`의 `user`는 서버의 `publicUser`를 그대로 받으므로 `emailVerified`가 따라온다.

## 6. 테스트

### 6.1 서버

- `server/mail/config.test.js`: 운영에서 세 값 중 하나가 없으면 예외, `APP_ORIGIN`이 https가 아니면 예외, 끝 `/` 제거, 개발 기본값.
- `server/mail/mailer.test.js`: memory 모드는 `sent`에 쌓음. resend 모드는 fetch 목으로 URL·헤더·본문 확인, 2xx가 아니면 예외.
- `server/mail/templates.test.js`: 링크 포함, HTML 이스케이프, 외부 이미지 없음.
- `server/auth/emailTokens.test.js`: 발급 후 사용 성공, 재사용 거부, 만료 거부, 목적 불일치 거부, 새 토큰 발급 시 이전 토큰 거부, 형식이 이상한 토큰은 DB를 읽지 않음, 저장된 id가 원본이 아닌 해시.
- `server/auth/supabaseDb.test.js`: 새 열 매핑(`toUser`, `toUserRow`).
- `server/auth/routes.test.js` (기존처럼 `memoryDb` + memory mailer):
  - 인증 메일 발송: 이메일 없음 400, 이미 인증 400, 정상 202와 메일 1통, 발송 실패 503
  - 인증: 정상 200과 `emailVerified: true`, 같은 토큰 두 번째 400, 만료 400, 다른 계정이 그 주소를 가져가면 409
  - 이메일 변경: 202이고 주소는 그대로, 새 주소와 이전 주소에 메일, 인증 후 주소 변경, 지우기는 바로 반영
  - 재설정 요청: 없는 이메일·미인증 이메일·비활성 계정 모두 202이고 메일 없음, 인증된 이메일은 202이고 메일 1통
  - 재설정 확인: 짧은 비밀번호는 400이고 토큰이 남아 있음, 정상 204이고 새 비밀번호로 로그인, 그 계정의 세션 전부 삭제, 같은 토큰 두 번째 400
  - `/me` 응답에 `emailVerified`
- `server/security.test.js`: `ip+email` 키.

### 6.2 화면

- `ForgotPasswordPage`, `ResetPasswordPage`, `VerifyEmailPage` 테스트: 토큰을 주소창에서 지우는지, 성공·실패 문구, 비밀번호 불일치.
- `LoginPage.test.jsx`: "비밀번호를 잊었어요" 링크.
- `AdminSettings` 테스트: 인증 표시, 보내기 버튼, 202 안내.
- `AdminDashboard` 테스트: 미인증이면 안내, 인증이면 없음.
- `App.test.jsx`: 비로그인으로 세 경로가 열림.

## 7. 배포

순서를 지켜야 한다. 3번 전에 배포하면 서버가 시작하지 않는다.

**2번(마이그레이션) 전에 배포하면 서버는 정상으로 뜬 것처럼 보이지만 관리자 인증이 전부 깨진다.** 사용자 조회 열에 `email_verified_at`이 들어가므로, 열이 없으면 로그인은 500, 이미 로그인한 교사·마스터는 조용히 로그아웃된 것처럼 401이 된다. 헬스체크로는 드러나지 않으니 배포 직후 관리자 로그인을 직접 확인한다. 마이그레이션은 추가만 하므로(`IF NOT EXISTS`) 지금 운영 중인 이전 코드 앞에서 먼저 실행해도 안전하다.

1. 계정 소유자: Resend 가입, 발신 도메인 등록, DNS에 SPF·DKIM 레코드 추가, 도메인 인증 확인. 무료 요금제 발송 한도 확인.
2. Supabase SQL 편집기에서 `2026-12-14-email-tokens.sql` 실행.
3. Railway에 `RESEND_API_KEY`, `MAIL_FROM`(예: `머니빌리지 <no-reply@발신도메인>`), `APP_ORIGIN`(운영 주소, `https://…`) 입력. 키 값은 채팅이나 코드에 붙여 넣지 않는다.
4. 배포.
5. 배포 후 확인: 설정에서 인증 메일 받기 → 링크로 인증 → "인증됨" 표시, 로그아웃 후 비밀번호 재설정 → 새 비밀번호로 로그인, 이메일 변경 → 이전 주소 알림과 새 주소 인증.
6. 공지: 기존 교사는 설정에서 이메일을 등록·인증해 둘 것. 아이디만 있는 계정(마스터 `admin` 등)은 스스로 재설정할 수 없다.

## 8. 범위 밖

- 회원가입, 미인증 계정의 로그인 처리, 약관·동의 → 2단계(C)
- 마스터가 남의 비밀번호를 초기화하는 기능 → 1-A 결정대로 없음
- 접속 기록(`auth_events`) → 2단계(C)
