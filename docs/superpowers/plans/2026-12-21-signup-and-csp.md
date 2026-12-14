# 2단계 회원가입·동의·탈퇴와 CSP 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 만 14세 이상 스스로 가입(이메일 인증 필수)·동의 기록·내 정보·탈퇴를 만들고, 운영에 CSP를 Report-Only로 켠다.

**Architecture:** 가입 회원은 `users.self_signup`으로 구분하고, 미인증·재동의 상태는 사용자 행만으로 판단하는 `pendingReason(user)` 하나로 서버 잠금(`requireRole`, 정책 게이트)과 화면 잠금(`RouteGate`)이 함께 쓴다. 가입·내 정보는 `routes.js`와 분리된 라우터 두 개(`signupRoutes.js`, `accountRoutes.js`)로 만들고, 동의 버전은 서버·화면이 함께 읽는 `shared/legalVersions.js`에 둔다. CSP는 `server/csp.js`가 만든 정책을 helmet에 넘기고 위반 보고는 별도 라우터가 받는다.

**Tech Stack:** Express 5, helmet, express-rate-limit, Supabase(PostgREST), React 18, react-router-dom, Vitest, Testing Library.

**설계 문서:** `docs/superpowers/specs/2026-12-21-signup-and-csp-design.md`

---

**주의 (모든 작업 공통)**
- 테스트는 `npx vitest run <경로>`로만 돌린다(`npx vitest`는 감시 모드라 끝나지 않는다).
- 커밋은 작업마다 적힌 파일만 `git add <경로>`로 올린다. `git add -A`·`git add .`·`git commit -a` 금지. 작업과 무관한 미커밋 변경(`src/components/AssetInputSteps.jsx`, `BadgePicker*`, `admin/AdminAddPlayerModal.jsx`, `admin/AdminEditModal*`, `admin/BadgeEditModal.jsx`, `src/constants/gameData.js`, `src/pages/RankingPage.module.css`, `.omc/*`)은 건드리지 않는다. push하지 않는다.
- 서버 파일 다수가 CRLF 줄바꿈이다. 파일의 기존 줄바꿈을 유지한다(편집 후 `git diff --stat`으로 파일 전체가 바뀌지 않았는지 확인).
- 줄 번호는 대략이다. 내용으로 위치를 찾는다.

## 파일 구조

| 파일 | 역할 |
| --- | --- |
| `shared/legalVersions.js` (새) | 약관 버전, 가입 준비 상수 |
| `supabase/migrations/2026-12-21-signup.sql` (새) | 열·테이블 추가 |
| `server/auth/memoryDb.js`, `supabaseDb.js` | 새 필드와 동의·접속 기록·정리 함수 |
| `server/auth/users.js` | `pendingReason`, `normalizeProfile`, 가입·동의·탈퇴 서비스 |
| `server/auth/authEvents.js` (새) | 접속 기록 |
| `server/auth/middleware.js`, `accessPolicy.js` | 잠금에 `pendingReason` 반영 |
| `server/auth/routes.js` | 접속 기록, 잠금 예외, 미인증 가입 회원 이메일 바로잡기 |
| `server/security.js` | `createLimiter`에 `windowMs` |
| `server/mail/templates.js` | `signupExistingMail` |
| `server/auth/signupRoutes.js` (새) | `GET /config`, `POST /signup` |
| `server/auth/accountRoutes.js` (새) | 내 정보·마케팅·재동의·탈퇴 |
| `server/auth/userAdminRoutes.js` | 목록 필드, 탈퇴 계정 보호, 접속 기록 |
| `server/csp.js` (새) | CSP 정책과 위반 보고 라우터 |
| `server/index.js` | 연결 |
| `server/auth/testing/startAuthApp.js` | 새 라우터를 테스트 앱에 연결 |
| `src/pages/legal/*` (새) | 약관·처리방침 |
| `src/auth/useSignupConfig.js` (새), `src/pages/SignupPage.jsx` (새) | 가입 화면 |
| `src/auth/PendingAccount.jsx` (새), `src/auth/RouteGate.jsx` | 미인증·재동의 안내 |
| `src/pages/AccountPage.jsx` (새), `src/pages/AdminSettings.jsx` | 내 정보·탈퇴 |
| `src/components/admin/UserManagement.jsx` | 배지·걸러 보기 |

---

### Task 1: 약관 버전, 마이그레이션, 저장소 어댑터

**Files:**
- Create: `shared/legalVersions.js`, `supabase/migrations/2026-12-21-signup.sql`
- Modify: `server/auth/memoryDb.js`, `server/auth/supabaseDb.js`, `server/auth/supabaseDb.test.js`
- Create: `server/auth/memoryDb.test.js` (없으면 새로, 있으면 끝에 추가)

- [ ] **Step 1: 약관 버전 파일** — `shared/legalVersions.js`

```js
// 약관·처리방침·마케팅 동의의 현재 버전. 서버와 화면이 함께 쓴다. 내용을 바꾸면 버전도 바꾼다.
export const LEGAL_VERSIONS = Object.freeze({ terms: '2026-12-21', privacy: '2026-12-21', marketing: '2026-12-21' })

// 약관·처리방침의 운영자 빈칸을 채우고 전문가 검토를 마친 뒤 true로 바꾼다.
// false면 SIGNUP_ENABLED 환경변수가 있어도 가입이 열리지 않는다.
export const SIGNUP_READY = false
```

- [ ] **Step 2: 마이그레이션** — `supabase/migrations/2026-12-21-signup.sql`

```sql
-- 2단계: 회원가입·동의 기록·접속 기록·탈퇴.
-- 추가만 하므로 지금 운영 중인 코드 앞에서 먼저 실행해도 안전하다. 새 코드를 배포하기 전에 반드시 실행한다.
ALTER TABLE boardgame.users
  ADD COLUMN IF NOT EXISTS self_signup BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signup_role TEXT CHECK (signup_role IN ('parent', 'teacher', 'other')),
  ADD COLUMN IF NOT EXISTS affiliation TEXT,
  ADD COLUMN IF NOT EXISTS terms_version TEXT,
  ADD COLUMN IF NOT EXISTS privacy_version TEXT,
  ADD COLUMN IF NOT EXISTS marketing_agreed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ;

-- 누가, 어떤 버전에, 언제 동의했는지. 추가만 하고, 철회는 withdrawn_at으로 남긴다.
CREATE TABLE IF NOT EXISTS boardgame.user_consents (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('age_14', 'terms', 'privacy', 'marketing')),
  version TEXT NOT NULL,
  agreed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS user_consents_user_id_idx ON boardgame.user_consents (user_id);

-- 부정 이용 대응용 접속 기록. 1년이 지나면 지운다. 이메일·입력한 아이디는 남기지 않는다.
CREATE TABLE IF NOT EXISTS boardgame.auth_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES boardgame.users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_events_created_at_idx ON boardgame.auth_events (created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.user_consents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.auth_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE boardgame.user_consents_id_seq, boardgame.auth_events_id_seq TO service_role;
ALTER TABLE boardgame.user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE boardgame.auth_events ENABLE ROW LEVEL SECURITY;
```

- [ ] **Step 3: 테스트 작성**

`server/auth/supabaseDb.test.js`의 `toUser`·`toUserRow` 테스트 기대값에 새 필드를 넣는다. `toUser` 기대 객체에는 `selfSignup: false, signupRole: null, affiliation: null, termsVersion: null, privacyVersion: null, marketingAgreedAt: null, withdrawnAt: null`을 추가한다(입력 행에 해당 열이 없을 때). 그리고 아래를 추가한다.

```js
describe('가입 관련 필드 변환', () => {
  it('toUser는 새 열을 읽고, toUserRow는 새 필드를 열 이름으로 바꾼다', () => {
    const user = toUser({
      id: 'u1', role: 'member', self_signup: true, signup_role: 'parent', affiliation: '학원',
      terms_version: 'v1', privacy_version: 'v2', marketing_agreed_at: 't1', withdrawn_at: null,
    })
    expect(user).toMatchObject({
      selfSignup: true, signupRole: 'parent', affiliation: '학원',
      termsVersion: 'v1', privacyVersion: 'v2', marketingAgreedAt: 't1', withdrawnAt: null,
    })
    expect(toUserRow({
      selfSignup: true, signupRole: 'teacher', affiliation: 'a', termsVersion: 'v', privacyVersion: 'p',
      marketingAgreedAt: 'm', withdrawnAt: 'w',
    })).toEqual({
      self_signup: true, signup_role: 'teacher', affiliation: 'a', terms_version: 'v', privacy_version: 'p',
      marketing_agreed_at: 'm', withdrawn_at: 'w',
    })
  })
})
```

`server/auth/memoryDb.test.js`(새 파일이면 첫 줄 `// @vitest-environment node`와 import 포함):

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'

describe('memoryDb 가입 관련', () => {
  it('새 사용자 기본값에 가입 필드가 있다', async () => {
    const db = createMemoryAuthDb()
    const user = await db.insertUser({ username: 'kim' })
    expect(user).toMatchObject({
      selfSignup: false, signupRole: null, affiliation: null, termsVersion: null,
      privacyVersion: null, marketingAgreedAt: null, withdrawnAt: null,
    })
  })

  it('동의 기록을 남기고 마케팅만 철회한다', async () => {
    const db = createMemoryAuthDb()
    await db.insertConsents([
      { userId: 'u1', kind: 'terms', version: 'v', agreedAt: 't0' },
      { userId: 'u1', kind: 'marketing', version: 'v', agreedAt: 't0' },
      { userId: 'u2', kind: 'marketing', version: 'v', agreedAt: 't0' },
    ])
    await db.withdrawMarketingConsent('u1', 't1')
    expect(db._consents.map(c => [c.userId, c.kind, c.withdrawnAt])).toEqual([
      ['u1', 'terms', null], ['u1', 'marketing', 't1'], ['u2', 'marketing', null],
    ])
  })

  it('접속 기록은 기준 시각보다 오래된 것만 지운다', async () => {
    const db = createMemoryAuthDb()
    await db.insertAuthEvent({ userId: 'u1', type: 'login_ok', ip: '1.1.1.1' })
    db._authEvents[0].createdAt = '2025-01-01T00:00:00.000Z'
    await db.insertAuthEvent({ userId: null, type: 'login_fail', ip: null })
    await db.deleteAuthEventsBefore('2026-01-01T00:00:00.000Z')
    expect(db._authEvents.map(e => e.type)).toEqual(['login_fail'])
  })

  it('7일 지난 미인증 가입 계정만 지우고, 그 계정의 세션·토큰·동의도 지운다', async () => {
    const db = createMemoryAuthDb()
    const old = await db.insertUser({ email: 'old@x.com', selfSignup: true })
    const verified = await db.insertUser({ email: 'v@x.com', selfSignup: true, emailVerifiedAt: 't' })
    const staff = await db.insertUser({ username: 'kim' })
    const fresh = await db.insertUser({ email: 'new@x.com', selfSignup: true })
    for (const u of [old, verified, staff]) await db.updateUser(u.id, { createdAt: '2026-01-01T00:00:00.000Z' })
    await db.updateUser(fresh.id, { createdAt: '2026-12-20T00:00:00.000Z' })
    await db.insertSession({ id: 's1', userId: old.id, remember: false, expiresAt: '2099-01-01T00:00:00.000Z' })
    await db.insertConsents([{ userId: old.id, kind: 'terms', version: 'v', agreedAt: 't' }])
    await db.deleteUnverifiedSignupsBefore('2026-12-14T00:00:00.000Z')
    expect(await db.getUserById(old.id)).toBeNull()
    expect(await db.getUserById(verified.id)).not.toBeNull()
    expect(await db.getUserById(staff.id)).not.toBeNull()
    expect(await db.getUserById(fresh.id)).not.toBeNull()
    expect(db._sessions.size).toBe(0)
    expect(db._consents).toHaveLength(0)
  })
})
```

- [ ] **Step 4: 실패 확인**

Run: `npx vitest run server/auth/memoryDb.test.js server/auth/supabaseDb.test.js`
Expected: FAIL (새 필드·함수 없음)

- [ ] **Step 5: memoryDb 구현** — `server/auth/memoryDb.js`

`USER_DEFAULTS`를 바꾼다.

```js
const USER_DEFAULTS = {
  username: null, email: null, displayName: null, role: 'member',
  passwordHash: '', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: null,
  selfSignup: false, signupRole: null, affiliation: null,
  termsVersion: null, privacyVersion: null, marketingAgreedAt: null, withdrawnAt: null,
}
```

`createMemoryAuthDb` 안 `const emailTokens = new Map()` 다음에 `const consents = []`, `const authEvents = []`를 두고, 반환 객체의 `deleteExpiredEmailTokens` 다음(테스트용 `_sessions` 앞)에 추가한다.

```js
    async insertConsents(rows) {
      for (const row of rows) consents.push({ ...row, withdrawnAt: null })
    },
    async withdrawMarketingConsent(userId, nowIso) {
      for (const c of consents) if (c.userId === userId && c.kind === 'marketing' && !c.withdrawnAt) c.withdrawnAt = nowIso
    },
    async insertAuthEvent({ userId, type, ip }) {
      authEvents.push({ userId: userId ?? null, type, ip: ip ?? null, createdAt: new Date().toISOString() })
    },
    async deleteAuthEventsBefore(iso) {
      for (let i = authEvents.length - 1; i >= 0; i -= 1) if (authEvents[i].createdAt < iso) authEvents.splice(i, 1)
    },
    // Supabase의 ON DELETE CASCADE처럼 세션·토큰·동의도 함께 지운다.
    async deleteUnverifiedSignupsBefore(iso) {
      for (const [id, u] of users) {
        if (!u.selfSignup || u.emailVerifiedAt || u.withdrawnAt || !(u.createdAt < iso)) continue
        users.delete(id)
        for (const [sid, s] of sessions) if (s.userId === id) sessions.delete(sid)
        for (const [tid, t] of emailTokens) if (t.userId === id) emailTokens.delete(tid)
        for (let i = consents.length - 1; i >= 0; i -= 1) if (consents[i].userId === id) consents.splice(i, 1)
      }
    },
```

그리고 `_emailTokens: emailTokens,` 다음에 `_consents: consents,`, `_authEvents: authEvents,`를 추가한다.

- [ ] **Step 6: supabaseDb 구현** — `server/auth/supabaseDb.js`

```js
const USER_COLUMNS = 'id, username, email, display_name, role, password_hash, deactivated_at, last_login_at, email_verified_at, '
  + 'self_signup, signup_role, affiliation, terms_version, privacy_version, marketing_agreed_at, withdrawn_at, created_at'
```

`USER_FIELD_TO_COLUMN`에 추가:

```js
  selfSignup: 'self_signup',
  signupRole: 'signup_role',
  affiliation: 'affiliation',
  termsVersion: 'terms_version',
  privacyVersion: 'privacy_version',
  marketingAgreedAt: 'marketing_agreed_at',
  withdrawnAt: 'withdrawn_at',
```

`toUser` 반환 객체의 `emailVerifiedAt` 다음에 추가:

```js
    selfSignup: Boolean(row.self_signup),
    signupRole: row.signup_role ?? null,
    affiliation: row.affiliation ?? null,
    termsVersion: row.terms_version ?? null,
    privacyVersion: row.privacy_version ?? null,
    marketingAgreedAt: row.marketing_agreed_at ?? null,
    withdrawnAt: row.withdrawn_at ?? null,
```

첫 줄 주석을 `// 인증 저장소의 Supabase 구현 (boardgame.users, user_sessions, user_email_tokens, user_consents, auth_events).`로 바꾸고, `createSupabaseAuthDb` 안에 `const consents = () => supabase.from('user_consents')`, `const authEvents = () => supabase.from('auth_events')`를 두고 반환 객체 끝에 추가한다.

```js
    async insertConsents(rows) {
      const { error } = await consents().insert(rows.map(r => ({
        user_id: r.userId, kind: r.kind, version: r.version, agreed_at: r.agreedAt,
      })))
      if (error) throw error
    },
    async withdrawMarketingConsent(userId, nowIso) {
      const { error } = await consents().update({ withdrawn_at: nowIso })
        .eq('user_id', userId).eq('kind', 'marketing').is('withdrawn_at', null)
      if (error) throw error
    },
    async insertAuthEvent({ userId, type, ip }) {
      const { error } = await authEvents().insert({ user_id: userId ?? null, type, ip: ip ?? null })
      if (error) throw error
    },
    async deleteAuthEventsBefore(iso) {
      const { error } = await authEvents().delete().lt('created_at', iso)
      if (error) throw error
    },
    // 세션·토큰·동의는 ON DELETE CASCADE로 함께 지워진다.
    async deleteUnverifiedSignupsBefore(iso) {
      const { error } = await users().delete()
        .eq('self_signup', true).is('email_verified_at', null).is('withdrawn_at', null).lt('created_at', iso)
      if (error) throw error
    },
```

- [ ] **Step 7: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS

- [ ] **Step 8: 커밋**

```bash
git add shared/legalVersions.js supabase/migrations/2026-12-21-signup.sql server/auth/memoryDb.js server/auth/supabaseDb.js server/auth/supabaseDb.test.js server/auth/memoryDb.test.js
git commit -m "feat: add signup, consent and auth event storage"
```

---

### Task 2: 계정 서비스와 접속 기록

**Files:**
- Modify: `server/auth/users.js`, `server/auth/users.test.js`, `server/auth/routes.test.js`
- Create: `server/auth/authEvents.js`, `server/auth/authEvents.test.js`

- [ ] **Step 1: 테스트 작성**

`server/auth/users.test.js`: import 줄을 `import { createUserService, roleAtLeast, publicUser, isValidEmail, pendingReason, normalizeProfile, WITHDRAWN_NAME } from './users.js'`와 `import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'`로 바꾼다. `describe('publicUser')`의 첫 테스트 기대값을 아래로 바꾼다.

```js
      .toEqual({
        id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', emailVerified: false,
        selfSignup: false, signupRole: null, affiliation: null, marketingAgreed: false,
        needsVerification: false, needsConsent: false,
      })
```

파일 끝에 추가:

```js
describe('pendingReason', () => {
  const OK = { selfSignup: true, emailVerifiedAt: 't', termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy }

  it('가입 회원이 아니면 인증·동의와 관계없이 null', () => {
    expect(pendingReason({ selfSignup: false, emailVerifiedAt: null })).toBeNull()
    expect(pendingReason(null)).toBeNull()
  })

  it('미인증이면 verify, 약관 버전이 다르면 consent, 모두 맞으면 null', () => {
    expect(pendingReason({ ...OK, emailVerifiedAt: null })).toBe('verify')
    expect(pendingReason({ ...OK, termsVersion: 'old' })).toBe('consent')
    expect(pendingReason({ ...OK, privacyVersion: null })).toBe('consent')
    expect(pendingReason(OK)).toBeNull()
  })

  it('publicUser에 상태가 드러난다', () => {
    expect(publicUser({ id: 'u', role: 'member', ...OK, emailVerifiedAt: null, email: 'a@x.com' }))
      .toMatchObject({ selfSignup: true, needsVerification: true, needsConsent: false })
  })
})

describe('normalizeProfile', () => {
  it('이름은 앞뒤 공백을 빼고 1~20자, 빈 역할·소속은 null', () => {
    expect(normalizeProfile({ displayName: '  김  ', signupRole: '', affiliation: '  ' }))
      .toEqual({ value: { displayName: '김', signupRole: null, affiliation: null } })
  })

  it.each([
    [{ displayName: '' }, 'displayName'],
    [{ displayName: 'a'.repeat(21) }, 'displayName'],
    [{ displayName: 1 }, 'displayName'],
    [{ displayName: '김', signupRole: 'admin' }, 'signupRole'],
    [{ displayName: '김', affiliation: 'a'.repeat(41) }, 'affiliation'],
    [{ displayName: '김', affiliation: 3 }, 'affiliation'],
  ])('%j → %s 오류', (input, field) => {
    expect(normalizeProfile(input)).toEqual({ field })
  })
})

describe('가입·동의·탈퇴 서비스', () => {
  it('createSignupUser는 이메일만 있는 가입 회원(member)을 만들고 로그인할 수 있다', async () => {
    const { users } = setup()
    const user = await users.createSignupUser({ email: 'Kim@X.com', password: 'password-1', displayName: '김', signupRole: 'parent', affiliation: null })
    expect(user).toMatchObject({ email: 'kim@x.com', username: null, role: 'member', selfSignup: true, signupRole: 'parent' })
    expect(await users.verifyLogin('kim@x.com', 'password-1')).not.toBeNull()
  })

  it('overwriteSignup은 비밀번호·이름·역할·소속을 바꾼다', async () => {
    const { users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김', signupRole: null, affiliation: null })
    await users.overwriteSignup(user.id, { password: 'password-2', displayName: '이', signupRole: 'other', affiliation: '학원' })
    expect(await users.verifyLogin('a@x.com', 'password-2')).toMatchObject({ displayName: '이', signupRole: 'other', affiliation: '학원' })
  })

  it('recordConsents는 기록을 남기고 사용자 행의 버전 사본을 갱신한다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    const now = new Date('2026-12-21T00:00:00Z')
    const updated = await users.recordConsents(user.id, ['age_14', 'terms', 'privacy', 'marketing'], now)
    expect(updated).toMatchObject({
      termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, marketingAgreedAt: now.toISOString(),
    })
    expect(db._consents.map(c => [c.kind, c.version])).toEqual([
      ['age_14', LEGAL_VERSIONS.terms], ['terms', LEGAL_VERSIONS.terms],
      ['privacy', LEGAL_VERSIONS.privacy], ['marketing', LEGAL_VERSIONS.marketing],
    ])
  })

  it('withdrawMarketing은 기록을 철회하고 사본을 비운다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    await users.recordConsents(user.id, ['marketing'])
    const updated = await users.withdrawMarketing(user.id)
    expect(updated.marketingAgreedAt).toBeNull()
    expect(db._consents[0].withdrawnAt).not.toBeNull()
  })

  it('withdraw는 식별 정보를 지우고 로그인을 막는다', async () => {
    const { users } = setup()
    const user = await users.createUser({ username: 'kim', email: 'kim@x.com', displayName: '김', password: 'password-1' })
    const out = await users.withdraw(user.id, new Date('2026-12-21T00:00:00Z'))
    expect(out).toMatchObject({
      username: null, email: null, displayName: WITHDRAWN_NAME, passwordHash: '', affiliation: null,
      withdrawnAt: '2026-12-21T00:00:00.000Z', deactivatedAt: '2026-12-21T00:00:00.000Z',
    })
    expect(await users.verifyLogin('kim', 'password-1')).toBeNull()
  })

  it('isLastActiveMaster는 마지막 활성 마스터일 때만 true', async () => {
    const { users } = setup()
    const master = await users.createUser({ username: 'admin', password: 'password-1', role: 'master' })
    const teacher = await users.createUser({ username: 't', password: 'password-1' })
    expect(await users.isLastActiveMaster(master)).toBe(true)
    expect(await users.isLastActiveMaster(teacher)).toBe(false)
    await users.createUser({ username: 'admin2', password: 'password-1', role: 'master' })
    expect(await users.isLastActiveMaster(master)).toBe(false)
  })

  it('pruneUnverifiedSignups는 7일 지난 미인증 가입 계정을 지운다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    await db.updateUser(user.id, { createdAt: '2026-12-13T23:59:59.000Z' })
    await users.pruneUnverifiedSignups(new Date('2026-12-21T00:00:00Z'))
    expect(await users.getUser(user.id)).toBeNull()
  })
})
```

`server/auth/routes.test.js`의 첫 로그인 테스트 기대값(`toEqual({ id: expect.any(String), username: 'kim', ... emailVerified: false })`)을 아래로 바꾼다.

```js
    expect(res.body.user).toEqual({
      id: expect.any(String), username: 'kim', email: null, displayName: '김선생', role: 'teacher', emailVerified: false,
      selfSignup: false, signupRole: null, affiliation: null, marketingAgreed: false, needsVerification: false, needsConsent: false,
    })
```

(그 밖에 `publicUser` 결과를 `toEqual`로 정확히 비교하는 테스트가 있으면 같은 필드를 더한다. `grep -rn "emailVerified: false" server src --include=*.test.*`로 찾는다.)

`server/auth/authEvents.test.js`:

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'
import { createAuthEvents } from './authEvents.js'

const flush = () => new Promise(resolve => setImmediate(resolve))

describe('createAuthEvents', () => {
  it('record는 기다리지 않고 저장한다', async () => {
    const db = createMemoryAuthDb()
    const events = createAuthEvents({ db })
    expect(events.record('login_ok', { userId: 'u1', ip: '1.1.1.1' })).toBeUndefined()
    await flush()
    expect(db._authEvents).toEqual([{ userId: 'u1', type: 'login_ok', ip: '1.1.1.1', createdAt: expect.any(String) }])
  })

  it('저장이 실패해도 예외를 던지지 않고 로그만 남긴다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const events = createAuthEvents({ db: { insertAuthEvent: () => Promise.reject(new Error('down')) } })
    events.record('login_fail')
    await flush()
    expect(error).toHaveBeenCalledWith('auth event failed:', 'login_fail', 'down')
    error.mockRestore()
  })

  it('pruneOld는 1년 지난 기록을 지운다', async () => {
    const db = createMemoryAuthDb()
    await db.insertAuthEvent({ type: 'old' })
    db._authEvents[0].createdAt = '2025-12-20T00:00:00.000Z'
    await db.insertAuthEvent({ type: 'new' })
    db._authEvents[1].createdAt = '2025-12-22T00:00:00.000Z'
    await createAuthEvents({ db, now: () => new Date('2026-12-21T00:00:00Z') }).pruneOld()
    expect(db._authEvents.map(e => e.type)).toEqual(['new'])
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/users.test.js server/auth/authEvents.test.js server/auth/routes.test.js`
Expected: FAIL

- [ ] **Step 3: users.js 구현**

맨 위 import 아래에 추가:

```js
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
```

상수 영역(`EMAIL_PATTERN` 아래)에 추가:

```js
const DAY_MS = 24 * 60 * 60 * 1000
const UNVERIFIED_SIGNUP_DAYS = 7
export const DISPLAY_NAME_MAX = 20
export const AFFILIATION_MAX = 40
export const SIGNUP_ROLES = ['parent', 'teacher', 'other']
export const WITHDRAWN_NAME = '탈퇴한 회원'
export const PROFILE_ERRORS = {
  displayName: `표시 이름은 1~${DISPLAY_NAME_MAX}자로 입력해 주세요`,
  signupRole: '역할이 올바르지 않습니다',
  affiliation: `소속은 ${AFFILIATION_MAX}자 이하로 입력해 주세요`,
}
```

`normalizeEmail` 다음에 추가:

```js
// 가입 회원만 대상: 미인증이면 'verify', 약관·처리방침 버전이 현재와 다르면 'consent', 아니면 null.
// 마스터가 만든 계정은 학원이 관리하므로 언제나 null.
export function pendingReason(user) {
  if (!user?.selfSignup) return null
  if (!user.emailVerifiedAt) return 'verify'
  if (user.termsVersion !== LEGAL_VERSIONS.terms || user.privacyVersion !== LEGAL_VERSIONS.privacy) return 'consent'
  return null
}

// 표시 이름·역할·소속 검사. 틀리면 { field }, 맞으면 { value }.
export function normalizeProfile({ displayName, signupRole, affiliation }) {
  const name = typeof displayName === 'string' ? displayName.trim() : ''
  if (name.length < 1 || name.length > DISPLAY_NAME_MAX) return { field: 'displayName' }
  if (signupRole != null && signupRole !== '' && !SIGNUP_ROLES.includes(signupRole)) return { field: 'signupRole' }
  if (affiliation != null && typeof affiliation !== 'string') return { field: 'affiliation' }
  const aff = (affiliation ?? '').trim()
  if (aff.length > AFFILIATION_MAX) return { field: 'affiliation' }
  return { value: { displayName: name, signupRole: signupRole || null, affiliation: aff || null } }
}
```

`publicUser`를 바꾼다.

```js
export function publicUser(user) {
  const pending = pendingReason(user)
  return {
    id: user.id,
    username: user.username ?? null,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    role: user.role,
    emailVerified: Boolean(user.email && user.emailVerifiedAt),
    selfSignup: Boolean(user.selfSignup),
    signupRole: user.signupRole ?? null,
    affiliation: user.affiliation ?? null,
    marketingAgreed: Boolean(user.marketingAgreedAt),
    needsVerification: pending === 'verify',
    needsConsent: pending === 'consent',
  }
}
```

`createUserService` 반환 객체에 추가(`countActiveMasters` 다음):

```js
    findByEmail: email => db.findUserByEmail(normalizeEmail(email)),
    // 가입 계정: 아이디 없이 이메일로 로그인하는 일반 회원. 동의는 recordConsents로 따로 남긴다.
    async createSignupUser({ email, password, displayName, signupRole = null, affiliation = null }) {
      return db.insertUser({
        email: normalizeEmail(email), displayName, signupRole, affiliation, role: 'member', selfSignup: true,
        passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
      })
    },
    // 미인증 가입 계정을 새 가입 입력으로 덮어쓴다 (메일함 주인만 인증할 수 있으므로 안전하다).
    async overwriteSignup(id, { password, displayName, signupRole = null, affiliation = null }) {
      return db.updateUser(id, { displayName, signupRole, affiliation, passwordHash: await bcrypt.hash(password, SALT_ROUNDS) })
    },
    // kinds: 'age_14' | 'terms' | 'privacy' | 'marketing'. 기록과 함께 사용자 행의 버전 사본을 갱신한다.
    async recordConsents(id, kinds, now = new Date()) {
      const agreedAt = now.toISOString()
      const versionOf = kind => (kind === 'age_14' ? LEGAL_VERSIONS.terms : LEGAL_VERSIONS[kind])
      await db.insertConsents(kinds.map(kind => ({ userId: id, kind, version: versionOf(kind), agreedAt })))
      const copy = {}
      if (kinds.includes('terms')) copy.termsVersion = LEGAL_VERSIONS.terms
      if (kinds.includes('privacy')) copy.privacyVersion = LEGAL_VERSIONS.privacy
      if (kinds.includes('marketing')) copy.marketingAgreedAt = agreedAt
      return Object.keys(copy).length ? db.updateUser(id, copy) : db.getUserById(id)
    },
    async withdrawMarketing(id, now = new Date()) {
      await db.withdrawMarketingConsent(id, now.toISOString())
      return db.updateUser(id, { marketingAgreedAt: null })
    },
    updateProfile: (id, profile) => db.updateUser(id, profile),
    // 행은 남기고(수업 작성자 등 참조 유지) 식별 정보만 지운다. deactivatedAt도 채워 로그인을 막는다.
    async withdraw(id, now = new Date()) {
      const at = now.toISOString()
      await db.withdrawMarketingConsent(id, at)
      return db.updateUser(id, {
        email: null, username: null, affiliation: null, signupRole: null, emailVerifiedAt: null,
        termsVersion: null, privacyVersion: null, marketingAgreedAt: null,
        displayName: WITHDRAWN_NAME, passwordHash: '', withdrawnAt: at, deactivatedAt: at,
      })
    },
    async isLastActiveMaster(target) {
      if (target.role !== 'master' || target.deactivatedAt) return false
      return (await db.countActiveMasters()) <= 1
    },
    pruneUnverifiedSignups: (now = new Date()) =>
      db.deleteUnverifiedSignupsBefore(new Date(now.getTime() - UNVERIFIED_SIGNUP_DAYS * DAY_MS).toISOString()),
```

- [ ] **Step 4: authEvents.js 구현**

```js
// 부정 이용 대응용 접속 기록. 이메일·입력한 아이디·비밀번호는 남기지 않는다.
const DAY_MS = 24 * 60 * 60 * 1000
const RETENTION_DAYS = 365

export function createAuthEvents({ db, now = () => new Date() }) {
  return {
    // 기다리지 않는다. 저장이 실패해도 요청은 그대로 진행한다.
    record(type, { userId = null, ip = null } = {}) {
      Promise.resolve()
        .then(() => db.insertAuthEvent({ userId, type, ip }))
        .catch(err => console.error('auth event failed:', type, err?.message ?? err))
    },
    pruneOld: () => db.deleteAuthEventsBefore(new Date(now().getTime() - RETENTION_DAYS * DAY_MS).toISOString()),
  }
}

// 접속 기록을 주입받지 않은 라우터(기존 테스트 등)용
export const noopAuthEvents = { record() {}, pruneOld: async () => {} }
```

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run server`
Expected: PASS

- [ ] **Step 6: 커밋**

```bash
git add server/auth/users.js server/auth/users.test.js server/auth/routes.test.js server/auth/authEvents.js server/auth/authEvents.test.js
git commit -m "feat: add signup, consent and withdrawal account services"
```

(정확 비교 테스트를 더 고쳤다면 그 파일도 함께 올린다.)

---

### Task 3: 잠금과 기존 라우트 보강

**Files:**
- Modify: `server/auth/middleware.js`, `server/auth/accessPolicy.js`, `server/auth/routes.js`, `server/security.js`, `server/mail/templates.js`
- Test: `server/auth/middleware.test.js`(없으면 새로), `server/auth/accessPolicy.test.js`, `server/auth/routes.test.js`, `server/security.test.js`, `server/mail/templates.test.js`
- Modify: `server/auth/testing/startAuthApp.js`

- [ ] **Step 1: 테스트 작성**

`server/auth/middleware.test.js`(새 파일이면 아래 전체, 있으면 describe만 추가):

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { requireRole } from './middleware.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

function run(mw, user) {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) }
  const next = vi.fn()
  mw({ user }, res, next)
  return { res, next }
}

const SIGNED = { id: 'u', role: 'member', selfSignup: true, emailVerifiedAt: 't', termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy }

describe('requireRole과 가입 회원 상태', () => {
  it('미인증 가입 회원은 403 EMAIL_UNVERIFIED, allowPending이면 통과', () => {
    const user = { ...SIGNED, emailVerifiedAt: null }
    const blocked = run(requireRole('member'), user)
    expect(blocked.res.status).toHaveBeenCalledWith(403)
    expect(blocked.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'EMAIL_UNVERIFIED' }))
    expect(run(requireRole('member', { allowPending: true }), user).next).toHaveBeenCalled()
  })

  it('재동의가 필요하면 403 CONSENT_REQUIRED', () => {
    const { res } = run(requireRole('member'), { ...SIGNED, termsVersion: 'old' })
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CONSENT_REQUIRED' }))
  })

  it('마스터가 만든 미인증 교사는 영향이 없다', () => {
    expect(run(requireRole('teacher'), { id: 't', role: 'teacher', selfSignup: false, emailVerifiedAt: null }).next).toHaveBeenCalled()
  })

  it('상태가 정상인 가입 회원은 통과', () => {
    expect(run(requireRole('member'), SIGNED).next).toHaveBeenCalled()
  })
})
```

`server/auth/accessPolicy.test.js`에 추가(파일의 기존 import에 `canUseClass`가 없으면 더한다):

```js
describe('가입 회원 상태와 교사 판단', () => {
  it('교사로 승격된 미인증 가입 회원은 교사로 보지 않는다', () => {
    const pendingTeacher = { id: 'x', role: 'teacher', selfSignup: true, emailVerifiedAt: null }
    expect(canUseClass({ user: pendingTeacher, classPass: null }, 'c1')).toBe(false)
    expect(canUseClass({ user: { id: 't', role: 'teacher' }, classPass: null }, 'c1')).toBe(true)
  })
})
```

`server/security.test.js`의 `describe('createLimiter')` 끝에 추가(파일의 기존 테스트가 limiter를 시험하는 방식을 따른다. 아래는 express 앱을 띄우는 방식의 예):

```js
  it('windowMs를 받아 창 길이를 바꾼다', () => {
    const limiter = createLimiter({ key: 'ip', limit: 1, windowMs: 60 * 60 * 1000 })
    expect(typeof limiter).toBe('function')
  })
```

`server/mail/templates.test.js`에 추가(import에 `signupExistingMail` 더하기):

```js
  it('이미 가입된 주소 메일은 재설정 화면 링크를 담는다', () => {
    const mail = signupExistingMail({ link: 'https://app.example.com/forgot-password' })
    expect(mail.subject).toContain('이미 가입된')
    expect(mail.text).toContain('https://app.example.com/forgot-password')
    expect(mail.html).not.toMatch(/<img/i)
  })
```

`server/auth/routes.test.js`에 추가:

```js
describe('가입 회원 잠금과 접속 기록', () => {
  async function signupUser(app, { verified = false } = {}) {
    const user = await app.users.createSignupUser({ email: 'kim@x.com', password: 'password-1', displayName: '김' })
    await app.users.recordConsents(user.id, ['age_14', 'terms', 'privacy'])
    if (verified) await app.users.confirmEmail(user.id, 'kim@x.com')
    const res = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    return { user, cookie: res.cookie, loginBody: res.body }
  }

  it('미인증 가입 회원은 로그인되고, /me에 needsVerification이 붙는다', async () => {
    app = await startAuthApp()
    const { cookie, loginBody } = await signupUser(app)
    expect(loginBody.user.needsVerification).toBe(true)
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.needsVerification).toBe(true)
  })

  it('미인증 가입 회원은 비밀번호 변경이 막히고 인증 메일 다시 보내기는 된다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app)
    const pw = await app.request('PUT', '/api/auth/me/password', { cookie, body: { currentPassword: 'password-1', newPassword: 'password-2' } })
    expect(pw.status).toBe(403)
    expect(pw.body.code).toBe('EMAIL_UNVERIFIED')
    expect((await app.request('POST', '/api/auth/email/verify/send', { cookie })).status).toBe(202)
  })

  it('미인증 가입 회원은 비밀번호 없이 주소를 바로잡고, 이전 주소로 알림은 가지 않는다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app)
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'fixed@x.com' } })
    expect(res.status).toBe(202)
    expect(app.mailer.sent.map(m => m.to)).toEqual(['fixed@x.com'])
  })

  it('인증된 가입 회원이 주소를 바꿀 때는 비밀번호를 묻는다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app, { verified: true })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com' } })
    expect(res.body.code).toBe('PASSWORD_REQUIRED')
  })

  it('로그인 성공·실패를 기록하고 입력한 아이디는 남기지 않는다', async () => {
    app = await startAuthApp()
    await app.users.createUser({ username: 'kim', password: 'password-1' })
    await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'nope' } })
    await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    await new Promise(resolve => setImmediate(resolve))
    expect(app.db._authEvents.map(e => e.type)).toEqual(['login_fail', 'login_ok'])
    expect(JSON.stringify(app.db._authEvents)).not.toContain('kim')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/middleware.test.js server/auth/accessPolicy.test.js server/auth/routes.test.js server/mail/templates.test.js`
Expected: FAIL

- [ ] **Step 3: middleware.js** — import 줄과 `requireRole`, `isStaff`를 바꾼다.

```js
import { roleAtLeast, ROLES, pendingReason } from './users.js'
```

```js
export function isStaff(req) {
  return Boolean(req.user && roleAtLeast(req.user.role, 'teacher') && !pendingReason(req.user))
}
```

```js
const PENDING_BODIES = {
  verify: { error: '이메일 인증이 필요해요', code: 'EMAIL_UNVERIFIED' },
  consent: { error: '바뀐 약관에 동의해 주세요', code: 'CONSENT_REQUIRED' },
}

// allowPending: 미인증·재동의가 필요한 가입 회원도 통과시킨다 (내 정보, 로그아웃, 인증 메일, 주소 바로잡기, 재동의).
export function requireRole(minRole, { allowPending = false } = {}) {
  if (!ROLES.includes(minRole)) throw new Error(`unknown role: ${minRole}`)
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
    if (!roleAtLeast(req.user.role, minRole)) return res.status(403).json({ error: '권한이 없습니다', code: 'FORBIDDEN' })
    const pending = pendingReason(req.user)
    if (pending && !allowPending) return res.status(403).json(PENDING_BODIES[pending])
    if (roleAtLeast(req.user.role, 'teacher')) req.admin = toAdminContext(req.user)
    next()
  }
}
```

- [ ] **Step 4: accessPolicy.js** — import에 `pendingReason`을 더하고 `isTeacher`를 바꾼다.

```js
import { roleAtLeast, pendingReason } from './users.js'
```

```js
// 교사로 승격된 가입 회원도 인증·재동의가 끝나기 전에는 교사로 보지 않는다.
function isTeacher(user) {
  return Boolean(user && roleAtLeast(user.role, 'teacher') && !pendingReason(user))
}
```

`POLICY`의 공개 영역 끝(`['GET', /^\/api\/official-rankings$/, 'public'],` 다음)에 추가:

```js
  ['POST', /^\/api\/csp-report$/, 'public'],
```

`accessPolicy.test.js`의 `ALL_ROUTES` 공개 영역에 아래 줄을 추가한다(이후 Task에서 생기는 경로까지 미리 넣는다).

```js
  ['GET', '/api/auth/config', 'public'],
  ['POST', '/api/auth/signup', 'public'],
  ['PUT', '/api/auth/me/profile', 'public'], // 라우터 안에서 requireRole('member')
  ['PUT', '/api/auth/me/marketing', 'public'], // 라우터 안에서 requireRole('member')
  ['POST', '/api/auth/consents', 'public'], // 라우터 안에서 requireRole('member', allowPending)
  ['POST', '/api/auth/me/withdraw', 'public'], // 라우터 안에서 requireRole('member')
  ['POST', '/api/csp-report', 'public'],
```

- [ ] **Step 5: security.js** — `createLimiter`에 `windowMs`를 받는다.

```js
export function createLimiter({ key = 'ip', limit = DEFAULT_LIMIT, message = TOO_MANY, skipSuccessful = true, windowMs = LIMIT_WINDOW_MS } = {}) {
  return rateLimit({
    windowMs,
```

위 주석의 "10분 창에" 줄을 "기본 10분 창(windowMs로 바꿀 수 있다)에"로 고친다.

- [ ] **Step 6: templates.js** — 끝에 추가하고, 첫 줄 주석의 "메일 4종"을 "메일 5종"으로 고친다.

```js
// 이미 쓰는 주소로 가입을 시도했을 때. 가입 여부를 화면으로 알 수 없게, 안내는 메일로만 한다.
export function signupExistingMail({ link }) {
  return compose('[머니빌리지] 이미 가입된 이메일', [
    '이 주소로 머니빌리지 회원가입 요청이 있었지만, 이미 가입된 주소예요.',
    '비밀번호를 잊었다면 아래 링크에서 재설정할 수 있어요.',
    '본인이 요청하지 않았다면 이 메일을 무시해 주세요.',
  ], link)
}
```

- [ ] **Step 7: routes.js**

(1) import에 추가: `import { noopAuthEvents } from './authEvents.js'`.

(2) 주입 주석에 `//   authEvents             authEvents.js 서비스 (접속 기록)`를 더하고, 함수 인자 끝에 `authEvents = noopAuthEvents`를 추가한다.

(3) `/login` 안:

```js
    const user = await users.verifyLogin(login, password)
    if (!user) {
      authEvents.record('login_fail', { ip: req.ip })
      return res.status(401).json({ error: '아이디(이메일) 또는 비밀번호가 올바르지 않습니다' })
    }
```

그리고 `res.json({ user: publicUser(user) })` 바로 앞에 `authEvents.record('login_ok', { userId: user.id, ip: req.ip })`.

(4) `/me/password`: `await users.updatePassword(req.user.id, newPassword)` 다음 줄에 `authEvents.record('password_change', { userId: req.user.id, ip: req.ip })`.

(5) `PUT /me/email`: `requireRole('member')` → `requireRole('member', { allowPending: true })`. 비밀번호 확인 블록과 이전 주소 알림을 아래처럼 바꾼다.

```js
    // 미인증 가입 회원은 아직 메일함을 증명하지 못한 상태라 주소를 바로잡을 때 비밀번호를 묻지 않는다(로그인 때 확인했다).
    // 그 밖에는 이메일이 비밀번호 재설정 수단이므로, 세션만 가진 사람이 주소를 바꾸지 못하게 현재 비밀번호를 확인한다.
    const unprovenSignup = Boolean(req.user.selfSignup && !req.user.emailVerifiedAt)
    if (!unprovenSignup) {
      const { currentPassword } = req.body
      if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
        return res.status(400).json({ error: '현재 비밀번호를 입력해주세요', code: 'PASSWORD_REQUIRED' })
      }
      if (!(await users.verifyPassword(req.user.id, currentPassword))) {
        return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' })
      }
    }
    if (!(await sendVerifyMail(res, req.user, nextEmail, changeEmailMail))) return
    // 이전 주소가 인증된 주소일 때만 알린다.
    if (currentEmail && req.user.emailVerifiedAt) {
```

(6) `POST /email/verify/send`: `requireRole('member')` → `requireRole('member', { allowPending: true })`.

(7) `POST /email/verify`: `res.json({ email: updated.email })` 앞에 `authEvents.record('email_verified', { userId: user.id, ip: req.ip })`.

(8) `/password-reset/confirm`: `await users.updatePassword(user.id, newPassword)` 다음 줄에 `authEvents.record('password_reset', { userId: user.id, ip: req.ip })`.

(9) 첫 줄 주석을 `// /api/auth: 로그인·로그아웃·내 정보·내 비밀번호·내 이메일·이메일 인증·비밀번호 재설정. 가입은 signupRoutes.js, 내 정보 수정·탈퇴는 accountRoutes.js.`로 바꾼다.

- [ ] **Step 8: startAuthApp.js** — 접속 기록을 실제로 남기게 한다.

import 추가: `import { createAuthEvents } from '../authEvents.js'`. `const emailTokens = ...` 다음에 `const authEvents = createAuthEvents({ db })`. `createAuthRouter({...})` 인자에 `authEvents`를 더하고, 반환 객체에 `authEvents`를 더한다.

- [ ] **Step 9: 통과 확인**

Run: `npx vitest run server`
Expected: PASS

- [ ] **Step 10: 커밋**

```bash
git add server/auth/middleware.js server/auth/middleware.test.js server/auth/accessPolicy.js server/auth/accessPolicy.test.js server/auth/routes.js server/auth/routes.test.js server/security.js server/security.test.js server/mail/templates.js server/mail/templates.test.js server/auth/testing/startAuthApp.js
git commit -m "feat: gate pending signup accounts and record auth events"
```

---

### Task 4: 가입 API

**Files:**
- Create: `server/auth/signupRoutes.js`, `server/auth/signupRoutes.test.js`
- Modify: `server/auth/testing/startAuthApp.js`

- [ ] **Step 1: startAuthApp에 가입 라우터 연결**

import 추가: `import { createSignupRouter } from '../signupRoutes.js'`.

`startAuthApp`의 옵션 객체에 `signupOpen = () => true, signupLimiters = [], mailerOverride = null`을 추가하고, `const mailer = ...`를 `const mailer = mailerOverride ?? createMailer({ config: { mode: 'memory' }, log: () => {} })`로 바꾼다. `app.use('/api/auth', createAuthRouter(...))` 다음에 추가:

```js
  app.use('/api/auth', createSignupRouter({
    users, emailTokens, mailer, appOrigin: 'http://localhost:5173', authEvents, signupOpen, signupLimiters,
  }))
```

- [ ] **Step 2: 테스트 작성** — `server/auth/signupRoutes.test.js`

```js
// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'
import { isSignupOpen } from './signupRoutes.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

let app
afterEach(() => app?.close())

const BODY = {
  email: 'Kim@X.com', password: 'password-1', displayName: ' 김 ', signupRole: 'parent', affiliation: '',
  consents: { age14: true, terms: true, privacy: true, marketing: false },
  versions: { ...LEGAL_VERSIONS },
  website: '',
}

const signup = (body = BODY) => app.request('POST', '/api/auth/signup', { body })
const waitMail = count => vi.waitFor(() => expect(app.mailer.sent).toHaveLength(count))

describe('isSignupOpen', () => {
  it('SIGNUP_READY와 SIGNUP_ENABLED=true가 모두 있어야 연다', () => {
    expect(isSignupOpen({ SIGNUP_ENABLED: 'true' }, true)).toBe(true)
    expect(isSignupOpen({ SIGNUP_ENABLED: 'true' }, false)).toBe(false)
    expect(isSignupOpen({}, true)).toBe(false)
  })
})

describe('GET /api/auth/config', () => {
  it('가입 열림 여부를 알려 준다', async () => {
    app = await startAuthApp({ signupOpen: () => false })
    expect((await app.request('GET', '/api/auth/config')).body).toEqual({ signupEnabled: false })
  })
})

describe('POST /api/auth/signup', () => {
  it('새 주소: 202, 가입 회원 생성, 동의 기록, 인증 메일, 접속 기록', async () => {
    app = await startAuthApp()
    const res = await signup()
    expect(res.status).toBe(202)
    expect(res.body).toEqual({ message: '메일함을 확인해 주세요' })
    await waitMail(1)
    expect(app.mailer.sent[0]).toMatchObject({ to: 'kim@x.com', subject: '[머니빌리지] 이메일 인증' })
    const user = await app.users.findByEmail('kim@x.com')
    expect(user).toMatchObject({
      role: 'member', selfSignup: true, username: null, displayName: '김', signupRole: 'parent', affiliation: null,
      termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, marketingAgreedAt: null,
    })
    expect(app.db._consents.map(c => c.kind)).toEqual(['age_14', 'terms', 'privacy'])
    expect(app.db._authEvents.map(e => e.type)).toContain('signup')
  })

  it('마케팅에 동의하면 기록과 사본이 남는다', async () => {
    app = await startAuthApp()
    await signup({ ...BODY, consents: { ...BODY.consents, marketing: true } })
    await waitMail(1)
    expect((await app.users.findByEmail('kim@x.com')).marketingAgreedAt).not.toBeNull()
    expect(app.db._consents.map(c => c.kind)).toContain('marketing')
  })

  it('이미 쓰는 주소: 같은 202, 계정은 그대로, "이미 가입된" 메일', async () => {
    app = await startAuthApp()
    const existing = await app.users.createUser({ username: 'kim', email: 'kim@x.com', displayName: '원래', password: 'old-password' })
    const res = await signup()
    expect(res.status).toBe(202)
    expect(res.body).toEqual({ message: '메일함을 확인해 주세요' })
    await waitMail(1)
    expect(app.mailer.sent[0].subject).toBe('[머니빌리지] 이미 가입된 이메일')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/forgot-password')
    expect(await app.users.getUser(existing.id)).toMatchObject({ displayName: '원래', selfSignup: false })
    expect(await app.users.verifyLogin('kim', 'old-password')).not.toBeNull()
  })

  it('미인증 가입 계정의 주소: 새 입력으로 덮어쓰고 인증 메일을 다시 보낸다', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    await signup({ ...BODY, password: 'password-2', displayName: '이' })
    await waitMail(2)
    expect(app.mailer.sent[1].subject).toBe('[머니빌리지] 이메일 인증')
    expect(await app.users.verifyLogin('kim@x.com', 'password-2')).toMatchObject({ displayName: '이' })
  })

  it('숨은 칸에 값이 있으면 같은 202, 아무것도 만들지 않는다', async () => {
    app = await startAuthApp()
    const res = await signup({ ...BODY, website: 'http://spam' })
    expect(res.status).toBe(202)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(app.mailer.sent).toHaveLength(0)
    expect(await app.users.findByEmail('kim@x.com')).toBeNull()
  })

  it('응답은 메일 발송을 기다리지 않는다', async () => {
    const hanging = { sent: [], send: () => new Promise(() => {}) }
    app = await startAuthApp({ mailerOverride: hanging })
    expect((await signup()).status).toBe(202)
  })

  it('가입이 닫혀 있으면 404 SIGNUP_CLOSED', async () => {
    app = await startAuthApp({ signupOpen: () => false })
    const res = await signup()
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('SIGNUP_CLOSED')
  })

  it.each([
    [{ consents: { ...BODY.consents, age14: false } }, 'consents'],
    [{ consents: { ...BODY.consents, terms: false } }, 'consents'],
    [{ consents: { ...BODY.consents, privacy: undefined } }, 'consents'],
    [{ email: 'bad' }, 'email'],
    [{ password: 'short' }, 'password'],
    [{ displayName: '   ' }, 'displayName'],
    [{ signupRole: 'master' }, 'signupRole'],
    [{ affiliation: 'a'.repeat(41) }, 'affiliation'],
  ])('입력 오류 %j → 400 field=%s', async (patch, field) => {
    app = await startAuthApp()
    const res = await signup({ ...BODY, ...patch })
    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ code: 'INVALID_INPUT', field })
  })

  it('화면이 보여 준 약관 버전이 다르면 400 CONSENT_OUTDATED', async () => {
    app = await startAuthApp()
    const res = await signup({ ...BODY, versions: { ...LEGAL_VERSIONS, terms: 'old' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('CONSENT_OUTDATED')
    const marketing = await signup({
      ...BODY, consents: { ...BODY.consents, marketing: true }, versions: { ...LEGAL_VERSIONS, marketing: 'old' },
    })
    expect(marketing.body.code).toBe('CONSENT_OUTDATED')
  })

  it('가입 후 인증하면 needsVerification이 풀린다', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    const token = new URL(app.mailer.sent[0].text.match(/https?:\/\/\S+/)[0]).searchParams.get('token')
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token } })).status).toBe(200)
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    expect(login.body.user).toMatchObject({ needsVerification: false, needsConsent: false, emailVerified: true })
  })
})
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run server/auth/signupRoutes.test.js`
Expected: FAIL (모듈 없음)

- [ ] **Step 4: 구현** — `server/auth/signupRoutes.js`

```js
// /api/auth/config, /api/auth/signup: 만 14세 이상 회원가입.
// 가입 여부를 화면·응답 시간으로 알 수 없게, 검사를 통과한 요청은 언제나 같은 202를 먼저 보내고 나머지는 뒤에서 처리한다.
import express from 'express'
import { isValidEmail, normalizeEmail, normalizeProfile, PROFILE_ERRORS, MIN_PASSWORD_LENGTH } from './users.js'
import { noopAuthEvents } from './authEvents.js'
import { LEGAL_VERSIONS, SIGNUP_READY } from '../../shared/legalVersions.js'
import { buildEmailLink, verifyEmailMail, signupExistingMail } from '../mail/templates.js'

const SIGNUP_ACCEPTED = { message: '메일함을 확인해 주세요' }
const REQUIRED_CONSENTS = ['age14', 'terms', 'privacy']

// 약관 빈칸을 채운 코드(SIGNUP_READY)와 운영 스위치(SIGNUP_ENABLED)가 모두 켜져야 연다.
export function isSignupOpen(env = process.env, ready = SIGNUP_READY) {
  return ready === true && env.SIGNUP_ENABLED === 'true'
}

function invalid(res, field, error) {
  return res.status(400).json({ error, code: 'INVALID_INPUT', field })
}

// 주입 항목:
//   users, emailTokens, mailer, appOrigin   routes.js와 같다
//   authEvents        접속 기록
//   signupOpen        () => boolean (테스트에서 바꾼다)
//   signupLimiters    /signup에 순서대로 적용할 미들웨어 배열
export function createSignupRouter({
  users, emailTokens, mailer, appOrigin, authEvents = noopAuthEvents,
  signupOpen = () => isSignupOpen(), signupLimiters = [],
}) {
  const router = express.Router()

  router.get('/config', (_req, res) => {
    res.json({ signupEnabled: signupOpen() })
  })

  async function sendVerify(user) {
    const token = await emailTokens.issue(user.id, 'verify_email', user.email)
    const link = buildEmailLink(appOrigin, '/verify-email', token)
    await mailer.send({ to: user.email, ...verifyEmailMail({ link }) })
  }

  async function processSignup(input, ip, retried = false) {
    const kinds = ['age_14', 'terms', 'privacy', ...(input.marketing ? ['marketing'] : [])]
    const existing = await users.findByEmail(input.email)
    if (!existing) {
      let created
      try {
        created = await users.createSignupUser(input)
      } catch (err) {
        // 같은 주소로 동시에 가입하면 한쪽은 23505. 이미 쓰는 주소로 다시 처리한다.
        if (err?.code === '23505' && !retried) return processSignup(input, ip, true)
        throw err
      }
      await users.recordConsents(created.id, kinds)
      authEvents.record('signup', { userId: created.id, ip })
      return sendVerify(created)
    }
    if (existing.selfSignup && !existing.emailVerifiedAt && !existing.withdrawnAt) {
      const updated = await users.overwriteSignup(existing.id, input)
      if (!input.marketing && existing.marketingAgreedAt) await users.withdrawMarketing(existing.id)
      await users.recordConsents(existing.id, kinds)
      return sendVerify(updated)
    }
    await mailer.send({ to: existing.email, ...signupExistingMail({ link: `${appOrigin}/forgot-password` }) })
  }

  router.post('/signup', ...signupLimiters, (req, res) => {
    if (!signupOpen()) return res.status(404).json({ error: '지금은 회원가입을 받지 않아요', code: 'SIGNUP_CLOSED' })
    const body = req.body ?? {}
    // 숨은 칸을 채우는 것은 자동 가입 프로그램뿐이다. 같은 응답만 주고 아무것도 하지 않는다.
    if (typeof body.website === 'string' && body.website.trim() !== '') return res.status(202).json(SIGNUP_ACCEPTED)
    const consents = body.consents ?? {}
    if (!REQUIRED_CONSENTS.every(key => consents[key] === true)) return invalid(res, 'consents', '필수 항목에 동의해 주세요')
    if (!isValidEmail(body.email)) return invalid(res, 'email', '이메일 형식이 올바르지 않습니다')
    if (typeof body.password !== 'string' || body.password.length < MIN_PASSWORD_LENGTH) {
      return invalid(res, 'password', `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다`)
    }
    const profile = normalizeProfile(body)
    if (profile.field) return invalid(res, profile.field, PROFILE_ERRORS[profile.field])
    const marketing = consents.marketing === true
    const versions = body.versions ?? {}
    const outdated = versions.terms !== LEGAL_VERSIONS.terms || versions.privacy !== LEGAL_VERSIONS.privacy
      || (marketing && versions.marketing !== LEGAL_VERSIONS.marketing)
    if (outdated) return res.status(400).json({ error: '약관이 바뀌었어요. 새로고침해 주세요', code: 'CONSENT_OUTDATED' })

    res.status(202).json(SIGNUP_ACCEPTED)
    const input = { email: normalizeEmail(body.email), password: body.password, ...profile.value, marketing }
    processSignup(input, req.ip).catch(err => console.error('signup failed:', err?.message ?? err))
  })

  return router
}
```

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run server`
Expected: PASS

- [ ] **Step 6: 커밋**

```bash
git add server/auth/signupRoutes.js server/auth/signupRoutes.test.js server/auth/testing/startAuthApp.js
git commit -m "feat: add self signup with consent records"
```

---

### Task 5: 내 정보·재동의·탈퇴 API와 회원 관리 보강

**Files:**
- Create: `server/auth/accountRoutes.js`, `server/auth/accountRoutes.test.js`
- Modify: `server/auth/userAdminRoutes.js`, `server/auth/userAdminRoutes.test.js`(없으면 `routes.test.js`의 회원 관리 테스트가 있는 파일), `server/auth/testing/startAuthApp.js`

- [ ] **Step 1: startAuthApp에 내 정보 라우터 연결**

import 추가: `import { createAccountRouter } from '../accountRoutes.js'`. 옵션에 `withdrawLimiter = pass` 추가. 가입 라우터 다음에:

```js
  app.use('/api/auth', createAccountRouter({ users, sessions, emailTokens, authEvents, secureCookies: false, withdrawLimiter }))
```

`createUserAdminRouter({ users, sessions, accountLimiter })` → `createUserAdminRouter({ users, sessions, accountLimiter, authEvents })`.

- [ ] **Step 2: 테스트 작성** — `server/auth/accountRoutes.test.js`

```js
// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
import { WITHDRAWN_NAME } from './users.js'

let app
afterEach(() => app?.close())

const flush = () => new Promise(resolve => setImmediate(resolve))

describe('PUT /api/auth/me/profile', () => {
  it('이름·역할·소속을 고친다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/profile', { cookie, body: { displayName: ' 김 ', signupRole: 'teacher', affiliation: '학원' } })
    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({ displayName: '김', signupRole: 'teacher', affiliation: '학원' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.displayName).toBe('김')
  })

  it('이름이 비면 400 field=displayName', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/profile', { cookie, body: { displayName: '' } })
    expect(res.status).toBe(400)
    expect(res.body.field).toBe('displayName')
  })
})

describe('PUT /api/auth/me/marketing', () => {
  it('동의하고 철회할 수 있다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/marketing', { cookie, body: { agreed: true } })).body.user.marketingAgreed).toBe(true)
    expect((await app.request('PUT', '/api/auth/me/marketing', { cookie, body: { agreed: false } })).body.user.marketingAgreed).toBe(false)
    expect(app.db._consents[0].withdrawnAt).not.toBeNull()
  })

  it('불리언이 아니면 400', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/marketing', { cookie, body: { agreed: 'yes' } })).status).toBe(400)
  })
})

describe('POST /api/auth/consents', () => {
  async function staleSignup() {
    const user = await app.users.createSignupUser({ email: 'kim@x.com', password: 'password-1', displayName: '김' })
    await app.users.confirmEmail(user.id, 'kim@x.com')
    await app.db.updateUser(user.id, { termsVersion: 'old', privacyVersion: 'old' })
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    return login.cookie
  }

  it('재동의가 필요한 회원이 현재 버전에 동의하면 풀린다', async () => {
    app = await startAuthApp()
    const cookie = await staleSignup()
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.needsConsent).toBe(true)
    const res = await app.request('POST', '/api/auth/consents', { cookie, body: { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy } })
    expect(res.status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.needsConsent).toBe(false)
  })

  it('버전이 다르면 400 CONSENT_OUTDATED', async () => {
    app = await startAuthApp()
    const cookie = await staleSignup()
    const res = await app.request('POST', '/api/auth/consents', { cookie, body: { terms: 'old', privacy: LEGAL_VERSIONS.privacy } })
    expect(res.body.code).toBe('CONSENT_OUTDATED')
  })
})

describe('POST /api/auth/me/withdraw', () => {
  it('비밀번호가 없으면 PASSWORD_REQUIRED, 틀리면 WRONG_PASSWORD', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('POST', '/api/auth/me/withdraw', { cookie, body: {} })).body.code).toBe('PASSWORD_REQUIRED')
    expect((await app.request('POST', '/api/auth/me/withdraw', { cookie, body: { currentPassword: 'nope' } })).body.code).toBe('WRONG_PASSWORD')
  })

  it('탈퇴하면 식별 정보가 지워지고 세션·토큰이 사라지며 다시 로그인할 수 없다', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ username: 'kim', email: 'kim@x.com' })
    await app.emailTokens.issue(user.id, 'verify_email', 'kim@x.com')
    const res = await app.request('POST', '/api/auth/me/withdraw', { cookie, body: { currentPassword: 'password-1' } })
    expect(res.status).toBe(204)
    expect(res.cookie).toBe('mv_session=')
    expect(await app.users.getUser(user.id)).toMatchObject({ username: null, email: null, displayName: WITHDRAWN_NAME })
    expect((await app.request('GET', '/api/auth/me', { cookie })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })).status).toBe(401)
    expect(app.db._emailTokens.size).toBe(0)
    await flush()
    expect(app.db._authEvents.map(e => e.type)).toContain('withdraw')
  })

  it('마지막 활성 마스터는 409 LAST_MASTER', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    const res = await app.request('POST', '/api/auth/me/withdraw', { cookie, body: { currentPassword: 'password-1' } })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('LAST_MASTER')
  })

  it('미인증 가입 회원은 탈퇴 대신 인증 안내를 받는다 (403)', async () => {
    app = await startAuthApp()
    await app.users.createSignupUser({ email: 'kim@x.com', password: 'password-1', displayName: '김' })
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    const res = await app.request('POST', '/api/auth/me/withdraw', { cookie: login.cookie, body: { currentPassword: 'password-1' } })
    expect(res.status).toBe(403)
  })
})
```

회원 관리 테스트(`server/auth/userAdminRoutes.test.js`, 없으면 회원 관리 테스트가 있는 파일)에 추가:

```js
describe('회원 관리와 가입 회원', () => {
  it('목록에 가입 회원 필드가 있다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    await app.users.createSignupUser({ email: 'p@x.com', password: 'password-1', displayName: '부모', signupRole: 'teacher' })
    const res = await app.request('GET', '/api/admin/users', { cookie })
    expect(res.body.users.find(u => u.email === 'p@x.com')).toMatchObject({
      selfSignup: true, signupRole: 'teacher', emailVerified: false, withdrawnAt: null,
    })
  })

  it('탈퇴한 계정은 역할 변경·비활성화가 409 WITHDRAWN', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    const target = await app.users.createUser({ username: 'gone', password: 'password-1' })
    await app.users.withdraw(target.id)
    const patch = await app.request('PATCH', `/api/admin/users/${target.id}`, { cookie, body: { role: 'teacher' } })
    expect(patch.status).toBe(409)
    expect(patch.body.code).toBe('WITHDRAWN')
    expect((await app.request('DELETE', `/api/admin/users/${target.id}`, { cookie })).status).toBe(409)
  })

  it('역할 변경·비활성화를 접속 기록에 남긴다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    const target = await app.users.createUser({ username: 't', password: 'password-1', role: 'member' })
    await app.request('PATCH', `/api/admin/users/${target.id}`, { cookie, body: { role: 'teacher' } })
    await app.request('DELETE', `/api/admin/users/${target.id}`, { cookie })
    await new Promise(resolve => setImmediate(resolve))
    expect(app.db._authEvents.map(e => e.type)).toEqual(expect.arrayContaining(['role_change', 'deactivate']))
  })
})
```

(새 파일이면 맨 위에 `// @vitest-environment node`, `import { describe, it, expect, afterEach } from 'vitest'`, `import { startAuthApp } from './testing/startAuthApp.js'`, `let app`, `afterEach(() => app?.close())`를 둔다.)

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run server/auth/accountRoutes.test.js server/auth/userAdminRoutes.test.js`
Expected: FAIL

- [ ] **Step 4: 구현** — `server/auth/accountRoutes.js`

```js
// /api/auth 아래 내 정보 수정·소식 수신 동의·재동의·탈퇴.
import express from 'express'
import { publicUser, normalizeProfile, PROFILE_ERRORS } from './users.js'
import { requireRole } from './middleware.js'
import { clearSessionCookie } from './cookies.js'
import { noopAuthEvents } from './authEvents.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

const pass = (_req, _res, next) => next()

// 주입 항목: users, sessions, emailTokens, authEvents, secureCookies, withdrawLimiter(계정 기준)
export function createAccountRouter({ users, sessions, emailTokens, authEvents = noopAuthEvents, secureCookies, withdrawLimiter = pass }) {
  const router = express.Router()

  router.put('/me/profile', requireRole('member'), async (req, res) => {
    const profile = normalizeProfile(req.body ?? {})
    if (profile.field) {
      return res.status(400).json({ error: PROFILE_ERRORS[profile.field], code: 'INVALID_INPUT', field: profile.field })
    }
    const updated = await users.updateProfile(req.user.id, profile.value)
    await sessions.evictUser(req.user.id)
    res.json({ user: publicUser(updated) })
  })

  router.put('/me/marketing', requireRole('member'), async (req, res) => {
    const { agreed } = req.body ?? {}
    if (typeof agreed !== 'boolean') return res.status(400).json({ error: '동의 여부가 올바르지 않습니다' })
    const updated = agreed ? await users.recordConsents(req.user.id, ['marketing']) : await users.withdrawMarketing(req.user.id)
    await sessions.evictUser(req.user.id)
    res.json({ user: publicUser(updated) })
  })

  // 약관이 바뀐 뒤 다음 로그인 때 받는 재동의. 화면이 보여 준 버전이 현재 버전과 같아야 한다.
  router.post('/consents', requireRole('member', { allowPending: true }), async (req, res) => {
    const { terms, privacy } = req.body ?? {}
    if (terms !== LEGAL_VERSIONS.terms || privacy !== LEGAL_VERSIONS.privacy) {
      return res.status(400).json({ error: '약관이 바뀌었어요. 새로고침해 주세요', code: 'CONSENT_OUTDATED' })
    }
    await users.recordConsents(req.user.id, ['terms', 'privacy'])
    await sessions.evictUser(req.user.id)
    res.status(204).end()
  })

  router.post('/me/withdraw', requireRole('member'), withdrawLimiter, async (req, res) => {
    const { currentPassword } = req.body ?? {}
    if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
      return res.status(400).json({ error: '현재 비밀번호를 입력해주세요', code: 'PASSWORD_REQUIRED' })
    }
    if (!(await users.verifyPassword(req.user.id, currentPassword))) {
      return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' })
    }
    const target = await users.getUser(req.user.id)
    if (await users.isLastActiveMaster(target)) {
      return res.status(409).json({ error: '마지막 마스터는 탈퇴할 수 없습니다', code: 'LAST_MASTER' })
    }
    await users.withdraw(req.user.id)
    await emailTokens.revokeAll(req.user.id)
    await sessions.deleteUserSessions(req.user.id)
    await sessions.evictUser(req.user.id)
    authEvents.record('withdraw', { userId: req.user.id, ip: req.ip })
    clearSessionCookie(res, { secure: secureCookies })
    res.status(204).end()
  })

  return router
}
```

- [ ] **Step 5: userAdminRoutes.js**

(1) import에 `import { noopAuthEvents } from './authEvents.js'`.

(2) `adminView`에 필드 추가:

```js
function adminView(user) {
  return {
    ...publicUser(user),
    createdAt: user.createdAt ?? null,
    lastLoginAt: user.lastLoginAt ?? null,
    deactivatedAt: user.deactivatedAt ?? null,
    withdrawnAt: user.withdrawnAt ?? null,
  }
}
```

(`selfSignup`, `signupRole`, `emailVerified`는 `publicUser`에 이미 있다.)

(3) 파일의 `async function isLastActiveMaster(users, target) {...}`를 지우고, 호출하는 두 곳을 `users.isLastActiveMaster(target)`로 바꾼다.

(4) `createUserAdminRouter({ users, sessions, accountLimiter, authEvents = noopAuthEvents })`.

(5) `const WITHDRAWN = { error: '탈퇴한 계정입니다', code: 'WITHDRAWN' }`를 파일 위쪽 상수로 두고, PATCH·DELETE에서 `target`을 찾은 직후(`if (!target) ...` 다음 줄)에 `if (target.withdrawnAt) return res.status(409).json(WITHDRAWN)`.

(6) PATCH 성공 시 `await sessions.deleteUserSessions(target.id)` 다음에 `authEvents.record('role_change', { userId: target.id, ip: req.ip })`, DELETE 성공 시 같은 자리에 `authEvents.record('deactivate', { userId: target.id, ip: req.ip })`.

- [ ] **Step 6: 통과 확인**

Run: `npx vitest run server`
Expected: PASS

- [ ] **Step 7: 커밋**

```bash
git add server/auth/accountRoutes.js server/auth/accountRoutes.test.js server/auth/userAdminRoutes.js server/auth/userAdminRoutes.test.js server/auth/testing/startAuthApp.js
git commit -m "feat: add profile, consent renewal and withdrawal APIs"
```

(회원 관리 테스트를 다른 파일에 넣었다면 그 파일 경로로 바꾼다.)

---

### Task 6: CSP와 서버 연결

**Files:**
- Create: `server/csp.js`, `server/csp.test.js`
- Modify: `server/index.js`

- [ ] **Step 1: 테스트 작성** — `server/csp.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import express from 'express'
import helmet from 'helmet'
import { once } from 'node:events'
import { buildCspDirectives, cspOptions, summarizeCspReport, createCspReportRouter } from './csp.js'

let server
afterEach(() => server?.close())

async function start(app) {
  server = app.listen(0)
  await once(server, 'listening')
  return `http://127.0.0.1:${server.address().port}`
}

describe('buildCspDirectives', () => {
  it('인라인 스크립트를 허용하지 않고, 운영 주소의 wss를 허용한다', () => {
    const d = buildCspDirectives({ appOrigin: 'https://app.example.com' })
    expect(d.scriptSrc).not.toContain("'unsafe-inline'")
    expect(d.scriptSrc).toContain('https://developers.kakao.com')
    expect(d.connectSrc).toEqual(["'self'", 'wss://app.example.com', 'https://*.kakao.com'])
    expect(d.objectSrc).toEqual(["'none'"])
    expect(d.reportUri).toEqual(['/api/csp-report'])
  })
})

describe('cspOptions', () => {
  it('개발에서는 끈다', () => {
    expect(cspOptions({ env: { NODE_ENV: 'development' }, appOrigin: 'http://localhost:5173' })).toBe(false)
  })

  it('운영은 기본 Report-Only, CSP_ENFORCE=true면 실제 적용', () => {
    const base = { NODE_ENV: 'production' }
    expect(cspOptions({ env: base, appOrigin: 'https://a.b' }).reportOnly).toBe(true)
    expect(cspOptions({ env: { ...base, CSP_ENFORCE: 'true' }, appOrigin: 'https://a.b' }).reportOnly).toBe(false)
  })

  it('helmet에 넘기면 헤더 이름이 바뀐다', async () => {
    const app = express()
    app.use(helmet({ contentSecurityPolicy: cspOptions({ env: { NODE_ENV: 'production' }, appOrigin: 'https://a.b' }) }))
    app.get('/', (_req, res) => res.send('ok'))
    const res = await fetch(await start(app))
    expect(res.headers.get('content-security-policy-report-only')).toContain("script-src 'self'")
    expect(res.headers.get('content-security-policy')).toBeNull()
  })
})

describe('summarizeCspReport', () => {
  it('report-uri 형식: 지시어·막힌 주소·페이지 경로, 쿼리는 뺀다', () => {
    expect(summarizeCspReport({
      'csp-report': {
        'effective-directive': 'script-src-elem',
        'blocked-uri': 'https://evil.example/x.js?k=1',
        'document-uri': 'https://app.example.com/reset-password?token=SECRET',
      },
    })).toEqual(['CSP violation: script-src-elem | https://evil.example/x.js | /reset-password'])
  })

  it('reports+json 배열 형식', () => {
    expect(summarizeCspReport([{ type: 'csp-violation', body: {
      effectiveDirective: 'img-src', blockedURL: 'inline', documentURL: 'https://app.example.com/?a=1',
    } }])).toEqual(['CSP violation: img-src | inline | /'])
  })
})

describe('createCspReportRouter', () => {
  it('두 형식을 받아 204, 로그에 토큰이 남지 않는다', async () => {
    const log = vi.fn()
    const app = express()
    app.use('/api/csp-report', createCspReportRouter({ log }))
    const base = await start(app)
    const a = await fetch(`${base}/api/csp-report`, {
      method: 'POST', headers: { 'Content-Type': 'application/csp-report' },
      body: JSON.stringify({ 'csp-report': { 'effective-directive': 'style-src', 'blocked-uri': 'inline', 'document-uri': 'https://x.y/verify-email?token=T' } }),
    })
    const b = await fetch(`${base}/api/csp-report`, {
      method: 'POST', headers: { 'Content-Type': 'application/reports+json' },
      body: JSON.stringify([{ body: { effectiveDirective: 'font-src', blockedURL: 'https://f.example/a.woff', documentURL: 'https://x.y/' } }]),
    })
    expect([a.status, b.status]).toEqual([204, 204])
    expect(log.mock.calls.flat().join('\n')).not.toContain('T')
    expect(log).toHaveBeenCalledTimes(2)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/csp.test.js`
Expected: FAIL (모듈 없음)

- [ ] **Step 3: 구현** — `server/csp.js`

```js
// CSP: 스크립트가 끼어드는 공격(XSS)이 생겨도 피해를 줄이는 마지막 방어선. 운영에서만 켠다.
// 기본은 Report-Only(막지 않고 위반만 보고). 관찰 뒤 CSP_ENFORCE=true로 실제 적용한다.
import express from 'express'

const pass = (_req, _res, next) => next()
const REPORT_TYPES = ['application/csp-report', 'application/reports+json', 'application/json']

export function buildCspDirectives({ appOrigin }) {
  const host = new URL(appOrigin).host
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", 'https://developers.kakao.com', 'https://t1.kakaocdn.net'],
    // 일부 라이브러리가 <style>을 넣어서 스타일만 인라인을 허용한다 (스크립트보다 위험이 훨씬 작다).
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
    fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    // 오래된 Safari는 'self'를 웹소켓 주소에 적용하지 않아 wss 주소를 따로 적는다.
    connectSrc: ["'self'", `wss://${host}`, 'https://*.kakao.com'],
    frameSrc: ['https://*.kakao.com'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    reportUri: ['/api/csp-report'],
  }
}

// helmet의 contentSecurityPolicy 값. 개발(Vite HMR)에는 적용하지 않는다.
export function cspOptions({ env = process.env, appOrigin }) {
  if (env.NODE_ENV !== 'production') return false
  return { useDefaults: false, directives: buildCspDirectives({ appOrigin }), reportOnly: env.CSP_ENFORCE !== 'true' }
}

// 주소에서 쿼리·해시를 뗀다 (메일 링크 토큰이 로그에 남지 않게).
function stripQuery(uri) {
  if (typeof uri !== 'string' || uri === '') return ''
  try {
    const url = new URL(uri)
    return `${url.origin}${url.pathname}`
  } catch {
    return uri.split(/[?#]/)[0]
  }
}

function pathOf(uri) {
  try {
    return new URL(uri).pathname
  } catch {
    return stripQuery(uri)
  }
}

// report-uri 형식({ 'csp-report': {...} })과 Reporting API 형식([{ body: {...} }]) 모두 받는다.
export function summarizeCspReport(body) {
  const reports = Array.isArray(body) ? body.map(item => item?.body ?? {}) : [body?.['csp-report'] ?? {}]
  return reports.map(r => {
    const directive = r['effective-directive'] ?? r.effectiveDirective ?? r['violated-directive'] ?? '?'
    const blocked = stripQuery(r['blocked-uri'] ?? r.blockedURL ?? '') || '-'
    const page = pathOf(r['document-uri'] ?? r.documentURL ?? '') || '-'
    return `CSP violation: ${directive} | ${blocked} | ${page}`
  })
}

export function createCspReportRouter({ limiter = pass, log = console.warn } = {}) {
  const router = express.Router()
  router.post('/', limiter, express.json({ type: REPORT_TYPES, limit: '16kb' }), (req, res) => {
    for (const line of summarizeCspReport(req.body)) log(line)
    res.status(204).end()
  })
  return router
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/csp.test.js`
Expected: PASS

- [ ] **Step 5: server/index.js 연결** (테스트 없음. 내용으로 위치를 찾는다)

(1) import 영역에 추가:

```js
import { createSignupRouter } from './auth/signupRoutes.js'
import { createAccountRouter } from './auth/accountRoutes.js'
import { createAuthEvents } from './auth/authEvents.js'
import { cspOptions, createCspReportRouter } from './csp.js'
```

(2) `const emailTokens = createEmailTokenService({ db: authDb })` 다음 줄:

```js
const authEvents = createAuthEvents({ db: authDb })
```

(3) helmet 설정과 그 위 주석을 바꾼다.

```js
// CSP: 운영에서만, 기본 Report-Only (server/csp.js). 관찰 뒤 CSP_ENFORCE=true로 실제 적용한다.
// 카카오 공유: SDK가 Referer로 도메인을 확인하고, PC 공유는 팝업(opener)으로 통신하므로 두 값을 완화한다.
app.use(helmet({
  contentSecurityPolicy: cspOptions({ appOrigin: mailConfig.appOrigin }),
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
}))
```

(4) `app.use(express.json())` 다음 줄(`app.use('/api', loadSession)` 앞):

```js
// CSP 위반 보고: 브라우저가 보내는 요청이라 Origin 확인·세션 앞에 둔다. IP당 10분 60회.
app.use('/api/csp-report', createCspReportRouter({ limiter: createLimiter({ key: 'ip', limit: 60, skipSuccessful: false }) }))
```

(5) `createAuthRouter({ ... tokenLimiter: ... })` 인자 끝에 `authEvents,`를 추가하고, 그 호출 바로 다음에 추가:

```js
app.use('/api/auth', createSignupRouter({
  users,
  emailTokens,
  mailer,
  appOrigin: mailConfig.appOrigin,
  authEvents,
  // 가입 요청: IP당 1시간 10회 + IP·이메일당 10분 3회 (성공도 센다)
  signupLimiters: [
    createLimiter({ key: 'ip', limit: 10, windowMs: 60 * 60 * 1000, skipSuccessful: false }),
    createLimiter({ key: 'ip+email', limit: 3, skipSuccessful: false }),
  ],
}))
app.use('/api/auth', createAccountRouter({
  users,
  sessions,
  emailTokens,
  authEvents,
  secureCookies,
  // 탈퇴: 계정당 10분 5회 실패까지
  withdrawLimiter: createLimiter({ key: 'user' }),
}))
```

(6) `createUserAdminRouter({ users, sessions, accountLimiter: createLimiter({ key: 'ip' }) })` → `createUserAdminRouter({ users, sessions, accountLimiter: createLimiter({ key: 'ip' }), authEvents })`.

(7) `pruneSessions` 함수 안에 추가:

```js
  authEvents.pruneOld().catch(err => console.error('Failed to prune auth events:', err))
  users.pruneUnverifiedSignups().catch(err => console.error('Failed to prune unverified signups:', err))
```

- [ ] **Step 6: 확인**

Run: `node --check server/index.js` → 출력 없음
Run: `npx vitest run server` → PASS

- [ ] **Step 7: 커밋**

```bash
git add server/csp.js server/csp.test.js server/index.js
git commit -m "feat: add CSP report-only policy and wire signup and account routes"
```

---

### Task 7: 약관·처리방침 화면

**Files:**
- Create: `src/pages/legal/Blank.jsx`, `src/pages/legal/LegalLayout.jsx`, `src/pages/legal/Legal.module.css`, `src/pages/legal/TermsPage.jsx`, `src/pages/legal/PrivacyPage.jsx`, `src/pages/legal/legal.test.jsx`
- Modify: `src/App.jsx`, `src/features/homepage/components/HomeFooter.jsx`, `src/features/homepage/components/HomeFooter.module.css`, `src/features/homepage/components/HomeFooter.test.jsx`

- [ ] **Step 1: 테스트 작성** — `src/pages/legal/legal.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import TermsPage from './TermsPage'
import PrivacyPage from './PrivacyPage'
import { BLANK_MARK } from './Blank'
import { LEGAL_VERSIONS, SIGNUP_READY } from '../../../shared/legalVersions.js'

function renderPage(Page) {
  return render(<MemoryRouter><Page /></MemoryRouter>)
}

describe('약관·처리방침', () => {
  it('이용약관은 제목과 버전을 보여 준다', () => {
    renderPage(TermsPage)
    expect(screen.getByRole('heading', { level: 1, name: '이용약관' })).toBeInTheDocument()
    expect(screen.getByText(`버전 ${LEGAL_VERSIONS.terms}`, { exact: false })).toBeInTheDocument()
  })

  it('처리방침은 위탁 업체와 보유기간을 적는다', () => {
    renderPage(PrivacyPage)
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeInTheDocument()
    for (const text of ['Resend', 'Supabase', 'Railway', '카카오', '1년', '7일']) {
      expect(document.body.textContent).toContain(text)
    }
  })

  it('가입 준비 전에는 초안 표시가 보인다', () => {
    renderPage(TermsPage)
    if (!SIGNUP_READY) expect(screen.getByText('초안 — 전문가 검토 전')).toBeInTheDocument()
  })

  // 가입을 열려면(SIGNUP_READY = true) 운영자 빈칸이 하나도 남아 있으면 안 된다.
  it.each([['이용약관', TermsPage], ['개인정보 처리방침', PrivacyPage]])('%s: SIGNUP_READY면 빈칸이 없어야 한다', (_name, Page) => {
    const { container } = renderPage(Page)
    expect(SIGNUP_READY && container.textContent.includes(BLANK_MARK)).toBe(false)
  })
})
```

`src/features/homepage/components/HomeFooter.test.jsx`에 추가:

```jsx
  it('이용약관·개인정보 처리방침 링크', () => {
    render(<HomeFooter footer={FULL} email={CONTACT_EMAIL} />)
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute('href', '/privacy')
  })
```

`src/App.test.jsx`에 두 경로가 렌더되는지 추가한다(이 파일의 기존 공개 화면 테스트와 같은 방식. 예: `/terms`에서 `heading '이용약관'`, `/privacy`에서 `heading '개인정보 처리방침'`을 `findByRole`로 확인).

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/legal src/features/homepage/components/HomeFooter.test.jsx src/App.test.jsx`
Expected: FAIL

- [ ] **Step 3: 구현**

`src/pages/legal/Blank.jsx`:

```jsx
import styles from './Legal.module.css'

// 운영자가 채워야 하는 빈칸. 이 문구가 남아 있으면 가입을 열 수 없다 (legal.test.jsx).
export const BLANK_MARK = '운영자 입력 필요'

export default function Blank({ children }) {
  return <mark className={styles.blank}>【{BLANK_MARK}: {children}】</mark>
}
```

`src/pages/legal/LegalLayout.jsx`:

```jsx
import { Link } from 'react-router-dom'
import { SIGNUP_READY } from '../../../shared/legalVersions.js'
import styles from './Legal.module.css'

export default function LegalLayout({ title, version, children }) {
  return (
    <main className={styles.page}>
      <article className={styles.doc}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.meta}>버전 {version} · 시행일 {version}</p>
        {!SIGNUP_READY && <p className={styles.draft}>초안 — 전문가 검토 전</p>}
        {children}
        <p className={styles.back}><Link to="/">홈으로</Link></p>
      </article>
    </main>
  )
}
```

`src/pages/legal/Legal.module.css`:

```css
.page { min-height: 100vh; background: #f7f7f8; padding: 32px 16px; }
.doc { max-width: 760px; margin: 0 auto; background: #fff; border-radius: 12px; padding: 32px 24px; line-height: 1.7; color: #222; }
.title { font-size: 24px; margin: 0 0 8px; }
.meta { color: #666; font-size: 13px; margin: 0 0 16px; }
.draft { display: inline-block; background: #fff8c5; color: #6b4f00; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
.doc h2 { font-size: 17px; margin: 28px 0 8px; }
.doc table { width: 100%; border-collapse: collapse; font-size: 14px; margin: 8px 0; }
.doc th, .doc td { border: 1px solid #e1e4e8; padding: 6px 8px; text-align: left; vertical-align: top; }
.blank { background: #fff3b0; padding: 0 2px; }
.back { margin-top: 32px; }
```

`src/pages/legal/TermsPage.jsx`:

```jsx
import LegalLayout from './LegalLayout'
import Blank from './Blank'
import { LEGAL_VERSIONS } from '../../../shared/legalVersions.js'

export default function TermsPage() {
  return (
    <LegalLayout title="이용약관" version={LEGAL_VERSIONS.terms}>
      <h2>제1조 (목적)</h2>
      <p>이 약관은 <Blank>운영 주체(학원명)</Blank>(이하 "운영자")가 제공하는 머니빌리지 서비스(이하 "서비스")의 이용 조건과 절차, 운영자와 회원의 권리·의무를 정합니다.</p>

      <h2>제2조 (가입 자격과 계정)</h2>
      <p>만 14세 이상인 사람만 회원으로 가입할 수 있습니다. 회원은 가입할 때 정확한 정보를 입력하고, 비밀번호를 다른 사람에게 알리지 않아야 합니다. 계정을 다른 사람에게 빌려주거나 넘길 수 없습니다.</p>

      <h2>제3조 (서비스 내용과 변경)</h2>
      <p>서비스는 경제 교육 보드게임, 퀴즈, 결과 보고서 등을 제공합니다. 게임 참여는 학원 수업에서 선생님이 보여 주는 QR로 합니다. 운영자는 서비스 내용을 바꿀 수 있으며, 회원에게 중요한 변경은 미리 알립니다.</p>

      <h2>제4조 (금지 행위)</h2>
      <p>회원은 다른 사람의 정보를 도용하거나, 서비스를 방해하거나, 자동화된 방법으로 가입·접속하거나, 법령에 어긋나는 행위를 해서는 안 됩니다.</p>

      <h2>제5조 (탈퇴와 이용 제한)</h2>
      <p>회원은 언제든 "내 정보" 화면에서 탈퇴할 수 있습니다. 탈퇴하면 이메일·이름·소속 등 계정 정보가 바로 지워지고 되돌릴 수 없습니다. 회원이 제4조를 어기면 운영자는 이용을 제한할 수 있습니다.</p>

      <h2>제6조 (책임 제한)</h2>
      <p>운영자는 천재지변, 회원의 잘못, 외부 서비스 장애 등 운영자에게 책임이 없는 사유로 생긴 손해에 대해서는 책임을 지지 않습니다.</p>

      <h2>제7조 (약관 변경)</h2>
      <p>약관이 바뀌면 시행일 전에 서비스에 알리고, 회원은 다음 로그인 때 바뀐 약관에 동의해야 서비스를 계속 이용할 수 있습니다.</p>

      <h2>제8조 (문의)</h2>
      <p>서비스 문의: <Blank>문의 이메일·전화</Blank></p>
    </LegalLayout>
  )
}
```

`src/pages/legal/PrivacyPage.jsx`:

```jsx
import LegalLayout from './LegalLayout'
import Blank from './Blank'
import { LEGAL_VERSIONS } from '../../../shared/legalVersions.js'

export default function PrivacyPage() {
  return (
    <LegalLayout title="개인정보 처리방침" version={LEGAL_VERSIONS.privacy}>
      <p><Blank>운영 주체(학원명)</Blank>(이하 "운영자")는 개인정보 보호법에 따라 이용자의 개인정보를 보호하고, 관련 고충을 신속하게 처리하기 위해 이 처리방침을 둡니다.</p>

      <h2>1. 처리하는 개인정보와 목적·보유기간</h2>
      <table>
        <thead><tr><th>구분</th><th>항목</th><th>목적</th><th>보유기간</th></tr></thead>
        <tbody>
          <tr><td>회원 가입(필수)</td><td>이메일, 비밀번호(암호화 저장), 표시 이름, 만 14세 이상 확인, 약관·처리방침 동의 기록</td><td>회원 식별, 로그인, 비밀번호 재설정, 동의 증명</td><td>탈퇴 시 즉시 삭제(동의 기록은 개인을 알아볼 수 없는 상태로 보관)</td></tr>
          <tr><td>회원 가입(선택)</td><td>역할(학부모·교사·기타), 소속, 소식·마케팅 수신 동의</td><td>교사 확인, 소식 안내</td><td>탈퇴 또는 동의 철회 시 삭제</td></tr>
          <tr><td>미인증 가입</td><td>위 회원 정보</td><td>이메일 인증 대기</td><td>가입 후 7일 안에 인증하지 않으면 자동 삭제</td></tr>
          <tr><td>접속 기록</td><td>접속 IP, 로그인·비밀번호 변경 등 계정 활동 종류와 시각</td><td>부정 이용 방지, 보안 사고 대응</td><td>1년</td></tr>
        </tbody>
      </table>

      <h2>2. 게임·퀴즈·대회에서 처리하는 아이 정보</h2>
      <p>수업 중 게임·퀴즈·대회에 참여하는 아이의 이름(또는 별명), 게임 기록, 퀴즈 결과를 처리합니다. 목적은 수업 진행과 결과 보고서 제공이며, 공개되는 순위·공유 화면에서는 이름을 가립니다. 만 14세 미만 아이의 정보 처리에 대한 보호자 동의는 학원 수강 신청 단계에서 받습니다. 보유기간: <Blank>게임·퀴즈·대회 기록 보유기간</Blank></p>

      <h2>3. 처리 위탁과 국외 이전</h2>
      <table>
        <thead><tr><th>받는 곳</th><th>위탁 업무</th><th>이전 항목</th><th>서버 위치</th></tr></thead>
        <tbody>
          <tr><td>Resend</td><td>인증·재설정 메일 발송</td><td>이메일 주소, 메일 내용</td><td><Blank>Resend 서버 국가</Blank></td></tr>
          <tr><td>Supabase</td><td>데이터베이스 보관</td><td>위 1·2의 모든 항목</td><td><Blank>Supabase 리전 국가</Blank></td></tr>
          <tr><td>Railway</td><td>서버 운영</td><td>요청 처리 중 위 항목</td><td><Blank>Railway 리전 국가</Blank></td></tr>
          <tr><td>카카오</td><td>결과 공유</td><td>공유하는 결과 링크</td><td>대한민국</td></tr>
        </tbody>
      </table>
      <p>국외로 이전되는 경우 이전 시기는 서비스 이용 시점이며, 이전 방법은 네트워크 전송입니다.</p>

      <h2>4. 제3자 제공</h2>
      <p>운영자는 법령에 근거가 있는 경우를 빼고 개인정보를 제3자에게 제공하지 않습니다.</p>

      <h2>5. 파기 절차와 방법</h2>
      <p>보유기간이 지나거나 목적을 이루면 지체 없이 파기합니다. 전자 파일은 복구할 수 없는 방법으로 삭제합니다.</p>

      <h2>6. 안전성 확보 조치</h2>
      <p>비밀번호는 복원할 수 없는 방식으로 암호화해 저장하고, 로그인 세션은 해시로만 보관합니다. 접근 권한을 역할별로 나누고, 통신은 암호화(HTTPS)합니다.</p>

      <h2>7. 이용자의 권리와 행사 방법</h2>
      <p>이용자는 "내 정보" 화면에서 자기 정보를 조회·수정하고, 소식 수신 동의를 철회하고, 탈퇴할 수 있습니다. 그 밖의 요청은 아래 개인정보 보호책임자에게 할 수 있습니다.</p>

      <h2>8. 개인정보 보호책임자</h2>
      <p>성명: <Blank>개인정보 보호책임자 성명</Blank> · 연락처: <Blank>개인정보 보호책임자 연락처</Blank></p>

      <h2>9. 운영자 정보</h2>
      <p><Blank>상호·대표자·사업자등록번호·주소</Blank></p>
    </LegalLayout>
  )
}
```

`src/App.jsx`: lazy import 추가

```jsx
const TermsPage = lazy(() => import('./pages/legal/TermsPage'))
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage'))
```

`<Route path="/verify-email" ... />` 다음에:

```jsx
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
```

`HomeFooter.jsx`: `{footer.patent && ...}` 앞에 추가(라우터 없이도 렌더되도록 `<a>`를 쓴다):

```jsx
        <nav className={styles.legal} aria-label="약관">
          <a href="/terms">이용약관</a>
          <span aria-hidden="true"> · </span>
          <a href="/privacy">개인정보 처리방침</a>
        </nav>
```

`HomeFooter.module.css` 끝에:

```css
.legal { margin: 8px 0; font-size: 13px; }
.legal a { color: inherit; }
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/pages/legal src/features/homepage src/App.test.jsx`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/pages/legal src/App.jsx src/App.test.jsx src/features/homepage/components/HomeFooter.jsx src/features/homepage/components/HomeFooter.module.css src/features/homepage/components/HomeFooter.test.jsx
git commit -m "feat: add draft terms and privacy pages"
```

---

### Task 8: 가입 화면, 로그인·헤더 링크

**Files:**
- Create: `src/auth/useSignupConfig.js`, `src/pages/SignupPage.jsx`, `src/pages/SignupPage.module.css`, `src/pages/SignupPage.test.jsx`
- Modify: `src/App.jsx`, `src/App.test.jsx`, `src/pages/LoginPage.jsx`, `src/pages/LoginPage.test.jsx`, `src/features/homepage/components/HeaderAuth.jsx`, `src/features/homepage/components/HeaderAuth.test.jsx`

- [ ] **Step 1: 테스트 작성** — `src/pages/SignupPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import SignupPage from './SignupPage'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function mockApi({ enabled = true, signup = () => reply(202, { message: '메일함을 확인해 주세요' }) } = {}) {
  global.fetch = vi.fn((url, init) => {
    if (url === '/api/auth/config') return reply(200, { signupEnabled: enabled })
    if (url === '/api/auth/signup') return signup(JSON.parse(init.body))
    return reply(404, {})
  })
}

function renderPage() {
  return render(<MemoryRouter><SignupPage /></MemoryRouter>)
}

async function fillAll() {
  await userEvent.click(screen.getByLabelText('만 14세 이상입니다'))
  await userEvent.click(screen.getByLabelText('전체 동의'))
  await userEvent.type(screen.getByLabelText('이메일'), 'kim@x.com')
  await userEvent.type(screen.getByLabelText('비밀번호'), 'password-1')
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'password-1')
  await userEvent.type(screen.getByLabelText('표시 이름'), '김')
}

beforeEach(() => mockApi())

describe('SignupPage', () => {
  it('가입이 닫혀 있으면 준비 중 안내', async () => {
    mockApi({ enabled: false })
    renderPage()
    expect(await screen.findByRole('heading', { name: '회원가입은 준비 중이에요' })).toBeInTheDocument()
  })

  it('만 14세 미만이면 가입 대신 안내', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '만 14세 미만이에요' }))
    expect(screen.getByText('보호자와 함께 학원으로 문의해 주세요', { exact: false })).toBeInTheDocument()
    expect(screen.queryByLabelText('이메일')).toBeNull()
  })

  it('필수 동의가 없으면 가입하기가 비활성', async () => {
    renderPage()
    await screen.findByLabelText('만 14세 이상입니다')
    await userEvent.type(screen.getByLabelText('이메일'), 'kim@x.com')
    expect(screen.getByRole('button', { name: '가입하기' })).toBeDisabled()
  })

  it('전체 동의는 필수·선택을 모두 켠다', async () => {
    renderPage()
    await userEvent.click(await screen.findByLabelText('전체 동의'))
    for (const label of ['[필수] 이용약관', '[필수] 개인정보 수집·이용', '[선택] 소식·마케팅 수신']) {
      expect(screen.getByLabelText(label)).toBeChecked()
    }
  })

  it('보기 링크는 약관 화면을 새 탭으로 연다', async () => {
    renderPage()
    await screen.findByLabelText('전체 동의')
    const links = screen.getAllByRole('link', { name: '보기' })
    expect(links.map(a => a.getAttribute('href'))).toEqual(['/terms', '/privacy'])
    expect(links[0]).toHaveAttribute('target', '_blank')
  })

  it('비밀번호 확인이 다르면 보내지 않는다', async () => {
    renderPage()
    await screen.findByLabelText('전체 동의')
    await fillAll()
    await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'x')
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(screen.getByText('비밀번호 확인이 달라요')).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/signup', expect.anything())
  })

  it('가입하면 동의·버전·숨은 칸을 함께 보내고 메일 확인 화면을 보여 준다', async () => {
    renderPage()
    await screen.findByLabelText('전체 동의')
    await fillAll()
    await userEvent.selectOptions(screen.getByLabelText('역할 (선택)'), 'teacher')
    expect(screen.getByText('교사 권한은 학원 확인 후 부여돼요')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByRole('heading', { name: '메일함을 확인해 주세요' })).toBeInTheDocument()
    expect(screen.getByText('kim@x.com', { exact: false })).toBeInTheDocument()
    const body = JSON.parse(global.fetch.mock.calls.find(([url]) => url === '/api/auth/signup')[1].body)
    expect(body).toEqual({
      email: 'kim@x.com', password: 'password-1', displayName: '김', signupRole: 'teacher', affiliation: '',
      consents: { age14: true, terms: true, privacy: true, marketing: true },
      versions: LEGAL_VERSIONS, website: '',
    })
  })

  it('약관 버전이 바뀌었으면 새로고침 안내', async () => {
    mockApi({ signup: () => reply(400, { code: 'CONSENT_OUTDATED', error: '약관이 바뀌었어요. 새로고침해 주세요' }) })
    renderPage()
    await screen.findByLabelText('전체 동의')
    await fillAll()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByText('약관이 바뀌었어요. 새로고침해 주세요')).toBeInTheDocument()
  })
})
```

`src/pages/LoginPage.test.jsx`에 추가(상단 import에 `vi`, `beforeEach`가 없으면 더한다):

```jsx
describe('LoginPage 가입 링크', () => {
  it('가입이 열려 있으면 회원가입 링크, 약관 링크', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ signupEnabled: true }) }))
    renderAt('/login')
    expect(await screen.findByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/signup')
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms')
    expect(screen.queryByText('계정은 마스터 관리자에게 요청해주세요')).toBeNull()
  })

  it('가입이 닫혀 있으면 기존 안내', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ signupEnabled: false }) }))
    renderAt('/login')
    expect(await screen.findByText('계정은 마스터 관리자에게 요청해주세요')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull()
  })
})
```

`HeaderAuth.test.jsx`에 로그인 상태 메뉴의 "내 정보" 링크 테스트를 추가한다(이 파일의 메뉴 테스트 방식을 따른다: 이름 버튼을 누른 뒤 `getByRole('link', { name: '내 정보' })`가 `/account`를 가리키는지).

`src/App.test.jsx`에 `/signup`이 공개로 열리는지 추가(`global.fetch`가 `/api/auth/config`에 `{ signupEnabled: false }`를 돌려주게 하고 `findByRole('heading', { name: '회원가입은 준비 중이에요' })`).

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/SignupPage.test.jsx src/pages/LoginPage.test.jsx src/features/homepage/components/HeaderAuth.test.jsx src/App.test.jsx`
Expected: FAIL

- [ ] **Step 3: 구현**

`src/auth/useSignupConfig.js`:

```js
import { useEffect, useState } from 'react'

// 가입이 열려 있는지 서버에 묻는다. 실패하면 닫힌 것으로 본다.
export default function useSignupConfig() {
  const [state, setState] = useState({ loading: true, signupEnabled: false })
  useEffect(() => {
    let alive = true
    fetch('/api/auth/config', { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(data => { if (alive) setState({ loading: false, signupEnabled: data?.signupEnabled === true }) })
    return () => { alive = false }
  }, [])
  return state
}
```

`src/pages/SignupPage.jsx`:

```jsx
import { useState } from 'react'
import { Link } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import useSignupConfig from '../auth/useSignupConfig'
import { postJson } from '../auth/postJson'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
import nameStyles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'
import styles from './SignupPage.module.css'

const MIN_PASSWORD_LENGTH = 8
const CONSENT_ITEMS = [
  { key: 'terms', label: '[필수] 이용약관', href: '/terms' },
  { key: 'privacy', label: '[필수] 개인정보 수집·이용', href: '/privacy' },
  { key: 'marketing', label: '[선택] 소식·마케팅 수신', href: null },
]

function Shell({ title, subtitle, children }) {
  useBodyClass('onboarding-mode')
  return (
    <div className={nameStyles.page}>
      <div className={nameStyles.header}>
        <h1 className={nameStyles.title}>{title}</h1>
        {subtitle && <p className={nameStyles.subtitle}>{subtitle}</p>}
      </div>
      <div className={nameStyles.card}>{children}</div>
    </div>
  )
}

export default function SignupPage() {
  const config = useSignupConfig()
  const [under14, setUnder14] = useState(false)
  const [age14, setAge14] = useState(false)
  const [consents, setConsents] = useState({ terms: false, privacy: false, marketing: false })
  const [form, setForm] = useState({ email: '', password: '', passwordConfirm: '', displayName: '', signupRole: '', affiliation: '', website: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState(null)

  if (config.loading) return null
  if (!config.signupEnabled) {
    return (
      <Shell title="회원가입은 준비 중이에요" subtitle="곧 열 예정이에요">
        <p className={loginStyles.hint}><Link to="/login">로그인으로</Link></p>
      </Shell>
    )
  }
  if (under14) {
    return (
      <Shell title="가입할 수 없어요" subtitle="만 14세 미만은 가입할 수 없어요. 보호자와 함께 학원으로 문의해 주세요">
        <p className={loginStyles.hint}><Link to="/">홈으로</Link></p>
      </Shell>
    )
  }
  if (sentTo) {
    return (
      <Shell title="메일함을 확인해 주세요" subtitle={`${sentTo}(으)로 인증 메일을 보냈어요`}>
        <p className={loginStyles.hint}>24시간 안에 메일의 링크를 눌러야 가입이 끝나요. 메일이 없으면 스팸함도 확인해 주세요.</p>
        <p className={loginStyles.hint}><Link to="/login">로그인으로</Link></p>
      </Shell>
    )
  }

  const allAgreed = age14 && consents.terms && consents.privacy && consents.marketing
  const requiredAgreed = age14 && consents.terms && consents.privacy
  const filled = form.email.trim() && form.password && form.passwordConfirm && form.displayName.trim()
  const set = key => e => setForm(prev => ({ ...prev, [key]: e.target.value }))

  function toggleAll(checked) {
    setAge14(checked)
    setConsents({ terms: checked, privacy: checked, marketing: checked })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (form.password.length < MIN_PASSWORD_LENGTH) { setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 해요`); return }
    if (form.password !== form.passwordConfirm) { setError('비밀번호 확인이 달라요'); return }
    setBusy(true)
    const email = form.email.trim()
    const result = await postJson('/api/auth/signup', {
      email,
      password: form.password,
      displayName: form.displayName.trim(),
      signupRole: form.signupRole,
      affiliation: form.affiliation.trim(),
      consents: { age14, ...consents },
      versions: LEGAL_VERSIONS,
      website: form.website,
    })
    setBusy(false)
    if (result.status === 202) { setSentTo(email); return }
    setError(result.data?.error ?? '가입하지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  return (
    <Shell title="회원가입" subtitle="만 14세 이상만 가입할 수 있어요">
      <form className={styles.form} onSubmit={handleSubmit}>
        <fieldset className={styles.section}>
          <legend>나이 확인</legend>
          <label className={styles.check}>
            <input type="checkbox" checked={age14} onChange={e => setAge14(e.target.checked)} />
            만 14세 이상입니다
          </label>
          <button type="button" className={styles.linkBtn} onClick={() => setUnder14(true)}>만 14세 미만이에요</button>
        </fieldset>

        <fieldset className={styles.section}>
          <legend>동의</legend>
          <label className={`${styles.check} ${styles.all}`}>
            <input type="checkbox" checked={allAgreed} onChange={e => toggleAll(e.target.checked)} />
            전체 동의
          </label>
          {CONSENT_ITEMS.map(item => (
            <div key={item.key} className={styles.consentRow}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={consents[item.key]}
                  onChange={e => setConsents(prev => ({ ...prev, [item.key]: e.target.checked }))}
                />
                {item.label}
              </label>
              {item.href && <a href={item.href} target="_blank" rel="noopener noreferrer" className={styles.view}>보기</a>}
            </div>
          ))}
        </fieldset>

        <fieldset className={styles.section}>
          <legend>정보 입력</legend>
          <label className={styles.field}>
            <span>이메일</span>
            <input type="email" autoComplete="email" value={form.email} onChange={set('email')} />
          </label>
          <label className={styles.field}>
            <span>비밀번호</span>
            <input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </label>
          <label className={styles.field}>
            <span>비밀번호 확인</span>
            <input type="password" autoComplete="new-password" value={form.passwordConfirm} onChange={set('passwordConfirm')} />
          </label>
          <label className={styles.field}>
            <span>표시 이름</span>
            <input maxLength={20} value={form.displayName} onChange={set('displayName')} />
          </label>
          <label className={styles.field}>
            <span>역할 (선택)</span>
            <select value={form.signupRole} onChange={set('signupRole')}>
              <option value="">선택 안 함</option>
              <option value="parent">학부모</option>
              <option value="teacher">교사</option>
              <option value="other">기타</option>
            </select>
          </label>
          {form.signupRole === 'teacher' && <p className={styles.note}>교사 권한은 학원 확인 후 부여돼요</p>}
          <label className={styles.field}>
            <span>소속 (선택)</span>
            <input maxLength={40} value={form.affiliation} onChange={set('affiliation')} />
          </label>
          {/* 자동 가입 프로그램만 채우는 숨은 칸 */}
          <div className={styles.trap} aria-hidden="true">
            <label>웹사이트<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
          </div>
        </fieldset>

        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button type="submit" className={nameStyles.gradBtn} disabled={!requiredAgreed || !filled || busy}>가입하기</button>
        <p className={loginStyles.hint}><Link to="/login">이미 계정이 있어요</Link></p>
      </form>
    </Shell>
  )
}
```

`src/pages/SignupPage.module.css`:

```css
.form { display: flex; flex-direction: column; gap: 16px; }
.section { border: 1px solid #e1e4e8; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.section legend { font-weight: 700; padding: 0 4px; }
.check { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.all { font-weight: 700; padding-bottom: 6px; border-bottom: 1px solid #eee; }
.consentRow { display: flex; align-items: center; justify-content: space-between; }
.view { font-size: 13px; }
.linkBtn { align-self: flex-start; background: none; border: none; color: #57606a; text-decoration: underline; font-size: 13px; cursor: pointer; padding: 0; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
.field input, .field select { padding: 10px 12px; border: 1px solid #d0d7de; border-radius: 8px; font-size: 15px; }
.note { font-size: 13px; color: #6b4f00; margin: 0; }
.trap { position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden; }
.error { color: #cf222e; font-size: 14px; margin: 0; }
```

`src/App.jsx`: `const SignupPage = lazy(() => import('./pages/SignupPage'))`와 `<Route path="/signup" element={<SignupPage />} />`(`/login` 다음).

`src/pages/LoginPage.jsx`: import에 `import useSignupConfig from '../auth/useSignupConfig'`를 더하고, 컴포넌트 안에서 `const { signupEnabled } = useSignupConfig()`. `<p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>`를 아래로 바꾼다.

```jsx
        {signupEnabled
          ? <p className={loginStyles.hint}>처음이신가요? <Link to="/signup">회원가입</Link></p>
          : <p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>}
        <p className={loginStyles.hint}><a href="/terms">이용약관</a> · <a href="/privacy">개인정보 처리방침</a></p>
```

(로그인 칸의 라벨이 "아이디 또는 이메일"이 아니면 그 문구로 바꾸고, 그 라벨을 찾는 기존 테스트도 함께 고친다.)

`HeaderAuth.jsx`: 위 주석의 "회원가입 버튼은 2단계(동의 절차)에서 추가한다." 줄을 지우고, 메뉴 `<ul>` 안 관리자 화면 항목 다음에 추가:

```jsx
          <li><Link to="/account" className={styles.menuItem} onClick={() => { setOpen(false); onNavigate?.() }}>내 정보</Link></li>
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/pages/SignupPage.test.jsx src/pages/LoginPage.test.jsx src/features/homepage src/App.test.jsx`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/auth/useSignupConfig.js src/pages/SignupPage.jsx src/pages/SignupPage.module.css src/pages/SignupPage.test.jsx src/App.jsx src/App.test.jsx src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx src/features/homepage/components/HeaderAuth.jsx src/features/homepage/components/HeaderAuth.test.jsx
git commit -m "feat: add signup screen and signup links"
```

---

### Task 9: 미인증·재동의 안내 화면

**Files:**
- Create: `src/auth/PendingAccount.jsx`, `src/auth/PendingAccount.test.jsx`
- Modify: `src/auth/RouteGate.jsx`, `src/auth/RouteGate.test.jsx`

- [ ] **Step 1: 테스트 작성**

`src/auth/RouteGate.test.jsx`에 추가(기존 `renderGate`, `MEMBER`, `PASS`를 쓴다):

```jsx
describe('가입 회원 안내', () => {
  const UNVERIFIED = { ...MEMBER, email: 'kim@x.com', selfSignup: true, needsVerification: true, needsConsent: false }
  const STALE = { ...MEMBER, selfSignup: true, needsVerification: false, needsConsent: true }

  it('member 잠금: 미인증이면 인증 안내', () => {
    renderGate('/home', <RouteGate level="member"><p>홈</p></RouteGate>, { user: UNVERIFIED })
    expect(screen.getByRole('heading', { name: '이메일 인증이 필요해요' })).toBeInTheDocument()
    expect(screen.queryByText('홈')).toBeNull()
  })

  it('재동의가 필요하면 약관 안내', () => {
    renderGate('/home', <RouteGate level="member"><p>홈</p></RouteGate>, { user: STALE })
    expect(screen.getByRole('heading', { name: '약관이 바뀌었어요' })).toBeInTheDocument()
  })

  it('입장권이 있으면 게임 화면은 안내 없이 연다', () => {
    renderGate('/lobby', <RouteGate level="classOrTeacher"><p>로비</p></RouteGate>, { user: UNVERIFIED, classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })
})
```

`src/auth/PendingAccount.test.jsx`:

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import PendingAccount from './PendingAccount'
import { TestAuthProvider } from './AuthProvider'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

function reply(status, body = {}) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

const USER = { id: 'u', email: 'kim@x.com', role: 'member', selfSignup: true }

function renderPending(reason, { refresh = vi.fn(), logout = vi.fn() } = {}) {
  render(
    <TestAuthProvider user={USER} refresh={refresh} logout={logout}>
      <MemoryRouter><PendingAccount reason={reason} /></MemoryRouter>
    </TestAuthProvider>
  )
  return { refresh, logout }
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(202, { pendingEmail: 'kim@x.com' }))
})

describe('PendingAccount verify', () => {
  it('받은 주소와 다시 보내기', async () => {
    renderPending('verify')
    expect(screen.getByText('kim@x.com', { exact: false })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '인증 메일 다시 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify/send', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText('메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('주소 바로잡기는 PUT /api/auth/me/email로 보낸다', async () => {
    global.fetch.mockImplementation(() => reply(202, { pendingEmail: 'fixed@x.com' }))
    renderPending('verify')
    await userEvent.click(screen.getByRole('button', { name: '주소 바로잡기' }))
    await userEvent.type(screen.getByLabelText('새 이메일'), 'fixed@x.com')
    await userEvent.click(screen.getByRole('button', { name: '이 주소로 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/email', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ email: 'fixed@x.com' }),
    }))
    expect(await screen.findByText('fixed@x.com(으)로 인증 메일을 보냈어요', { exact: false })).toBeInTheDocument()
  })

  it('로그아웃', async () => {
    const { logout } = renderPending('verify')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(logout).toHaveBeenCalled()
  })
})

describe('PendingAccount consent', () => {
  it('두 항목에 동의해야 보내고, 성공하면 새로 고친다', async () => {
    global.fetch.mockImplementation(() => reply(204))
    const { refresh } = renderPending('consent')
    const submit = screen.getByRole('button', { name: '동의하고 계속' })
    expect(submit).toBeDisabled()
    await userEvent.click(screen.getByLabelText('[필수] 이용약관'))
    await userEvent.click(screen.getByLabelText('[필수] 개인정보 수집·이용'))
    await userEvent.click(submit)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/consents', expect.objectContaining({
      body: JSON.stringify({ terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy }),
    }))
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/auth/PendingAccount.test.jsx src/auth/RouteGate.test.jsx`
Expected: FAIL

- [ ] **Step 3: 구현** — `src/auth/PendingAccount.jsx`

```jsx
import { useState } from 'react'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from './AuthProvider'
import { postJson } from './postJson'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
import styles from '../pages/NameInput.module.css'
import loginStyles from '../pages/LoginPage.module.css'

async function putJson(url, body) {
  try {
    const res = await fetch(url, {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

function Shell({ title, subtitle, children }) {
  useBodyClass('onboarding-mode')
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      <div className={styles.card}>{children}</div>
    </div>
  )
}

function PendingVerification() {
  const { user, logout } = useAuth()
  const [message, setMessage] = useState('')
  const [fixing, setFixing] = useState(false)
  const [nextEmail, setNextEmail] = useState('')

  async function resend() {
    const result = await postJson('/api/auth/email/verify/send')
    setMessage(result.ok ? '메일을 보냈어요. 메일함을 확인해 주세요' : (result.data?.error ?? '메일을 보내지 못했어요'))
  }

  async function fix(e) {
    e.preventDefault()
    const result = await putJson('/api/auth/me/email', { email: nextEmail.trim() })
    if (result.ok) {
      setMessage(`${result.data?.pendingEmail ?? nextEmail.trim()}(으)로 인증 메일을 보냈어요. 메일함을 확인해 주세요`)
      setFixing(false)
    } else {
      setMessage(result.data?.error ?? '주소를 바꾸지 못했어요')
    }
  }

  return (
    <Shell title="이메일 인증이 필요해요" subtitle={`${user?.email ?? ''}(으)로 보낸 메일의 링크를 눌러 주세요`}>
      <button type="button" className={styles.gradBtn} onClick={resend}>인증 메일 다시 보내기</button>
      {!fixing && <button type="button" className={loginStyles.hint} onClick={() => setFixing(true)}>주소 바로잡기</button>}
      {fixing && (
        <form onSubmit={fix}>
          <label>
            <span>새 이메일</span>
            <input type="email" value={nextEmail} onChange={e => setNextEmail(e.target.value)} />
          </label>
          <button type="submit" className={styles.gradBtn}>이 주소로 보내기</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      <button type="button" onClick={() => logout()}>로그아웃</button>
    </Shell>
  )
}

function PendingConsent() {
  const { refresh, logout } = useAuth()
  const [terms, setTerms] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [error, setError] = useState('')

  async function agree() {
    const result = await postJson('/api/auth/consents', { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy })
    if (result.ok) await refresh?.()
    else setError(result.data?.error ?? '동의를 저장하지 못했어요')
  }

  return (
    <Shell title="약관이 바뀌었어요" subtitle="바뀐 내용을 확인하고 동의해 주세요">
      <label>
        <input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} />
        [필수] 이용약관
      </label>
      <a href="/terms" target="_blank" rel="noopener noreferrer">이용약관 보기</a>
      <label>
        <input type="checkbox" checked={privacy} onChange={e => setPrivacy(e.target.checked)} />
        [필수] 개인정보 수집·이용
      </label>
      <a href="/privacy" target="_blank" rel="noopener noreferrer">개인정보 처리방침 보기</a>
      {error && <p role="alert">{error}</p>}
      <button type="button" className={styles.gradBtn} disabled={!terms || !privacy} onClick={agree}>동의하고 계속</button>
      <button type="button" onClick={() => logout()}>로그아웃</button>
    </Shell>
  )
}

// 가입 회원이 이메일 인증 전이거나 약관이 바뀐 뒤 동의하기 전일 때 원래 화면 대신 보인다.
export default function PendingAccount({ reason }) {
  return reason === 'consent' ? <PendingConsent /> : <PendingVerification />
}

export function pendingOf(user) {
  if (user?.needsVerification) return 'verify'
  if (user?.needsConsent) return 'consent'
  return null
}
```

(스타일은 기존 클래스를 재사용하고 새 CSS는 만들지 않는다.)

`src/auth/RouteGate.jsx`: import에 `import PendingAccount, { pendingOf } from './PendingAccount'`. 위쪽 등급 주석 끝에 `//   가입 회원이 인증·재동의 전이면 입장권으로 여는 경우를 빼고 PendingAccount 안내를 보인다.`를 더하고, `RouteGate` 본문을 바꾼다.

```jsx
export default function RouteGate({ level, children }) {
  const { user, loading } = useAuth()
  const { classPass, loading: passLoading } = useClassPass()
  const location = useLocation()
  const acceptsPass = level === 'classOrMember' || level === 'classOrTeacher'

  if (loading || (acceptsPass && passLoading)) return null
  // 입장권으로 여는 화면은 로그인 상태와 관계없이 연다 (보호자 휴대폰으로 아이가 참여하는 경우).
  if (acceptsPass && classPass) return children
  const pending = pendingOf(user)
  if (pending) return <PendingAccount reason={pending} />
  if (level === 'classOrTeacher') {
    if (isStaffRole(user?.role)) return children
    return user ? <MemberGameNotice /> : <JoinRequired />
  }
  if (user) return children
  if (level === 'member') {
    return <Navigate to={`/login?next=${encodeURIComponent(currentPath(location))}`} replace />
  }
  return <JoinRequired />
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/auth`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/auth/PendingAccount.jsx src/auth/PendingAccount.test.jsx src/auth/RouteGate.jsx src/auth/RouteGate.test.jsx
git commit -m "feat: show verification and consent notices for pending signup accounts"
```

---

### Task 10: 내 정보·탈퇴 화면

**Files:**
- Create: `src/pages/AccountPage.jsx`, `src/pages/AccountPage.module.css`, `src/pages/AccountPage.test.jsx`
- Modify: `src/pages/AdminSettings.jsx`, `src/pages/AdminSettings.test.jsx`, `src/App.jsx`, `src/App.test.jsx`

- [ ] **Step 1: 테스트 작성** — `src/pages/AccountPage.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AccountPage from './AccountPage'
import { TestAuthProvider } from '../auth/AuthProvider'

function reply(status, body = {}) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

const USER = {
  id: 'u', username: null, email: 'kim@x.com', displayName: '김', role: 'member', emailVerified: true,
  selfSignup: true, signupRole: 'parent', affiliation: '학원', marketingAgreed: false, needsVerification: false, needsConsent: false,
}

function renderPage({ refresh = vi.fn() } = {}) {
  render(
    <TestAuthProvider user={USER} refresh={refresh}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/" element={<p>홈 도착</p>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
  return { refresh }
}

function section(name) {
  return within(screen.getByRole('heading', { name }).closest('section, form'))
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(200, { user: USER }))
})

describe('AccountPage', () => {
  it('내 정보 수정은 PUT /api/auth/me/profile', async () => {
    const { refresh } = renderPage()
    const profile = section('내 정보')
    await userEvent.clear(profile.getByLabelText('표시 이름'))
    await userEvent.type(profile.getByLabelText('표시 이름'), '이')
    await userEvent.click(profile.getByRole('button', { name: '저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/profile', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ displayName: '이', signupRole: 'parent', affiliation: '학원' }),
    }))
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('소식 수신 토글은 PUT /api/auth/me/marketing', async () => {
    renderPage()
    await userEvent.click(screen.getByLabelText('소식·마케팅 수신 동의'))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/marketing', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ agreed: true }),
    }))
  })

  it('비밀번호 변경과 이메일 폼이 있다', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '이메일' })).toBeInTheDocument()
  })

  it('탈퇴는 비밀번호를 받아 보내고, 성공하면 홈으로 간다', async () => {
    global.fetch.mockImplementation(() => reply(204))
    const { refresh } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    expect(screen.getByText('탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요')).toBeInTheDocument()
    const withdraw = section('회원 탈퇴')
    await userEvent.type(withdraw.getByLabelText('현재 비밀번호'), 'password-1')
    await userEvent.click(withdraw.getByRole('button', { name: '탈퇴하기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/withdraw', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ currentPassword: 'password-1' }),
    }))
    expect(await screen.findByText('홈 도착')).toBeInTheDocument()
    expect(refresh).toHaveBeenCalled()
  })

  it('탈퇴 실패면 서버 문구', async () => {
    global.fetch.mockImplementation(() => reply(400, { error: '현재 비밀번호가 올바르지 않습니다' }))
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    const withdraw = section('회원 탈퇴')
    await userEvent.type(withdraw.getByLabelText('현재 비밀번호'), 'nope')
    await userEvent.click(withdraw.getByRole('button', { name: '탈퇴하기' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })
})
```

`src/pages/AdminSettings.test.jsx`에 추가:

```jsx
  it('내 정보·탈퇴 링크', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByRole('link', { name: '내 정보·탈퇴' })).toHaveAttribute('href', '/account')
  })
```

`src/App.test.jsx`: 로그인한 회원이 `/account`에서 `heading '내 계정'`을 보는지, 비로그인이면 `/login?next=%2Faccount`로 가는지 추가(이 파일의 기존 `member` 잠금 테스트 방식을 따른다).

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/AccountPage.test.jsx src/pages/AdminSettings.test.jsx src/App.test.jsx`
Expected: FAIL

- [ ] **Step 3: AdminSettings.jsx**

`function useSubmit()`, `function FormMessage(...)`, `function jsonRequest(...)`, `function PasswordChangeForm()`, `function EmailForm(...)` 앞에 각각 `export`를 붙인다(동작은 그대로). `AdminSettings` 반환 JSX의 비밀번호·이메일 폼 아래(회원 관리 앞)에 추가:

```jsx
        <p className={styles.formHint}><a href="/account">내 정보·탈퇴</a></p>
```

- [ ] **Step 4: AccountPage 구현** — `src/pages/AccountPage.jsx`

```jsx
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { PasswordChangeForm, EmailForm, useSubmit, FormMessage, jsonRequest } from './AdminSettings'
import settingsStyles from './AdminSettings.module.css'
import styles from './AccountPage.module.css'

function ProfileForm({ user, onSaved }) {
  const [displayName, setDisplayName] = useState(user.displayName ?? '')
  const [signupRole, setSignupRole] = useState(user.signupRole ?? '')
  const [affiliation, setAffiliation] = useState(user.affiliation ?? '')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const result = await run(jsonRequest('/api/auth/me/profile', 'PUT', { displayName, signupRole, affiliation }), '저장했어요')
    if (result) onSaved()
  }

  return (
    <form className={settingsStyles.formCard} onSubmit={handleSubmit}>
      <h2 className={settingsStyles.formTitle}>내 정보</h2>
      <label className={settingsStyles.field}>
        <span className={settingsStyles.label}>표시 이름</span>
        <input className={settingsStyles.input} maxLength={20} value={displayName} onChange={e => setDisplayName(e.target.value)} />
      </label>
      <label className={settingsStyles.field}>
        <span className={settingsStyles.label}>역할</span>
        <select className={settingsStyles.input} value={signupRole} onChange={e => setSignupRole(e.target.value)}>
          <option value="">선택 안 함</option>
          <option value="parent">학부모</option>
          <option value="teacher">교사</option>
          <option value="other">기타</option>
        </select>
      </label>
      <label className={settingsStyles.field}>
        <span className={settingsStyles.label}>소속</span>
        <input className={settingsStyles.input} maxLength={40} value={affiliation} onChange={e => setAffiliation(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={settingsStyles.primaryBtn} disabled={busy}>저장</button>
    </form>
  )
}

function MarketingToggle({ agreed, onSaved }) {
  const { busy, message, run } = useSubmit()

  async function handleChange(e) {
    const next = e.target.checked
    const result = await run(jsonRequest('/api/auth/me/marketing', 'PUT', { agreed: next }), next ? '소식 수신에 동의했어요' : '소식 수신 동의를 철회했어요')
    if (result) onSaved()
  }

  return (
    <section className={settingsStyles.formCard}>
      <h2 className={settingsStyles.formTitle}>소식 수신</h2>
      <label className={styles.check}>
        <input type="checkbox" checked={agreed} disabled={busy} onChange={handleChange} />
        소식·마케팅 수신 동의
      </label>
      <p className={settingsStyles.formHint}>언제든 철회할 수 있어요.</p>
      <FormMessage message={message} />
    </section>
  )
}

function WithdrawSection({ onWithdrawn }) {
  const [open, setOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const result = await run(jsonRequest('/api/auth/me/withdraw', 'POST', { currentPassword }), '탈퇴했어요')
    setCurrentPassword('')
    if (result) onWithdrawn()
  }

  if (!open) {
    return <button type="button" className={styles.withdrawOpen} onClick={() => setOpen(true)}>회원 탈퇴</button>
  }
  return (
    <section className={`${settingsStyles.formCard} ${styles.danger}`}>
      <h2 className={settingsStyles.formTitle}>회원 탈퇴</h2>
      <p className={settingsStyles.formHint}>탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요</p>
      <form onSubmit={handleSubmit}>
        <label className={settingsStyles.field}>
          <span className={settingsStyles.label}>현재 비밀번호</span>
          <input className={settingsStyles.input} type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
        </label>
        <FormMessage message={message} />
        <button type="submit" className={styles.withdrawBtn} disabled={busy || !currentPassword}>탈퇴하기</button>
      </form>
    </section>
  )
}

export default function AccountPage() {
  const { user, refresh } = useAuth()
  const navigate = useNavigate()
  if (!user) return null

  async function handleWithdrawn() {
    await refresh?.()
    navigate('/', { replace: true })
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>내 계정</h1>
      <ProfileForm user={user} onSaved={() => refresh?.()} />
      <MarketingToggle agreed={Boolean(user.marketingAgreed)} onSaved={() => refresh?.()} />
      <PasswordChangeForm />
      <EmailForm initialEmail={user.email} emailVerified={Boolean(user.emailVerified)} onSaved={() => refresh?.()} />
      <WithdrawSection onWithdrawn={handleWithdrawn} />
    </main>
  )
}
```

(화면 제목 `h1`은 "내 계정", 첫 폼 제목 `h2`는 "내 정보"다. 같은 이름의 제목이 둘이 되지 않게 했다.)

`src/pages/AccountPage.module.css`:

```css
.page { max-width: 640px; margin: 0 auto; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 16px; }
.title { font-size: 22px; margin: 0; }
.check { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.withdrawOpen { align-self: flex-start; background: none; border: none; color: #cf222e; text-decoration: underline; cursor: pointer; font-size: 13px; }
.danger { border: 1px solid #ffcecb; }
.withdrawBtn { margin-top: 8px; padding: 8px 14px; border: none; border-radius: 8px; background: #cf222e; color: #fff; cursor: pointer; }
.withdrawBtn:disabled { opacity: 0.5; }
```

`src/App.jsx`: `const AccountPage = lazy(() => import('./pages/AccountPage'))`와 `<Route path="/account" element={<RouteGate level="member"><AccountPage /></RouteGate>} />`(`/ranking` 다음).

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run src/pages/AccountPage.test.jsx src/pages/AdminSettings.test.jsx src/App.test.jsx`
Expected: PASS

- [ ] **Step 6: 커밋**

```bash
git add src/pages/AccountPage.jsx src/pages/AccountPage.module.css src/pages/AccountPage.test.jsx src/pages/AdminSettings.jsx src/pages/AdminSettings.test.jsx src/App.jsx src/App.test.jsx
git commit -m "feat: add account page with profile, marketing consent and withdrawal"
```

---

### Task 11: 회원 관리 배지와 걸러 보기

**Files:**
- Modify: `src/components/admin/UserManagement.jsx`, `src/components/admin/UserManagement.module.css`, `src/components/admin/UserManagement.test.jsx`

- [ ] **Step 1: 테스트 작성** — `UserManagement.test.jsx`에 추가(이 파일의 목록 응답 목(mock)과 렌더 방식을 따른다. 아래의 `mockUsers(list)`와 `renderList()`는 그 방식에 맞춘 이름이다.)

```jsx
describe('가입 회원 표시', () => {
  const LIST = [
    { id: 'a', username: 'admin', email: null, displayName: '관리자', role: 'master', selfSignup: false, signupRole: null, emailVerified: false, withdrawnAt: null, deactivatedAt: null },
    { id: 'b', username: null, email: 'p@x.com', displayName: '부모', role: 'member', selfSignup: true, signupRole: 'parent', emailVerified: true, withdrawnAt: null, deactivatedAt: null },
    { id: 'c', username: null, email: 't@x.com', displayName: '신청', role: 'member', selfSignup: true, signupRole: 'teacher', emailVerified: false, withdrawnAt: null, deactivatedAt: null },
    { id: 'd', username: null, email: null, displayName: '탈퇴한 회원', role: 'member', selfSignup: true, signupRole: null, emailVerified: false, withdrawnAt: '2026-12-21T00:00:00Z', deactivatedAt: '2026-12-21T00:00:00Z' },
  ]

  it('배지: 가입 회원, 교사 신청, 미인증', async () => {
    mockUsers(LIST)
    renderList()
    const row = (await screen.findByText('신청')).closest('tr')
    expect(within(row).getByText('가입 회원')).toBeInTheDocument()
    expect(within(row).getByText('교사 신청')).toBeInTheDocument()
    expect(within(row).getByText('미인증')).toBeInTheDocument()
  })

  it('기본은 탈퇴 계정을 숨기고, 체크하면 탈퇴 배지와 함께 보이며 버튼이 없다', async () => {
    mockUsers(LIST)
    renderList()
    await screen.findByText('부모')
    expect(screen.queryByText('탈퇴한 회원')).toBeNull()
    await userEvent.click(screen.getByLabelText('탈퇴한 계정도 보기'))
    const row = screen.getByText('탈퇴한 회원').closest('tr')
    expect(within(row).getByText('탈퇴')).toBeInTheDocument()
    expect(within(row).queryByRole('button')).toBeNull()
    expect(within(row).getByRole('combobox')).toBeDisabled()
  })

  it('교사 신청만 보기', async () => {
    mockUsers(LIST)
    renderList()
    await screen.findByText('부모')
    await userEvent.selectOptions(screen.getByLabelText('보기'), 'teacherRequests')
    expect(screen.queryByText('부모')).toBeNull()
    expect(screen.getByText('신청')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/components/admin/UserManagement.test.jsx`
Expected: FAIL

- [ ] **Step 3: 구현** — `UserManagement.jsx`

(1) `loginLabel`을 탈퇴 계정(아이디·이메일 없음)도 이름이 나오게 바꾼다.

```js
function loginLabel(user) {
  return user.username ?? user.email ?? user.displayName ?? user.id
}
```

(2) 파일 위쪽에 추가:

```js
function isTeacherRequest(user) {
  return user.signupRole === 'teacher' && user.role === 'member' && !user.withdrawnAt
}

function badgesOf(user) {
  if (user.withdrawnAt) return ['탈퇴']
  const badges = []
  if (user.selfSignup) badges.push('가입 회원')
  if (isTeacherRequest(user)) badges.push('교사 신청')
  if (user.email && !user.emailVerified) badges.push('미인증')
  return badges
}
```

(3) 목록 컴포넌트 상태에 `const [view, setView] = useState('all')`, `const [showWithdrawn, setShowWithdrawn] = useState(false)`를 두고, 표 위(`{users && (` 안 `<div className={styles.tableWrap}>` 앞)에 걸러 보기를 넣는다.

```jsx
          <div className={styles.filters}>
            <label>
              보기{' '}
              <select value={view} onChange={e => setView(e.target.value)}>
                <option value="all">전체</option>
                <option value="teacherRequests">교사 신청</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={showWithdrawn} onChange={e => setShowWithdrawn(e.target.checked)} />
              탈퇴한 계정도 보기
            </label>
          </div>
```

`{users && (` 바로 안에서 쓸 목록:

```js
  const visibleUsers = (users ?? []).filter(user => (showWithdrawn || !user.withdrawnAt) && (view === 'all' || isTeacherRequest(user)))
```

(이 줄은 컴포넌트 본문 `return` 앞에 둔다.) `users.map(user => {` → `visibleUsers.map(user => {`. `{users && (`의 바깥 `<div className={styles.tableWrap}>`를 `<>...</>`로 감싸 필터와 표를 함께 둔다.

(4) 행 안에서 `const withdrawn = Boolean(user.withdrawnAt)`. 이름 칸을 아래로 바꾼다.

```jsx
                    <td>
                      {user.displayName ?? '-'}
                      {badgesOf(user).map(badge => <span key={badge} className={styles.badge}>{badge}</span>)}
                    </td>
```

역할 `<select>`의 `disabled`에 `withdrawn ||`를 더하고, 상태 칸을 `{withdrawn ? '탈퇴' : inactive ? '비활성' : isSelf ? '나' : (...버튼...)}`로 바꾼다. 상태 칸의 '탈퇴' 글자와 배지 '탈퇴'가 겹치지 않도록, 탈퇴 행의 상태 칸은 `'-'`로 둔다(배지가 탈퇴를 보여 준다). 즉 `{withdrawn ? '-' : inactive ? '비활성' : ...}`.

(5) `UserManagement.module.css` 끝에:

```css
.filters { display: flex; gap: 16px; align-items: center; margin: 8px 0; font-size: 13px; }
.badge { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: #eef1f4; color: #57606a; font-size: 11px; font-weight: 600; }
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/components/admin`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/components/admin/UserManagement.jsx src/components/admin/UserManagement.module.css src/components/admin/UserManagement.test.jsx
git commit -m "feat: show signup badges and filters in user management"
```

(`src/components/admin`에는 이 작업과 무관한 미커밋 변경이 있다. 위 세 파일만 올린다.)

---

### Task 12: 전체 확인과 배포 안내

- [ ] **Step 1: 전체 테스트**

Run: `npx vitest run`
Expected: 모든 파일 PASS

- [ ] **Step 2: 빌드**

Run: `npm run build`
Expected: 성공 (`shared/legalVersions.js`가 번들에 포함됨)

- [ ] **Step 3: 남은 참조 확인**

Run: `grep -rn "isLastActiveMaster(users" server` → 결과 없음
Run: `grep -rn "contentSecurityPolicy: false" server` → 결과 없음

- [ ] **Step 4: 배포 안내를 정리해 보고한다** (설계 문서 7장)

1. Supabase에서 `supabase/migrations/2026-12-21-signup.sql` 실행 — **배포 전에 반드시**.
2. 배포. `SIGNUP_ENABLED`는 넣지 않는다(가입 닫힘, CSP Report-Only).
3. 배포 직후 관리자 로그인, 홈페이지, 게임 한 판, 카카오 공유 확인. 서버 로그에서 `CSP violation:` 줄 관찰 시작.
4. 1주 뒤 위반 로그로 정책을 고치고 Railway에 `CSP_ENFORCE=true`.
5. 약관·처리방침 빈칸 채움·전문가 검토 → `SIGNUP_READY = true` 커밋 → Railway `SIGNUP_ENABLED=true`.
