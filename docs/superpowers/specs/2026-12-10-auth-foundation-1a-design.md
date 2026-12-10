# 보안 강화 1-A단계 — 계정과 인증 기반 설계

- 작성일: 2026-12-10
- 근거 문서: `proposal/20261210_security_gate.md` 4장 (1단계), `docs/superpowers/specs/2026-12-10-security-gate-phase0-design.md` (0단계)
- 범위: 1단계를 셋으로 나눈 것 중 첫 번째.
  - **1-A (이 문서)**: 계정 통합(`users`·역할), 서버 세션 쿠키 로그인, `/login`·헤더, 마스터 회원 관리
  - 1-B: 사이트 전체 잠금, 학생 QR 세션, 소켓 인증, 공유 링크 처리, 0단계 후속 과제
  - 1-C: 이메일 인증·비밀번호 재설정 (메일 발송 수단 필요)

## 1. 결정 사항

| 항목 | 결정 |
| --- | --- |
| 인증 방식 | 자체 인증 확장 (Supabase Auth로 옮기지 않음) |
| 로그인 아이디 | 한 칸에 "아이디 또는 이메일". 기존 교사는 아이디 유지, 이메일은 설정에서 등록(선택) |
| 회원가입 | 1-A에서는 열지 않음. 동의 절차와 함께 2단계에서. 그때까지 계정은 마스터가 만든다 |
| 로그인 유지 | 기본 12시간, "로그인 상태 유지" 체크 시 30일 |
| 세션 방식 | 서버 세션 테이블 + HttpOnly 쿠키 (즉시 끊기 가능) |
| 마스터 회원 관리 | 계정 목록, 역할 변경, 계정 비활성화 (비밀번호 초기화는 하지 않음) |

## 2. 데이터

마이그레이션 파일: `supabase/migrations/2026-12-10-users-and-sessions.sql` (스키마 `boardgame`).

```sql
ALTER TABLE boardgame.admins RENAME TO users;

ALTER TABLE boardgame.users ALTER COLUMN username DROP NOT NULL;
ALTER TABLE boardgame.users
  ADD COLUMN email TEXT,
  ADD COLUMN display_name TEXT,
  ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'teacher', 'master')),
  ADD COLUMN deactivated_at TIMESTAMPTZ,
  ADD COLUMN last_login_at TIMESTAMPTZ,
  ADD CONSTRAINT users_login_id_present CHECK (username IS NOT NULL OR email IS NOT NULL);

CREATE UNIQUE INDEX users_email_lower_key ON boardgame.users (lower(email)) WHERE email IS NOT NULL;

UPDATE boardgame.users SET role = CASE WHEN is_super THEN 'master' ELSE 'teacher' END;

CREATE TABLE boardgame.user_sessions (
  id TEXT PRIMARY KEY,               -- 쿠키 토큰의 SHA-256 (hex). 원본 토큰은 저장하지 않는다
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  remember BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_sessions_user_id_idx ON boardgame.user_sessions (user_id);
```

- `is_super` 열은 이번에 지우지 않는다. 코드는 `role`만 읽는다. 다음 마이그레이션에서 제거한다.
- `admin_class_access.admin_id`, `classes.created_by`는 이름 변경 후에도 같은 행을 가리킨다. 열 이름은 바꾸지 않는다.
- `username`은 기존 유일 제약을 그대로 둔다. 아이디 비교는 지금처럼 그대로(대소문자 구분), 이메일 비교는 소문자로 한다.
- 비활성화는 행을 지우지 않고 `deactivated_at`을 채운다 (수업 작성자 참조 보존).
- 이 테이블들은 RLS를 켜고 정책은 두지 않는다 — 서비스 롤(service_role)만 접근한다 (기존 방식과 같음).

## 3. 서버 구조

새 폴더 `server/auth/`. 기존 `server/admins.js`, `server/adminAuth.js`, `server/adminAccountRoutes.js`를 대체한다.

| 파일 | 역할 | 주요 함수 |
| --- | --- | --- |
| `users.js` | 계정 저장소 | `findUserByLogin(login)` (`@` 포함이면 이메일, 아니면 아이디), `getUser(id)`, `verifyLogin(login, password)` (비활성 계정은 null, 없는 계정도 더미 해시 비교), `createUser({ username, email, displayName, password, role })`, `updateRole(id, role)`, `deactivateUser(id)`, `updatePassword(id, pw)`, `updateEmail(id, email)`, `listUsers()`, `countActiveMasters()`, `touchLastLogin(id)`, `seedMasterUser()` |
| `sessions.js` | 세션 저장소 + 30초 메모리 캐시 | `createSession(userId, { remember })` → `{ token, expiresAt }`, `getSessionUser(token)` → 활성 사용자 또는 null, `deleteSession(token)`, `deleteUserSessions(userId, { exceptToken })` (캐시도 비움), `pruneExpired()` |
| `cookies.js` | 쿠키 읽기·쓰기 | `SESSION_COOKIE = 'mv_session'`, `setSessionCookie(res, token, { remember, expiresAt })`, `clearSessionCookie(res)`, `readSessionToken(req)` |
| `middleware.js` | 요청 인증 | `loadSession` (모든 요청, `req.user` 채움), `requireRole(role)` (없으면 401, 부족하면 403), `requireSameOrigin` (POST·PUT·PATCH·DELETE에서 Origin 검사, 실패 시 403) |
| `routes.js` | `/api/auth` | 아래 4장 |
| `userAdminRoutes.js` | `/api/admin/users` (마스터) | 아래 4장 |

- 토큰: `crypto.randomBytes(32)`를 base64url로 쿠키에 담고, DB에는 SHA-256 hex만 저장한다.
- 역할 순서: `member < teacher < master`. `requireRole('teacher')`는 teacher와 master를 통과시킨다.
- 호환: `requireRole('teacher')`를 통과하면 `req.admin = { adminId: user.id, username: user.username ?? user.email, isSuper: user.role === 'master' }`도 채운다. 기존 수업·방·EFTI·클랜 라우트와 `hasClassAccess`, `listClassesForAdmin`은 그대로 쓴다. 기존 `requireAdmin` 자리는 모두 `requireRole('teacher')`로 바꾼다.
- 공개 API 마스킹(0단계 0-6)의 관리자 판단은 `optionalAdmin(req)` 대신 `req.user?.role`이 teacher 이상인지로 바꾼다.
- 마스터 시드: `MASTER_ADMIN_PASSWORD`가 있고 `admin` 계정이 없을 때만 `role='master'`로 생성 (0단계 규칙 유지).
- `ADMIN_JWT_SECRET`과 JWT 코드는 더 이상 쓰지 않으므로 제거한다. `resolveJwtSecret`과 운영 시작 검사도 함께 제거하고, 배포 체크리스트에 "변수는 남겨 둬도 무방"을 적는다.
- 세션 정리: 서버 시작 시와 6시간마다 `pruneExpired()`.

## 4. API

### `/api/auth` (모두 `requireSameOrigin` 적용, 단 GET 제외)

| 메서드·경로 | 본문 | 응답 |
| --- | --- | --- |
| `POST /login` | `{ login, password, remember }` | 200 `{ user }` + 쿠키 / 400 / 401 `아이디(이메일) 또는 비밀번호가 올바르지 않습니다` / 429 |
| `POST /logout` | — | 204, 세션 삭제 + 쿠키 제거 (세션 없어도 204) |
| `GET /me` | — | 200 `{ user }` / 401 |
| `PUT /me/password` | `{ currentPassword, newPassword }` | 204 (이 세션 외 모든 세션 삭제) / 400 / 401 / 429 |
| `PUT /me/email` | `{ email }` (빈 문자열이면 삭제, 단 아이디가 없으면 400) | 200 `{ user }` / 400 형식 오류 / 409 중복 |

- `user` 응답 형태: `{ id, username, email, displayName, role }`.
- 로그인 시도 제한은 0단계 그대로: IP 30회 + IP·로그인값(소문자) 5회 / 10분. 비밀번호 변경은 계정당 5회.
- 로그인 성공 시 `last_login_at` 갱신.
- 0단계의 `/api/admin/login`, `/api/admin/accounts`, `/api/admin/me/password`는 삭제한다.

### `/api/admin/users` (`requireRole('master')`, 변경 요청은 `requireSameOrigin`)

| 메서드·경로 | 본문 | 동작 |
| --- | --- | --- |
| `GET /` | — | 활성·비활성 모두, 최근 가입순. `{ id, username, email, displayName, role, createdAt, lastLoginAt, deactivatedAt }` |
| `POST /` | `{ username?, email?, displayName?, password, role }` | 아이디나 이메일 중 하나 필수, 비밀번호 8자 이상, 역할 기본 teacher. 201 / 400 / 409 |
| `PATCH /:id` | `{ role }` | 역할 변경 + 그 계정 세션 전부 삭제. 마지막 활성 master 강등이면 409 |
| `DELETE /:id` | — | 비활성화 + 세션 전부 삭제. 자기 자신이면 400, 마지막 활성 master면 409 |

## 5. 쿠키와 보안

- 쿠키 `mv_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, 운영에서 `Secure`.
  - 유지 체크 안 함: `Max-Age` 12시간, 서버 세션 12시간.
  - 유지 체크: `Max-Age` 30일, 서버 세션 30일.
- CSRF: `SameSite=Lax`에 더해, 상태를 바꾸는 모든 `/api` 요청(POST·PUT·PATCH·DELETE)에 `requireSameOrigin`을 전역으로 적용한다. Origin이 없으면(같은 출처 요청 일부, 서버 간 호출) 허용, 있으면 `isOriginAllowed`로 검사한다. 게임용 공개 POST(`/api/quiz/results`, `/api/rooms/:code/submit` 등)도 우리 화면에서만 오므로 영향 없다.
- 세션 즉시 끊기: 로그아웃(해당 세션), 비밀번호 변경(다른 세션 전부), 역할 변경·비활성화(전부). 캐시가 있으므로 삭제 함수가 캐시 항목도 함께 지운다 (서버 1대 전제).
- 비활성 계정: `getSessionUser`가 null을 돌려주고 로그인도 거부한다.

## 6. 화면

- **`/login`** (새 페이지, `src/pages/LoginPage.jsx`): "아이디 또는 이메일", 비밀번호, "로그인 상태 유지" 체크. 성공 시 `?next=` 경로로 이동 (같은 사이트 경로만 허용, 아니면 `/`). 진행 중 버튼 비활성, 오류·429 문구 표시. 0단계 `AdminLogin` 화면을 대체한다.
- **로그인 상태 공유**: `src/auth/AuthProvider.jsx` (`useAuth()` → `{ user, loading, refresh, logout }`), 앱 시작 시 `GET /api/auth/me`.
- **홈페이지 헤더** (`HomeLayout`의 헤더): 비로그인 "로그인" → `/login?next=<현재 경로>`. 로그인 시 표시 이름(없으면 아이디·이메일)과 메뉴: teacher 이상이면 "관리자 화면", 공통 "로그아웃".
- **`/admin`**: 로딩 중에는 빈 화면, 비로그인이면 `/login?next=/admin`으로 이동, member면 "교사 권한이 필요합니다" 안내와 홈 버튼. 관리자 화면의 로그아웃은 `useAuth().logout`.
- **관리자 설정**: 내 계정 정보, 비밀번호 변경(0단계 폼 재사용), **이메일 등록·변경**, 마스터에게만 **회원 관리**(목록 표, 계정 만들기 폼—아이디 또는 이메일·표시 이름·초기 비밀번호·역할, 행별 역할 선택과 비활성화 버튼, 비활성 계정은 흐리게 표시).
- **프론트 정리**: `src/utils/adminAuth.js`의 `sessionStorage` 토큰을 없애고 `adminFetch`는 `fetch(url, { credentials: 'same-origin', ...options })`만 하도록 바꾼다 (호출부 13곳은 그대로). `fetchWithAdminIfAvailable`은 일반 `fetch`로 대체(쿠키가 자동 전송). 0단계의 `rel="opener"`와 `window.open(..., '_blank')`는 `noopener`로 되돌린다.
- 서버 401(세션 만료)을 받은 관리자 화면은 `/login?next=/admin`으로 보낸다.

## 7. 전환과 영향

- 배포 직후 관리자들은 한 번 다시 로그인한다 (아이디·비밀번호는 그대로).
- 배포 순서: 마이그레이션 SQL을 먼저 Supabase에 적용 → 서버 배포. 마이그레이션 전 서버가 뜨면 `users` 테이블이 없어 로그인이 실패하므로 순서를 지킨다.
- 학생 게임, 공개 API, 공유 링크는 바뀌지 않는다 (사이트 잠금은 1-B).
- 이름 마스킹은 그대로 동작하고, 관리자 판단만 세션 기준으로 바뀐다.

## 8. 테스트

- `sessions.test.js`: 생성 시 DB에는 해시만 저장, 만료 세션 거부, 비활성 사용자 거부, 캐시 적중, 삭제 후 즉시 거부(캐시 포함), `deleteUserSessions`의 `exceptToken`.
- `users.test.js`: `@` 유무에 따른 조회, 이메일 소문자 비교, 비활성 계정 로그인 거부, 없는 계정 더미 비교, 시드 조건.
- `middleware.test.js`: 비로그인 401, member가 teacher 경로 403, master 통과, `req.admin` 호환 형태, `requireSameOrigin`(다른 출처 POST 403, Origin 없음 허용, GET 통과).
- `routes.test.js`: 로그인 성공 쿠키 속성(HttpOnly, Max-Age 12시간/30일), 실패 401, 429, 로그아웃 후 `/me` 401, 비밀번호 변경 후 다른 세션 끊김, 이메일 중복 409.
- `userAdminRoutes.test.js`: master만 접근, 계정 생성 검증, 역할 변경 시 세션 삭제, 마지막 master 보호(강등·비활성화 409), 자기 비활성화 400.
- 마이그레이션: 적용 후 `SELECT role, count(*) FROM boardgame.users GROUP BY role`로 master·teacher 수가 기존 `is_super`와 일치하는지 확인하는 검증 SQL을 마이그레이션 파일 주석에 둔다.
- 프론트: `LoginPage`(next 이동, 외부 next 거부, 오류 표시), 헤더 로그인·로그아웃 표시, `/admin` 접근 분기(비로그인·member·teacher), 회원 관리 화면(master만 보임, 역할 변경 요청, 비활성화 확인).

## 9. 범위 밖

- 회원가입·만 14세 확인·약관 동의 (2단계)
- 이메일 인증·비밀번호 재설정 (1-C)
- 사이트 전체 잠금, 학생 QR 세션, 소켓 인증, 공유 링크 처리, `/api/rooms/:code` 등 0단계 후속 과제 (1-B)
- 마스터의 비밀번호 초기화 (결정에서 제외)
- `is_super` 열 삭제 (다음 마이그레이션)

## 11. 구현 중 조정

- `user_sessions.last_seen_at`은 쓰는 곳이 없어 만들지 않았다.
- `PUT /api/auth/me/password`에서 현재 비밀번호가 틀리면 400 `WRONG_PASSWORD`. 401은 "로그인이 풀렸다"는 뜻으로만 쓴다.
- 요청 제한 키: `'ip+login'`(본문 `login`), `'user'`(`req.user.id`).
- 세션 만료: `adminFetch`가 401을 받으면 `mv:auth-expired` 이벤트 → `AuthProvider`가 로그아웃 상태로 → `/admin`이 `/login?next=/admin`으로 이동.
- 마스터는 자기 역할을 바꿀 수 없다(PATCH → 400 "자기 역할은 바꿀 수 없습니다"). 따라서 PATCH의 마지막 마스터 보호는 안전장치일 뿐이며, 회원 관리 화면은 본인 행의 역할 선택을 비활성화한다.
- 마이그레이션은 `users`·`user_sessions`에 RLS를 켜고 `user_sessions`에 `service_role` 권한을 부여한다.
- API 오류는 JSON 오류 처리기가 `{ error }` 형태로 응답한다.
- 로그인 `next` 경로는 제어문자(U+0000–U+001F)나 역슬래시가 하나라도 있으면 `/`로 되돌린다.

## 12. 배포 체크리스트

1. Supabase SQL 편집기에서 `supabase/migrations/2026-12-10-users-and-sessions.sql`을 실행하고, 파일 끝 주석의 검증 SQL로 역할 수를 확인한다.
2. 그다음 서버를 배포한다 (순서가 바뀌면 로그인이 실패한다).
3. 기존 관리자는 한 번 다시 로그인한다. 아이디·비밀번호는 그대로다.
4. `/login`에서 로그인 → `/admin` 이동, 홈페이지 헤더의 이름 메뉴, 설정의 이메일 저장, 회원 관리(목록·역할 변경·비활성화)를 확인한다.
5. Railway의 `ADMIN_JWT_SECRET`은 더 쓰지 않는다. 지워도 되고 남겨 둬도 된다.
