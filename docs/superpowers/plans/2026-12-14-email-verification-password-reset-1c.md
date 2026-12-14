# 1-C 이메일 인증·비밀번호 재설정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 계정 이메일을 메일 링크로 인증하고, 인증된 이메일로 비밀번호를 스스로 재설정할 수 있게 한다.

**Architecture:** 서버가 Resend HTTP API로 직접 메일을 보낸다(`server/mail/`). 인증·재설정 토큰은 세션처럼 SHA-256만 `boardgame.user_email_tokens`에 저장하고, 토큰 서비스(`server/auth/emailTokens.js`)가 발급·1회 사용을 맡는다. `/api/auth` 라우터에 경로 4개를 더하고 `PUT /me/email`을 "인증 후 변경"으로 바꾼다. 화면은 공개 화면 3개와 설정·관리자 화면 표시를 더한다.

**Tech Stack:** Node.js 20 (global `fetch`), Express 5, express-rate-limit, Supabase(PostgREST), React 18, react-router-dom, Vitest, Testing Library

**설계 문서:** `docs/superpowers/specs/2026-12-14-email-verification-password-reset-1c-design.md`

**주의:**
- 작업 트리에 이 작업과 무관한 수정 파일(`src/components/*`, `src/constants/gameData.js`, `src/pages/RankingPage.module.css`, `.omc/*`)이 있다. 커밋할 때는 각 작업의 파일만 경로를 지정해 `git add`한다. `git add -A`, `git add .`, `git commit -a`를 쓰지 않는다. push하지 않는다.
- 테스트는 `npx vitest run <경로>`로 돌린다. `npx vitest`만 쓰면 감시 모드로 끝나지 않는다.
- `supabase/schema.sql`에는 1-A 인증 테이블도 들어 있지 않으므로 이번에도 반영하지 않는다(설계 3.1도 그렇게 고쳤다).

---

## 파일 구조

| 파일 | 변경 | 책임 |
| --- | --- | --- |
| `server/mail/config.js` (+test) | 새로 | 환경변수 → 메일 설정, 운영 누락 시 예외 |
| `server/mail/mailer.js` (+test) | 새로 | Resend 발송 / 메모리 발송 |
| `server/mail/templates.js` (+test) | 새로 | 메일 4종 내용, 링크 만들기 |
| `supabase/migrations/2026-12-14-email-tokens.sql` | 새로 | `email_verified_at`, `user_email_tokens` |
| `server/auth/supabaseDb.js` (+test) | 수정 | 새 열 매핑, 토큰 함수 4개 |
| `server/auth/memoryDb.js` | 수정 | 같은 모양의 메모리 구현 |
| `server/auth/emailTokens.js` (+test) | 새로 | 토큰 발급·사용·정리 |
| `server/auth/users.js` (+test) | 수정 | `emailVerified`, `findActiveByEmail`, `confirmEmail`, `updateEmail` |
| `server/security.js` (+test) | 수정 | 제한 키 `ip+email` |
| `server/auth/routes.js` (+test) | 수정 | 인증·변경·재설정 경로 |
| `server/auth/testing/startAuthApp.js` | 수정 | 메일·토큰 주입 |
| `server/index.js` | 수정 | 연결, 정리 작업, `Referrer-Policy` |
| `src/auth/postJson.js` | 새로 | 공개 화면용 POST 도우미 |
| `src/auth/useTokenFromUrl.js` | 새로 | 주소의 토큰을 읽고 주소창에서 지움 |
| `src/pages/ForgotPasswordPage.jsx` (+test) | 새로 | 재설정 메일 요청 |
| `src/pages/ResetPasswordPage.jsx` (+test) | 새로 | 새 비밀번호 입력 |
| `src/pages/VerifyEmailPage.jsx` (+test) | 새로 | 이메일 인증 결과 |
| `src/pages/LoginPage.jsx` (+test) | 수정 | "비밀번호를 잊었어요" 링크 |
| `src/App.jsx` (+test) | 수정 | 새 경로 3개 |
| `src/pages/AdminSettings.jsx` (+css, +test) | 수정 | 인증 상태, 보내기 버튼, 202 안내 |
| `src/pages/AdminDashboard.jsx` (+css, +test) | 수정 | 미인증 안내 |

---

### Task 1: 메일 설정과 발송기

**Files:**
- Create: `server/mail/config.js`, `server/mail/config.test.js`
- Create: `server/mail/mailer.js`, `server/mail/mailer.test.js`

- [ ] **Step 1: 설정 테스트 작성** — `server/mail/config.test.js`

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { resolveMailConfig } from './config.js'

const PROD = {
  NODE_ENV: 'production',
  RESEND_API_KEY: 're_test_key',
  MAIL_FROM: '머니빌리지 <no-reply@example.com>',
  APP_ORIGIN: 'https://app.example.com/',
}

describe('resolveMailConfig', () => {
  it('운영에서 세 값이 있으면 resend 모드, APP_ORIGIN 끝의 /는 뗀다', () => {
    expect(resolveMailConfig(PROD)).toEqual({
      mode: 'resend', apiKey: 're_test_key', from: '머니빌리지 <no-reply@example.com>', appOrigin: 'https://app.example.com',
    })
  })

  it.each(['RESEND_API_KEY', 'MAIL_FROM', 'APP_ORIGIN'])('운영에서 %s가 없으면 예외', key => {
    expect(() => resolveMailConfig({ ...PROD, [key]: '  ' })).toThrow(key)
  })

  it('운영에서 APP_ORIGIN이 https가 아니면 예외', () => {
    expect(() => resolveMailConfig({ ...PROD, APP_ORIGIN: 'http://app.example.com' })).toThrow('https')
  })

  it('개발에서는 memory 모드, APP_ORIGIN 기본값은 로컬 Vite 주소', () => {
    const config = resolveMailConfig({ NODE_ENV: 'development' })
    expect(config.mode).toBe('memory')
    expect(config.appOrigin).toBe('http://localhost:5173')
  })

  it('개발에서도 APP_ORIGIN을 주면 그 값을 쓴다', () => {
    expect(resolveMailConfig({ APP_ORIGIN: 'http://localhost:3001/' }).appOrigin).toBe('http://localhost:3001')
  })
})
```

- [ ] **Step 2: 발송기 테스트 작성** — `server/mail/mailer.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMailer } from './mailer.js'

const MAIL = { to: 'kim@x.com', subject: '제목', text: '본문 https://a.b/c', html: '<p>본문</p>' }

describe('createMailer', () => {
  it('memory 모드는 보내지 않고 sent에 쌓는다', async () => {
    const log = vi.fn()
    const mailer = createMailer({ config: { mode: 'memory' }, log })
    await mailer.send(MAIL)
    expect(mailer.sent).toEqual([MAIL])
    expect(log).toHaveBeenCalledWith(expect.stringContaining('kim@x.com'))
  })

  it('resend 모드는 Resend API로 보낸다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    const mailer = createMailer({ config: { mode: 'resend', apiKey: 'k1', from: 'MV <a@b.c>' }, fetchImpl })
    await mailer.send(MAIL)
    expect(fetchImpl).toHaveBeenCalledWith('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer k1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'MV <a@b.c>', to: ['kim@x.com'], subject: '제목', text: '본문 https://a.b/c', html: '<p>본문</p>' }),
    })
    expect(mailer.sent).toEqual([])
  })

  it('resend 응답이 2xx가 아니면 상태 코드를 담은 예외', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 422 })
    const mailer = createMailer({ config: { mode: 'resend', apiKey: 'k1', from: 'MV <a@b.c>' }, fetchImpl })
    await expect(mailer.send(MAIL)).rejects.toMatchObject({ status: 422 })
  })
})
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run server/mail`
Expected: FAIL (`Failed to resolve import "./config.js"` / `"./mailer.js"`)

- [ ] **Step 4: 구현** — `server/mail/config.js`

```js
// 메일 설정. 운영에서는 Resend 키·발신 주소·링크 기준 주소가 모두 있어야 하며, 없으면 서버가 시작하지 않는다.
// 메일 속 링크는 요청의 Host가 아니라 이 APP_ORIGIN으로 만든다 (Host 조작으로 링크를 바꾸는 공격 방지).
const DEV_APP_ORIGIN = 'http://localhost:5173'
const DEV_FROM = '머니빌리지 <no-reply@localhost>'

function clean(value) {
  return (value ?? '').trim()
}

export function resolveMailConfig(env = process.env) {
  const appOrigin = clean(env.APP_ORIGIN).replace(/\/+$/, '')
  if (env.NODE_ENV !== 'production') {
    return { mode: 'memory', apiKey: null, from: clean(env.MAIL_FROM) || DEV_FROM, appOrigin: appOrigin || DEV_APP_ORIGIN }
  }
  const apiKey = clean(env.RESEND_API_KEY)
  const from = clean(env.MAIL_FROM)
  const missing = [['RESEND_API_KEY', apiKey], ['MAIL_FROM', from], ['APP_ORIGIN', appOrigin]]
    .filter(([, value]) => !value)
    .map(([name]) => name)
  if (missing.length > 0) throw new Error(`${missing.join(', ')} must be set in production`)
  if (!appOrigin.startsWith('https://')) throw new Error('APP_ORIGIN must start with https:// in production')
  return { mode: 'resend', apiKey, from, appOrigin }
}
```

`server/mail/mailer.js`

```js
// 메일 발송기. 운영은 Resend HTTP API, 개발·테스트는 보내지 않고 sent에 쌓는다.
// 호출하는 쪽은 항상 mailer.send(...)로 부른다 (테스트가 send를 바꿔 끼울 수 있게).
const RESEND_URL = 'https://api.resend.com/emails'

export function createMailer({ config, fetchImpl = globalThis.fetch, log = console.log }) {
  const sent = []

  async function send({ to, subject, text, html }) {
    if (config.mode === 'memory') {
      sent.push({ to, subject, text, html })
      log(`[mail] to=${to} subject=${subject}\n${text}`)
      return
    }
    const res = await fetchImpl(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.from, to: [to], subject, text, html }),
    })
    // 응답 본문은 로그에 남기지 않는다. 상태 코드만 알린다.
    if (!res.ok) throw Object.assign(new Error(`Resend responded ${res.status}`), { status: res.status })
  }

  return { send, sent }
}
```

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run server/mail`
Expected: PASS

- [ ] **Step 6: 커밋**

```bash
git add server/mail/config.js server/mail/config.test.js server/mail/mailer.js server/mail/mailer.test.js
git commit -m "feat: add mail config and Resend mailer"
```

---

### Task 2: 메일 내용과 링크

**Files:**
- Create: `server/mail/templates.js`, `server/mail/templates.test.js`

- [ ] **Step 1: 테스트 작성** — `server/mail/templates.test.js`

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  buildEmailLink, verifyEmailMail, changeEmailMail, emailChangeNoticeMail, resetPasswordMail,
} from './templates.js'

const LINK = 'https://app.example.com/verify-email?token=abc'

describe('buildEmailLink', () => {
  it('기준 주소 + 경로 + 인코딩한 토큰', () => {
    expect(buildEmailLink('https://app.example.com', '/reset-password', 'a+b/c'))
      .toBe('https://app.example.com/reset-password?token=a%2Bb%2Fc')
  })
})

describe('메일 내용', () => {
  it.each([
    ['verifyEmailMail', verifyEmailMail, '이메일 인증', '24시간'],
    ['changeEmailMail', changeEmailMail, '새 이메일 주소 인증', '24시간'],
    ['resetPasswordMail', resetPasswordMail, '비밀번호 재설정', '30분'],
  ])('%s: 제목, 유효 시간, 텍스트·HTML 모두 링크 포함', (_name, make, subjectPart, ttl) => {
    const mail = make({ link: LINK })
    expect(mail.subject).toContain(subjectPart)
    expect(mail.text).toContain(ttl)
    expect(mail.text).toContain(LINK)
    expect(mail.html).toContain(`href="${LINK}"`)
  })

  it('변경 알림은 새 주소를 알려 주고 링크는 없다', () => {
    const mail = emailChangeNoticeMail({ newEmail: 'new@x.com' })
    expect(mail.text).toContain('new@x.com')
    expect(mail.text).not.toContain('http')
  })

  it('HTML 안의 값은 이스케이프한다', () => {
    const mail = emailChangeNoticeMail({ newEmail: '<b>x</b>@x.com' })
    expect(mail.html).toContain('&lt;b&gt;x&lt;/b&gt;@x.com')
    expect(mail.html).not.toContain('<b>x</b>')
  })

  it('외부 이미지·추적 픽셀이 없다', () => {
    for (const mail of [verifyEmailMail({ link: LINK }), resetPasswordMail({ link: LINK })]) {
      expect(mail.html).not.toMatch(/<img/i)
    }
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/mail/templates.test.js`
Expected: FAIL (`Failed to resolve import "./templates.js"`)

- [ ] **Step 3: 구현** — `server/mail/templates.js`

```js
// 메일 4종의 제목·본문. 한국어 짧은 본문, 추적 픽셀·외부 이미지 없음.
const SIGNATURE = '머니빌리지'

export function buildEmailLink(appOrigin, path, token) {
  return `${appOrigin}${path}?token=${encodeURIComponent(token)}`
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function compose(subject, lines, link = null) {
  const text = [...lines, ...(link ? ['', link] : []), '', SIGNATURE].join('\n')
  const paragraphs = lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')
  const anchor = link ? `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` : ''
  const html = `<!doctype html><html><body>${paragraphs}${anchor}<p>${SIGNATURE}</p></body></html>`
  return { subject, text, html }
}

export function verifyEmailMail({ link }) {
  return compose('[머니빌리지] 이메일 인증', [
    '아래 링크를 눌러 이메일 주소를 인증해 주세요.',
    '링크는 24시간 동안 쓸 수 있어요.',
  ], link)
}

export function changeEmailMail({ link }) {
  return compose('[머니빌리지] 새 이메일 주소 인증', [
    '머니빌리지 계정의 이메일을 이 주소로 바꾸려고 해요.',
    '아래 링크를 눌러 인증하면 이메일이 바뀌어요. 링크는 24시간 동안 쓸 수 있어요.',
    '요청하지 않았다면 이 메일을 무시해 주세요.',
  ], link)
}

export function emailChangeNoticeMail({ newEmail }) {
  return compose('[머니빌리지] 이메일 변경 요청 알림', [
    `머니빌리지 계정의 이메일을 ${newEmail}(으)로 바꾸는 요청이 있었어요.`,
    '새 주소에서 인증해야 실제로 바뀌어요.',
    '본인이 요청하지 않았다면 비밀번호를 바꿔 주세요.',
  ])
}

export function resetPasswordMail({ link }) {
  return compose('[머니빌리지] 비밀번호 재설정', [
    '아래 링크를 눌러 새 비밀번호를 정해 주세요.',
    '링크는 30분 동안 쓸 수 있어요.',
    '요청하지 않았다면 이 메일을 무시해 주세요. 비밀번호는 바뀌지 않아요.',
  ], link)
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/mail`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add server/mail/templates.js server/mail/templates.test.js
git commit -m "feat: add email templates for verification and password reset"
```

---

### Task 3: 마이그레이션과 저장소 어댑터

**Files:**
- Create: `supabase/migrations/2026-12-14-email-tokens.sql`
- Modify: `server/auth/supabaseDb.js`, `server/auth/supabaseDb.test.js`, `server/auth/memoryDb.js`

- [ ] **Step 1: 마이그레이션 작성** — `supabase/migrations/2026-12-14-email-tokens.sql`

```sql
-- 1-C: 이메일 인증과 비밀번호 재설정.
-- 토큰은 원본을 저장하지 않고 SHA-256(hex)만 저장한다. 서비스 롤만 접근한다 (user_sessions와 같음).
ALTER TABLE boardgame.users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS boardgame.user_email_tokens (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_email_tokens_user_id_idx ON boardgame.user_email_tokens (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON boardgame.user_email_tokens TO service_role;
ALTER TABLE boardgame.user_email_tokens ENABLE ROW LEVEL SECURITY;
```

- [ ] **Step 2: 매핑 테스트 수정** — `server/auth/supabaseDb.test.js`의 `describe('toUser', ...)` 첫 `it`과 `describe('toUserRow', ...)`를 아래로 바꾼다.

```js
describe('toUser', () => {
  it('DB 행을 사용자 객체로 바꾼다', () => {
    expect(toUser({
      id: 'u1', username: 'kim', email: 'a@b.c', display_name: '김', role: 'teacher',
      password_hash: 'h', deactivated_at: null, last_login_at: null, email_verified_at: '2026-12-14T00:00:00Z', created_at: '2026-01-01',
    })).toEqual({
      id: 'u1', username: 'kim', email: 'a@b.c', displayName: '김', role: 'teacher',
      passwordHash: 'h', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: '2026-12-14T00:00:00Z', createdAt: '2026-01-01',
    })
  })

  it('null이면 null', () => {
    expect(toUser(null)).toBeNull()
  })
})

describe('toUserRow', () => {
  it('아는 필드만 열 이름으로 바꾼다', () => {
    expect(toUserRow({ displayName: '김', passwordHash: 'h', deactivatedAt: 'x', emailVerifiedAt: 'y', id: 'ignored', foo: 1 }))
      .toEqual({ display_name: '김', password_hash: 'h', deactivated_at: 'x', email_verified_at: 'y' })
  })
})
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run server/auth/supabaseDb.test.js`
Expected: FAIL (`emailVerifiedAt`/`email_verified_at`이 결과에 없음)

- [ ] **Step 4: `supabaseDb.js` 구현**

(1) 파일 첫 줄 주석을 `// 인증 저장소의 Supabase 구현 (boardgame.users, boardgame.user_sessions, boardgame.user_email_tokens).`로 바꾼다.

(2) 열 목록과 매핑에 `email_verified_at`을 추가한다.

```js
const USER_COLUMNS = 'id, username, email, display_name, role, password_hash, deactivated_at, last_login_at, email_verified_at, created_at'

const USER_FIELD_TO_COLUMN = {
  username: 'username',
  email: 'email',
  displayName: 'display_name',
  role: 'role',
  passwordHash: 'password_hash',
  deactivatedAt: 'deactivated_at',
  lastLoginAt: 'last_login_at',
  emailVerifiedAt: 'email_verified_at',
}
```

(3) `toUser`의 반환 객체에서 `lastLoginAt: row.last_login_at,` 다음 줄에 추가한다.

```js
    emailVerifiedAt: row.email_verified_at ?? null,
```

(4) `createSupabaseAuthDb` 안의 `const sessions = () => supabase.from('user_sessions')` 다음 줄에 추가한다.

```js
  const emailTokens = () => supabase.from('user_email_tokens')
```

(5) 반환 객체의 `deleteExpiredSessions` 다음에 추가한다.

```js
    async insertEmailToken(token) {
      const { error } = await emailTokens().insert({
        id: token.id, user_id: token.userId, purpose: token.purpose, email: token.email, expires_at: token.expiresAt,
      })
      if (error) throw error
    },
    async deleteUnusedEmailTokens(userId, purpose) {
      const { error } = await emailTokens().delete().eq('user_id', userId).eq('purpose', purpose).is('used_at', null)
      if (error) throw error
    },
    // 조건부 UPDATE 한 번으로 "아직 안 썼고 만료 전"인 토큰만 사용 처리한다. 동시에 두 번 눌러도 한 번만 성공한다.
    async consumeEmailToken(id, purpose, nowIso) {
      const { data, error } = await emailTokens()
        .update({ used_at: nowIso })
        .eq('id', id)
        .eq('purpose', purpose)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .select('user_id, email')
        .maybeSingle()
      if (error) throw error
      return data ? { userId: data.user_id, email: data.email } : null
    },
    async deleteExpiredEmailTokens(nowIso) {
      const { error } = await emailTokens().delete().lte('expires_at', nowIso)
      if (error) throw error
    },
```

- [ ] **Step 5: `memoryDb.js` 구현**

(1) `USER_DEFAULTS`에 `emailVerifiedAt: null`을 추가한다.

```js
const USER_DEFAULTS = {
  username: null, email: null, displayName: null, role: 'member',
  passwordHash: '', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: null,
}
```

(2) `const sessions = new Map()` 다음 줄에 추가한다.

```js
  const emailTokens = new Map()
```

(3) 반환 객체의 `deleteExpiredSessions` 다음, `_sessions` 앞에 추가한다.

```js
    async insertEmailToken(token) {
      emailTokens.set(token.id, { ...token, usedAt: null })
    },
    async deleteUnusedEmailTokens(userId, purpose) {
      for (const [id, t] of emailTokens) if (t.userId === userId && t.purpose === purpose && !t.usedAt) emailTokens.delete(id)
    },
    async consumeEmailToken(id, purpose, nowIso) {
      const t = emailTokens.get(id)
      if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt <= nowIso) return null
      t.usedAt = nowIso
      return { userId: t.userId, email: t.email }
    },
    async deleteExpiredEmailTokens(nowIso) {
      for (const [id, t] of emailTokens) if (t.expiresAt <= nowIso) emailTokens.delete(id)
    },
```

(4) `_sessions: sessions,` 다음 줄에 추가한다.

```js
    _emailTokens: emailTokens,
```

- [ ] **Step 6: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS (메모리 토큰 함수는 Task 4 테스트가 검증한다)

- [ ] **Step 7: 커밋**

```bash
git add supabase/migrations/2026-12-14-email-tokens.sql server/auth/supabaseDb.js server/auth/supabaseDb.test.js server/auth/memoryDb.js
git commit -m "feat: add email token storage and email_verified_at column"
```

---

### Task 4: 토큰 서비스

**Files:**
- Create: `server/auth/emailTokens.js`, `server/auth/emailTokens.test.js`

- [ ] **Step 1: 테스트 작성** — `server/auth/emailTokens.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'
import { createEmailTokenService, TOKEN_TTL_MS } from './emailTokens.js'
import { hashToken } from './sessions.js'

const START = Date.UTC(2026, 11, 14, 0, 0, 0)

function setup() {
  const db = createMemoryAuthDb()
  let current = START
  const tokens = createEmailTokenService({ db, now: () => current })
  return { db, tokens, advance: ms => { current += ms } }
}

describe('createEmailTokenService', () => {
  it('발급한 토큰은 43자 base64url이고, 저장소에는 해시만 있다', async () => {
    const { db, tokens } = setup()
    const token = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(db._emailTokens.has(token)).toBe(false)
    expect(db._emailTokens.has(hashToken(token))).toBe(true)
  })

  it('한 번 쓰면 다시 쓸 수 없다', async () => {
    const { tokens } = setup()
    const token = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    expect(await tokens.consume(token, 'verify_email')).toEqual({ userId: 'u1', email: 'kim@x.com' })
    expect(await tokens.consume(token, 'verify_email')).toBeNull()
  })

  it('목적이 다르면 쓸 수 없다', async () => {
    const { tokens } = setup()
    const token = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    expect(await tokens.consume(token, 'reset_password')).toBeNull()
    expect(await tokens.consume(token, 'verify_email')).not.toBeNull()
  })

  it('만료되면 쓸 수 없다 (인증 24시간, 재설정 30분)', async () => {
    const { tokens, advance } = setup()
    const verify = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    const reset = await tokens.issue('u1', 'reset_password', 'kim@x.com')
    advance(TOKEN_TTL_MS.reset_password)
    expect(await tokens.consume(reset, 'reset_password')).toBeNull()
    advance(TOKEN_TTL_MS.verify_email - TOKEN_TTL_MS.reset_password - 1)
    expect(await tokens.consume(verify, 'verify_email')).not.toBeNull()
  })

  it('같은 목적의 새 토큰을 만들면 이전 토큰은 못 쓴다 (다른 목적은 그대로)', async () => {
    const { tokens } = setup()
    const first = await tokens.issue('u1', 'verify_email', 'a@x.com')
    const reset = await tokens.issue('u1', 'reset_password', 'a@x.com')
    const second = await tokens.issue('u1', 'verify_email', 'b@x.com')
    expect(await tokens.consume(first, 'verify_email')).toBeNull()
    expect(await tokens.consume(second, 'verify_email')).toEqual({ userId: 'u1', email: 'b@x.com' })
    expect(await tokens.consume(reset, 'reset_password')).not.toBeNull()
  })

  it.each([undefined, null, 123, '', 'short', 'a'.repeat(43) + '!', 'a'.repeat(44)])(
    '형식이 이상한 토큰(%s)은 저장소를 읽지 않고 null', async bad => {
      const { db, tokens } = setup()
      const spy = vi.spyOn(db, 'consumeEmailToken')
      expect(await tokens.consume(bad, 'verify_email')).toBeNull()
      expect(spy).not.toHaveBeenCalled()
    })

  it('pruneExpired는 만료된 토큰만 지운다', async () => {
    const { db, tokens, advance } = setup()
    await tokens.issue('u1', 'reset_password', 'a@x.com')
    await tokens.issue('u1', 'verify_email', 'a@x.com')
    advance(TOKEN_TTL_MS.reset_password)
    await tokens.pruneExpired()
    expect([...db._emailTokens.values()].map(t => t.purpose)).toEqual(['verify_email'])
  })

  it('모르는 목적이면 발급하지 않는다', async () => {
    const { tokens } = setup()
    await expect(tokens.issue('u1', 'other', 'a@x.com')).rejects.toThrow('purpose')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/emailTokens.test.js`
Expected: FAIL (`Failed to resolve import "./emailTokens.js"`)

- [ ] **Step 3: 구현** — `server/auth/emailTokens.js`

```js
// 이메일 인증·비밀번호 재설정 토큰. 원본은 메일 링크로만 나가고, 저장소에는 SHA-256만 둔다.
// 한 번만 쓸 수 있고, 같은 목적의 새 토큰을 만들면 이전 토큰은 지운다.
import crypto from 'node:crypto'
import { hashToken } from './sessions.js'

export const TOKEN_TTL_MS = {
  verify_email: 24 * 60 * 60 * 1000,
  reset_password: 30 * 60 * 1000,
}
// randomBytes(32)의 base64url은 항상 43자다.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export function createEmailTokenService({ db, now = () => Date.now() }) {
  const nowIso = () => new Date(now()).toISOString()

  return {
    async issue(userId, purpose, email) {
      const ttl = TOKEN_TTL_MS[purpose]
      if (!ttl) throw new Error(`unknown email token purpose: ${purpose}`)
      await db.deleteUnusedEmailTokens(userId, purpose)
      const token = crypto.randomBytes(32).toString('base64url')
      await db.insertEmailToken({
        id: hashToken(token), userId, purpose, email, expiresAt: new Date(now() + ttl).toISOString(),
      })
      return token
    },

    // { userId, email } 또는 null
    async consume(token, purpose) {
      if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return null
      return db.consumeEmailToken(hashToken(token), purpose, nowIso())
    },

    async pruneExpired() {
      await db.deleteExpiredEmailTokens(nowIso())
    },
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/emailTokens.test.js`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add server/auth/emailTokens.js server/auth/emailTokens.test.js
git commit -m "feat: add single-use email token service"
```

---

### Task 5: 계정 서비스의 이메일 인증

**Files:**
- Modify: `server/auth/users.js`, `server/auth/users.test.js`, `server/auth/routes.test.js:15`

- [ ] **Step 1: 테스트 수정·추가** — `server/auth/users.test.js`

`describe('publicUser', ...)` 블록을 아래로 바꾼다.

```js
describe('publicUser', () => {
  it('비밀번호 해시 등 내부 값은 빼고 돌려준다', () => {
    expect(publicUser({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', passwordHash: 'h', deactivatedAt: null }))
      .toEqual({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', emailVerified: false })
  })

  it('이메일과 인증 시각이 모두 있어야 emailVerified', () => {
    expect(publicUser({ id: 'u1', email: 'a@x.com', role: 'teacher', emailVerifiedAt: '2026-12-14T00:00:00Z' }).emailVerified).toBe(true)
    expect(publicUser({ id: 'u1', email: 'a@x.com', role: 'teacher', emailVerifiedAt: null }).emailVerified).toBe(false)
    expect(publicUser({ id: 'u1', email: null, role: 'teacher', emailVerifiedAt: '2026-12-14T00:00:00Z' }).emailVerified).toBe(false)
  })
})

describe('이메일 인증', () => {
  it('confirmEmail은 주소(소문자)와 인증 시각을 함께 바꾼다', async () => {
    const { users } = setup()
    const user = await users.createUser({ username: 'kim', password: 'password-1' })
    const now = new Date('2026-12-14T01:00:00Z')
    const updated = await users.confirmEmail(user.id, 'Kim@X.com', now)
    expect(updated.email).toBe('kim@x.com')
    expect(updated.emailVerifiedAt).toBe('2026-12-14T01:00:00.000Z')
  })

  it('confirmEmail은 다른 계정이 쓰는 주소면 23505', async () => {
    const { users } = setup()
    await users.createUser({ email: 'taken@x.com', password: 'password-1' })
    const user = await users.createUser({ username: 'kim', password: 'password-1' })
    await expect(users.confirmEmail(user.id, 'taken@x.com')).rejects.toMatchObject({ code: '23505' })
  })

  it('updateEmail(null)은 주소와 인증 상태를 함께 지운다', async () => {
    const { users } = setup()
    const user = await users.createUser({ username: 'kim', password: 'password-1' })
    await users.confirmEmail(user.id, 'kim@x.com')
    const cleared = await users.updateEmail(user.id, null)
    expect(cleared.email).toBeNull()
    expect(cleared.emailVerifiedAt).toBeNull()
  })

  it('findActiveByEmail은 대소문자 무시, 비활성·없음·형식 오류는 null', async () => {
    const { users } = setup()
    const active = await users.createUser({ email: 'kim@x.com', password: 'password-1' })
    const off = await users.createUser({ email: 'off@x.com', password: 'password-1' })
    await users.deactivate(off.id)
    expect((await users.findActiveByEmail(' KIM@x.com ')).id).toBe(active.id)
    expect(await users.findActiveByEmail('off@x.com')).toBeNull()
    expect(await users.findActiveByEmail('none@x.com')).toBeNull()
    expect(await users.findActiveByEmail('not-an-email')).toBeNull()
  })
})
```

`server/auth/routes.test.js` 15행의 기대값에 `emailVerified: false`를 추가한다.

```js
    expect(res.body.user).toEqual({ id: expect.any(String), username: 'kim', email: null, displayName: '김선생', role: 'teacher', emailVerified: false })
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/users.test.js server/auth/routes.test.js`
Expected: FAIL (`emailVerified` 없음, `users.confirmEmail is not a function`, `users.findActiveByEmail is not a function`)

- [ ] **Step 3: 구현** — `server/auth/users.js`

(1) `publicUser`를 바꾼다.

```js
// 화면·API로 내보내도 되는 값만 담는다.
export function publicUser(user) {
  return {
    id: user.id,
    username: user.username ?? null,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    role: user.role,
    emailVerified: Boolean(user.email && user.emailVerifiedAt),
  }
}
```

(2) `createUserService`가 돌려주는 객체에서 `updateEmail` 줄을 아래 세 함수로 바꾼다.

```js
    // 이메일 지우기 전용. 주소가 없어지면 인증 상태도 없어진다.
    updateEmail: (id, email) => db.updateUser(id, { email: email ? normalizeEmail(email) : null, emailVerifiedAt: null }),
    // 인증 링크를 누른 뒤에만 부른다. 다른 계정이 쓰는 주소면 저장소가 23505를 던진다.
    confirmEmail: (id, email, now = new Date()) =>
      db.updateUser(id, { email: normalizeEmail(email), emailVerifiedAt: now.toISOString() }),
    async findActiveByEmail(email) {
      if (!isValidEmail(email)) return null
      const user = await db.findUserByEmail(normalizeEmail(email))
      return user && !user.deactivatedAt ? user : null
    },
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add server/auth/users.js server/auth/users.test.js server/auth/routes.test.js
git commit -m "feat: track email verification on user accounts"
```

---

### Task 6: 요청 제한 키 `ip+email`

**Files:**
- Modify: `server/security.js:61-69`, `server/security.test.js`

- [ ] **Step 1: 테스트 추가** — `server/security.test.js`의 `describe('createLimiter', ...)` 안 마지막에 추가한다.

```js
  it('ip+email은 본문의 이메일(대소문자 무시)별로 센다', async () => {
    const express = (await import('express')).default
    const { once } = await import('node:events')
    const app = express()
    app.use(express.json())
    app.post('/x', createLimiter({ key: 'ip+email', limit: 1, skipSuccessful: false }), (_req, res) => res.json({ ok: true }))
    const server = app.listen(0)
    await once(server, 'listening')
    const url = `http://127.0.0.1:${server.address().port}/x`
    const post = email => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
    const statuses = [
      (await post('a@x.com')).status,
      (await post(' A@X.com ')).status,
      (await post('b@x.com')).status,
    ]
    server.close()
    expect(statuses).toEqual([200, 429, 200])
  })
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/security.test.js`
Expected: FAIL (`[200, 429, 429]` — 지금은 IP만으로 센다)

- [ ] **Step 3: 구현** — `server/security.js`의 `keyGenerator` 안, `if (key === 'ip+login') { ... }` 블록 다음에 추가한다.

```js
      if (key === 'ip+email') {
        const email = String(req.body?.email ?? '').trim().toLowerCase()
        return `${ip}|email:${email}`
      }
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/security.test.js`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add server/security.js server/security.test.js
git commit -m "feat: add ip+email rate limit key"
```

---

### Task 7: 이메일 인증과 이메일 변경 API

**Files:**
- Modify: `server/auth/routes.js`, `server/auth/testing/startAuthApp.js`, `server/auth/routes.test.js`

- [ ] **Step 1: 테스트 앱에 메일·토큰 주입** — `server/auth/testing/startAuthApp.js`

(1) import에 추가한다.

```js
import { createEmailTokenService } from '../emailTokens.js'
import { createMailer } from '../../mail/mailer.js'
```

(2) 함수 시그니처와 앞부분을 바꾼다.

```js
export async function startAuthApp({
  loginLimiters = [], passwordLimiter = pass, accountLimiter = pass,
  emailSendLimiter = pass, resetRequestLimiters = [], tokenLimiter = pass,
} = {}) {
  const db = createMemoryAuthDb()
  const users = createUserService(db)
  const sessions = createSessionStore({ db, users })
  const emailTokens = createEmailTokenService({ db })
  const mailer = createMailer({ config: { mode: 'memory' }, log: () => {} })
  const { loadSession } = createAuthMiddleware({ sessions })
```

(3) 인증 라우터 연결 줄을 바꾼다.

```js
  app.use('/api/auth', createAuthRouter({
    users, sessions, secureCookies: false, loginLimiters, passwordLimiter,
    mailer, appOrigin: 'http://localhost:5173', emailTokens, emailSendLimiter, resetRequestLimiters, tokenLimiter,
  }))
```

(4) 반환 줄을 바꾼다.

```js
  return { request, loginAs, users, sessions, db, mailer, emailTokens, close: () => server.close() }
```

- [ ] **Step 2: 테스트 작성** — `server/auth/routes.test.js`

(1) 파일 위쪽, `let app` 다음에 도우미를 추가한다.

```js
// 메일 본문의 링크에서 토큰을 꺼낸다.
function tokenFrom(mail) {
  const link = mail.text.match(/https?:\/\/\S+/)[0]
  return new URL(link).searchParams.get('token')
}
```

(2) 기존 `describe('PUT /api/auth/me/email', ...)` 블록 전체를 아래로 바꾼다.

```js
describe('PUT /api/auth/me/email', () => {
  it('새 주소는 바로 바뀌지 않고 202, 새 주소로 인증 메일을 보낸다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'Kim@X.com' } })
    expect(res.status).toBe(202)
    expect(res.body).toEqual({ pendingEmail: 'kim@x.com' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.email).toBeNull()
    expect(app.mailer.sent.map(m => m.to)).toEqual(['kim@x.com'])
    expect(app.mailer.sent[0].subject).toContain('새 이메일 주소 인증')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/verify-email?token=')
  })

  it('인증 링크를 누르면 주소가 바뀌고 인증된다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('GET', '/api/auth/me', { cookie }) // 캐시를 채운다
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    const me = (await app.request('GET', '/api/auth/me', { cookie })).body.user
    expect(me.email).toBe('kim@x.com')
    expect(me.emailVerified).toBe(true)
  })

  it('지금 주소가 있으면 그 주소로 변경 알림도 보낸다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'old@x.com' })
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com' } })
    expect(app.mailer.sent.map(m => m.to)).toEqual(['new@x.com', 'old@x.com'])
    expect(app.mailer.sent[1].text).toContain('new@x.com')
  })

  it('변경 알림 발송이 실패해도 202', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'old@x.com' })
    const realSend = app.mailer.send
    vi.spyOn(app.mailer, 'send').mockImplementation(mail => (mail.to === 'old@x.com' ? Promise.reject(new Error('down')) : realSend(mail)))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com' } })
    spy.mockRestore()
    expect(res.status).toBe(202)
  })

  it('지금과 같은 주소이고 미인증이면 인증 메일을 다시 보낸다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'KIM@x.com' } })
    expect(res.status).toBe(202)
    expect(app.mailer.sent).toHaveLength(1)
    expect(app.mailer.sent[0].subject).toContain('이메일 인증')
  })

  it('지금과 같은 주소이고 인증됐으면 400 ALREADY_VERIFIED', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ email: 'kim@x.com' })
    await app.users.confirmEmail(user.id, 'kim@x.com')
    await app.sessions.evictUser(user.id)
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('ALREADY_VERIFIED')
  })

  it('형식이 틀리면 400. 다른 계정의 주소도 202이고, 인증할 때 409 EMAIL_TAKEN', async () => {
    app = await startAuthApp()
    await app.users.createUser({ email: 'taken@x.com', password: 'password-1' })
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'bad' } })).status).toBe(400)
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'TAKEN@x.com' } })).status).toBe(202)
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent.at(-1)) } })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('EMAIL_TAKEN')
  })

  it('새 주소 인증 메일 발송이 실패하면 503 MAIL_FAILED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    spy.mockRestore()
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('MAIL_FAILED')
  })

  it('아이디가 없는 계정은 이메일을 지울 수 없다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'only@x.com' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })).status).toBe(400)
  })

  it('아이디가 있으면 빈 값으로 이메일과 인증 상태를 바로 지운다', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ username: 'kim' })
    await app.users.confirmEmail(user.id, 'kim@x.com')
    await app.sessions.evictUser(user.id)
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })
    expect(res.status).toBe(200)
    expect(res.body.user.email).toBeNull()
    expect(res.body.user.emailVerified).toBe(false)
    expect(app.mailer.sent).toHaveLength(0)
  })
})

describe('POST /api/auth/email/verify/send', () => {
  it('로그인하지 않으면 401', async () => {
    app = await startAuthApp()
    expect((await app.request('POST', '/api/auth/email/verify/send')).status).toBe(401)
  })

  it('이메일이 없으면 400 NO_EMAIL', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('NO_EMAIL')
  })

  it('미인증 이메일이면 202와 인증 메일 1통', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(res.status).toBe(202)
    expect(app.mailer.sent).toHaveLength(1)
    expect(app.mailer.sent[0].to).toBe('kim@x.com')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/verify-email?token=')
  })

  it('발송이 실패하면 503 MAIL_FAILED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    spy.mockRestore()
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('MAIL_FAILED')
  })

  it('계정당 제한을 넘으면 429', async () => {
    app = await startAuthApp({ emailSendLimiter: createLimiter({ key: 'user', limit: 1, skipSuccessful: false }) })
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    expect((await app.request('POST', '/api/auth/email/verify/send', { cookie })).status).toBe(202)
    expect((await app.request('POST', '/api/auth/email/verify/send', { cookie })).status).toBe(429)
  })
})

describe('POST /api/auth/email/verify', () => {
  it('토큰으로 인증하면 200이고, 같은 토큰은 다시 못 쓰고, 다시 보내기는 ALREADY_VERIFIED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('GET', '/api/auth/me', { cookie }) // 캐시를 채운다
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const token = tokenFrom(app.mailer.sent[0])
    const ok = await app.request('POST', '/api/auth/email/verify', { body: { token } })
    expect(ok.status).toBe(200)
    expect(ok.body).toEqual({ email: 'kim@x.com' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.emailVerified).toBe(true)
    const again = await app.request('POST', '/api/auth/email/verify', { body: { token } })
    expect(again.status).toBe(400)
    expect(again.body.code).toBe('INVALID_TOKEN')
    const resend = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(resend.body.code).toBe('ALREADY_VERIFIED')
  })

  it('로그인 없이도 인증할 수 있다', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    expect(res.status).toBe(200)
    expect((await app.users.getUser(user.id)).emailVerifiedAt).toEqual(expect.any(String))
  })

  it('틀린 토큰과 토큰 없음은 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    for (const body of [{ token: 'a'.repeat(43) }, {}]) {
      const res = await app.request('POST', '/api/auth/email/verify', { body })
      expect(res.status).toBe(400)
      expect(res.body.code).toBe('INVALID_TOKEN')
    }
  })

  it('비활성 계정의 토큰은 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    await app.users.deactivate(user.id)
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_TOKEN')
  })
})
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run server/auth/routes.test.js`
Expected: FAIL (새 경로는 404, `PUT /me/email`은 200을 돌려줌)

- [ ] **Step 4: 구현** — `server/auth/routes.js`

(1) 파일 첫 줄 주석과 import를 바꾼다.

```js
// /api/auth: 로그인·로그아웃·내 정보·내 비밀번호·내 이메일·이메일 인증·비밀번호 재설정.
import express from 'express'
import { publicUser, isValidEmail, normalizeEmail, MIN_PASSWORD_LENGTH } from './users.js'
import { requireRole } from './middleware.js'
import { setSessionCookie, clearSessionCookie } from './cookies.js'
import { SHORT_SESSION_MS, LONG_SESSION_MS } from './sessions.js'
import {
  buildEmailLink, verifyEmailMail, changeEmailMail, emailChangeNoticeMail,
} from '../mail/templates.js'

const pass = (_req, _res, next) => next()
const MAIL_FAILED = { error: '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요', code: 'MAIL_FAILED' }
const INVALID_TOKEN = { error: '링크가 만료되었거나 올바르지 않아요', code: 'INVALID_TOKEN' }
const ALREADY_VERIFIED = { error: '이미 인증된 이메일입니다', code: 'ALREADY_VERIFIED' }

function mailErrorDetail(err) {
  return err?.status ?? err?.message ?? err
}
```

(2) 주입 항목 주석과 시그니처를 바꾼다.

```js
// 주입 항목:
//   users, sessions        users.js / sessions.js 서비스
//   secureCookies          운영(HTTPS)에서 true
//   loginLimiters          /login에 순서대로 적용할 미들웨어 배열
//   passwordLimiter        /me/password용 (계정 기준)
//   mailer                 server/mail/mailer.js (항상 mailer.send로 부른다)
//   appOrigin              메일 링크의 기준 주소 (요청 Host를 쓰지 않는다)
//   emailTokens            emailTokens.js 서비스
//   emailSendLimiter       인증 메일 보내기·이메일 변경용 (계정 기준)
//   resetRequestLimiters   재설정 요청용 미들웨어 배열
//   tokenLimiter           토큰을 받는 경로용 (IP 기준)
export function createAuthRouter({
  users, sessions, secureCookies, loginLimiters, passwordLimiter,
  mailer, appOrigin, emailTokens, emailSendLimiter = pass, resetRequestLimiters = [], tokenLimiter = pass,
}) {
  const router = express.Router()

  // 인증 토큰을 만들고 메일을 보낸다. 보내지 못하면 503을 응답하고 false.
  async function sendVerifyMail(res, user, email, template) {
    const token = await emailTokens.issue(user.id, 'verify_email', email)
    const link = buildEmailLink(appOrigin, '/verify-email', token)
    try {
      await mailer.send({ to: email, ...template({ link }) })
      return true
    } catch (err) {
      console.error('verify mail send failed:', mailErrorDetail(err))
      res.status(503).json(MAIL_FAILED)
      return false
    }
  }
```

(3) 기존 `router.put('/me/email', ...)` 전체를 아래로 바꾸고, 그 다음에 두 경로를 추가한다.

```js
  // 새 주소는 바로 바꾸지 않고 인증 메일을 보낸다. 인증 링크를 누를 때 바뀐다.
  // 가입 여부를 떠보지 못하게 다른 계정의 주소인지 미리 알려 주지 않는다 (인증할 때 409).
  router.put('/me/email', requireRole('member'), emailSendLimiter, async (req, res) => {
    const { email } = req.body ?? {}
    if (email === '') {
      if (!req.user.username) return res.status(400).json({ error: '아이디가 없는 계정은 이메일을 지울 수 없습니다' })
      const updated = await users.updateEmail(req.user.id, null)
      await sessions.evictUser(req.user.id)
      return res.json({ user: publicUser(updated) })
    }
    if (!isValidEmail(email)) return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    const nextEmail = normalizeEmail(email)
    const currentEmail = req.user.email ?? null
    if (nextEmail === currentEmail) {
      if (req.user.emailVerifiedAt) return res.status(400).json(ALREADY_VERIFIED)
      if (!(await sendVerifyMail(res, req.user, nextEmail, verifyEmailMail))) return
      return res.status(202).json({ pendingEmail: nextEmail })
    }
    if (!(await sendVerifyMail(res, req.user, nextEmail, changeEmailMail))) return
    if (currentEmail) {
      try {
        await mailer.send({ to: currentEmail, ...emailChangeNoticeMail({ newEmail: nextEmail }) })
      } catch (err) {
        console.error('email change notice failed:', mailErrorDetail(err))
      }
    }
    res.status(202).json({ pendingEmail: nextEmail })
  })

  router.post('/email/verify/send', requireRole('member'), emailSendLimiter, async (req, res) => {
    const { email, emailVerifiedAt } = req.user
    if (!email) return res.status(400).json({ error: '등록된 이메일이 없습니다', code: 'NO_EMAIL' })
    if (emailVerifiedAt) return res.status(400).json(ALREADY_VERIFIED)
    if (!(await sendVerifyMail(res, req.user, email, verifyEmailMail))) return
    res.status(202).json({ pendingEmail: email })
  })

  // 로그인 없이 쓸 수 있다 (메일을 다른 기기에서 열 수 있으므로). 토큰은 본문으로만 받는다.
  router.post('/email/verify', tokenLimiter, async (req, res) => {
    const found = await emailTokens.consume(req.body?.token, 'verify_email')
    if (!found) return res.status(400).json(INVALID_TOKEN)
    const user = await users.getUser(found.userId)
    if (!user || user.deactivatedAt) return res.status(400).json(INVALID_TOKEN)
    try {
      const updated = await users.confirmEmail(user.id, found.email)
      await sessions.evictUser(user.id)
      res.json({ email: updated.email })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 다른 계정이 쓰는 이메일이에요', code: 'EMAIL_TAKEN' })
      throw err
    }
  })
```

`return router`와 함수 끝은 그대로 둔다. `resetRequestLimiters`는 Task 8에서 쓴다.

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS

- [ ] **Step 6: 커밋**

```bash
git add server/auth/routes.js server/auth/routes.test.js server/auth/testing/startAuthApp.js
git commit -m "feat: verify email by link before changing it"
```

---

### Task 8: 비밀번호 재설정 API

**Files:**
- Modify: `server/auth/routes.js`, `server/auth/routes.test.js`

- [ ] **Step 1: 테스트 작성** — `server/auth/routes.test.js`의 `describe('오류 처리', ...)` 바로 앞에 추가한다.

```js
// 재설정 요청은 응답한 뒤에 메일을 보낸다. "보내지 않음"을 확인하려면 잠깐 기다린다.
function settle() {
  return new Promise(resolve => setTimeout(resolve, 30))
}

async function verifiedUser(fields = {}) {
  const user = await app.users.createUser({ username: 'kim', email: 'kim@x.com', password: 'password-1', ...fields })
  await app.users.confirmEmail(user.id, user.email)
  return user
}

describe('POST /api/auth/password-reset/request', () => {
  const OK_BODY = { message: '가입된 인증 이메일이면 재설정 메일을 보냈어요' }

  it('인증된 이메일이면 202와 재설정 메일 1통', async () => {
    app = await startAuthApp()
    await verifiedUser()
    const res = await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'KIM@x.com' } })
    expect(res.status).toBe(202)
    expect(res.body).toEqual(OK_BODY)
    await vi.waitFor(() => expect(app.mailer.sent).toHaveLength(1))
    expect(app.mailer.sent[0].to).toBe('kim@x.com')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/reset-password?token=')
  })

  it.each(['없는 계정', '미인증 이메일', '비활성 계정'])('%s도 같은 202이고 메일은 없다', async kind => {
    app = await startAuthApp()
    if (kind === '미인증 이메일') await app.users.createUser({ email: 'kim@x.com', password: 'password-1' })
    if (kind === '비활성 계정') await app.users.deactivate((await verifiedUser()).id)
    const res = await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    expect(res.status).toBe(202)
    expect(res.body).toEqual(OK_BODY)
    await settle()
    expect(app.mailer.sent).toHaveLength(0)
  })

  it('발송이 실패해도 202', async () => {
    app = await startAuthApp()
    await verifiedUser()
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    await settle()
    spy.mockRestore()
    expect(res.status).toBe(202)
  })

  it('형식이 틀리면 400', async () => {
    app = await startAuthApp()
    for (const email of ['bad', 123, undefined]) {
      expect((await app.request('POST', '/api/auth/password-reset/request', { body: { email } })).status).toBe(400)
    }
  })

  it('같은 IP·이메일 제한을 넘으면 429', async () => {
    app = await startAuthApp({ resetRequestLimiters: [createLimiter({ key: 'ip+email', limit: 1, skipSuccessful: false })] })
    const send = () => app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    expect((await send()).status).toBe(202)
    expect((await send()).status).toBe(429)
  })
})

describe('POST /api/auth/password-reset/confirm', () => {
  async function requestResetToken() {
    await verifiedUser()
    await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    await vi.waitFor(() => expect(app.mailer.sent).toHaveLength(1))
    return tokenFrom(app.mailer.sent[0])
  }

  it('비밀번호를 바꾸고 그 계정의 세션을 모두 지운다', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    await app.request('GET', '/api/auth/me', { cookie: login.cookie }) // 캐시를 채운다
    const res = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    expect(res.status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie: login.cookie })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'new-password-1' } })).status).toBe(200)
  })

  it('짧은 비밀번호는 400이고 토큰은 소모되지 않는다', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const short = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'short' } })
    expect(short.status).toBe(400)
    expect(short.body.code).toBeUndefined()
    const ok = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    expect(ok.status).toBe(204)
  })

  it('같은 토큰을 두 번 쓰면 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    const again = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-2' } })
    expect(again.status).toBe(400)
    expect(again.body.code).toBe('INVALID_TOKEN')
  })

  it('이메일 인증 토큰으로는 재설정할 수 없다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const res = await app.request('POST', '/api/auth/password-reset/confirm', {
      body: { token: tokenFrom(app.mailer.sent[0]), newPassword: 'new-password-1' },
    })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_TOKEN')
  })

  it('토큰을 받은 뒤 계정이 비활성되면 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const user = await app.users.findActiveByEmail('kim@x.com')
    await app.users.deactivate(user.id)
    const res = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_TOKEN')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/routes.test.js`
Expected: FAIL (재설정 경로가 404)

- [ ] **Step 3: 구현** — `server/auth/routes.js`

(1) templates import에 `resetPasswordMail`을 추가한다.

```js
import {
  buildEmailLink, verifyEmailMail, changeEmailMail, emailChangeNoticeMail, resetPasswordMail,
} from '../mail/templates.js'
```

(2) 상수 아래에 추가한다.

```js
const RESET_REQUESTED = { message: '가입된 인증 이메일이면 재설정 메일을 보냈어요' }
```

(3) `router.post('/email/verify', ...)` 다음에 추가한다.

```js
  // 활성 계정이고 인증된 이메일일 때만 실제로 보낸다.
  async function sendResetMail(email) {
    const user = await users.findActiveByEmail(email)
    if (!user || !user.emailVerifiedAt) return
    const token = await emailTokens.issue(user.id, 'reset_password', user.email)
    const link = buildEmailLink(appOrigin, '/reset-password', token)
    await mailer.send({ to: user.email, ...resetPasswordMail({ link }) })
  }

  // 가입 여부와 관계없이 같은 202. 응답을 먼저 보내고 발송은 기다리지 않는다 (응답 시간으로 가입 여부를 알 수 없게).
  router.post('/password-reset/request', ...resetRequestLimiters, (req, res) => {
    const { email } = req.body ?? {}
    if (!isValidEmail(email)) return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    res.status(202).json(RESET_REQUESTED)
    sendResetMail(email).catch(err => console.error('password reset mail failed:', mailErrorDetail(err)))
  })

  router.post('/password-reset/confirm', tokenLimiter, async (req, res) => {
    const { token, newPassword } = req.body ?? {}
    // 토큰을 쓰기 전에 확인해, 비밀번호를 잘못 입력해도 링크가 소모되지 않게 한다.
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    const found = await emailTokens.consume(token, 'reset_password')
    if (!found) return res.status(400).json(INVALID_TOKEN)
    const user = await users.getUser(found.userId)
    if (!user || user.deactivatedAt) return res.status(400).json(INVALID_TOKEN)
    await users.updatePassword(user.id, newPassword)
    await sessions.deleteUserSessions(user.id)
    await sessions.evictUser(user.id)
    res.status(204).end()
  })
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add server/auth/routes.js server/auth/routes.test.js
git commit -m "feat: add password reset by email link"
```

---

### Task 9: 서버 연결

**Files:**
- Modify: `server/index.js` (import 영역, 55~58행 근처, 65~69행 근처, 370~380행 `createAuthRouter` 호출, 1000~1004행 `pruneSessions`)

이 파일에는 테스트가 없다. 조각마다 내용을 기준으로 위치를 찾는다(행 번호는 대략).

- [ ] **Step 1: import 추가** — `import { createSocketAuth } from './auth/socketAuth.js'` 다음 줄에 추가한다.

```js
import { createEmailTokenService } from './auth/emailTokens.js'
import { resolveMailConfig } from './mail/config.js'
import { createMailer } from './mail/mailer.js'
```

- [ ] **Step 2: 설정·서비스 만들기** — `const classPassSecret = resolveClassPassSecret()` 다음 줄에 추가한다.

```js
// 운영에서 RESEND_API_KEY·MAIL_FROM·APP_ORIGIN이 없으면 여기서 예외가 나 서버가 시작하지 않는다.
const mailConfig = resolveMailConfig()
const mailer = createMailer({ config: mailConfig })
const emailTokens = createEmailTokenService({ db: authDb })
```

- [ ] **Step 3: 메일 링크 화면의 Referrer-Policy** — `app.use(helmet({ ... }))` 블록 바로 다음에 추가한다.

```js
// 메일 링크 화면: 주소에 토큰이 있으므로 다른 사이트로 주소가 새지 않게 한다 (사이트 전체는 카카오 공유 때문에 완화).
app.use(['/verify-email', '/reset-password'], (_req, res, next) => {
  res.set('Referrer-Policy', 'no-referrer')
  next()
})
```

- [ ] **Step 4: 인증 라우터에 주입** — `app.use('/api/auth', createAuthRouter({ ... }))` 호출의 `passwordLimiter: createLimiter({ key: 'user' }),` 다음 줄에 추가한다.

```js
  mailer,
  appOrigin: mailConfig.appOrigin,
  emailTokens,
  // 인증 메일 보내기·이메일 변경: 계정당 10분 3회 (성공도 센다)
  emailSendLimiter: createLimiter({ key: 'user', limit: 3, skipSuccessful: false }),
  // 재설정 요청: IP당 10분 10회 + IP·이메일당 3회 (성공도 센다)
  resetRequestLimiters: [
    createLimiter({ key: 'ip', limit: 10, skipSuccessful: false }),
    createLimiter({ key: 'ip+email', limit: 3, skipSuccessful: false }),
  ],
  // 토큰을 받는 경로: IP당 10분 30회
  tokenLimiter: createLimiter({ key: 'ip', limit: 30 }),
```

- [ ] **Step 5: 만료 토큰 정리** — `function pruneSessions() { ... }`를 아래로 바꾼다.

```js
function pruneSessions() {
  sessions.pruneExpired().catch(err => console.error('Failed to prune sessions:', err))
  emailTokens.pruneExpired().catch(err => console.error('Failed to prune email tokens:', err))
}
```

- [ ] **Step 6: 문법 확인과 전체 서버 테스트**

Run: `node --check server/index.js`
Expected: 출력 없음

Run: `npx vitest run server`
Expected: PASS

Run: `node -e "import('./server/mail/config.js').then(m => { try { m.resolveMailConfig({ NODE_ENV: 'production' }) } catch (e) { console.log('OK:', e.message) } })"`
Expected: `OK: RESEND_API_KEY, MAIL_FROM, APP_ORIGIN must be set in production`

- [ ] **Step 7: 커밋**

```bash
git add server/index.js
git commit -m "feat: wire mailer and email tokens into the server"
```

---

### Task 10: 공개 화면 3개와 로그인 링크

**Files:**
- Create: `src/auth/postJson.js`, `src/auth/useTokenFromUrl.js`
- Create: `src/pages/ForgotPasswordPage.jsx`, `src/pages/ForgotPasswordPage.test.jsx`
- Create: `src/pages/ResetPasswordPage.jsx`, `src/pages/ResetPasswordPage.test.jsx`
- Create: `src/pages/VerifyEmailPage.jsx`, `src/pages/VerifyEmailPage.test.jsx`
- Modify: `src/pages/LoginPage.jsx`, `src/pages/LoginPage.test.jsx`, `src/App.jsx`, `src/App.test.jsx`

- [ ] **Step 1: 테스트 작성**

`src/pages/ForgotPasswordPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ForgotPasswordPage from './ForgotPasswordPage'

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(202, { message: 'x' }))
})

function renderPage() {
  return render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
}

describe('ForgotPasswordPage', () => {
  it('이메일을 보내면 결과와 관계없이 같은 안내를 보여 준다', async () => {
    renderPage()
    await userEvent.type(screen.getByLabelText('이메일'), '  kim@x.com ')
    await userEvent.click(screen.getByRole('button', { name: '재설정 메일 받기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/password-reset/request', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email: 'kim@x.com' }),
    }))
    expect(await screen.findByText('가입된 인증 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('서버가 400이면 그 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => reply(400, { error: '이메일 형식이 올바르지 않습니다' }))
    renderPage()
    await userEvent.type(screen.getByLabelText('이메일'), 'bad@x')
    await userEvent.click(screen.getByRole('button', { name: '재설정 메일 받기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('이메일 형식이 올바르지 않습니다')
  })

  it('아이디 계정 안내와 로그인 링크가 있다', () => {
    renderPage()
    expect(screen.getByText('아이디로만 로그인하는 계정은 관리자에게 문의해 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '로그인으로 돌아가기' })).toHaveAttribute('href', '/login')
  })
})
```

`src/pages/ResetPasswordPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ResetPasswordPage from './ResetPasswordPage'

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function Search() {
  return <p data-testid="search">{useLocation().search}</p>
}

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/reset-password" element={<><ResetPasswordPage /><Search /></>} />
      </Routes>
    </MemoryRouter>
  )
}

async function fill(a, b) {
  await userEvent.type(screen.getByLabelText('새 비밀번호'), a)
  await userEvent.type(screen.getByLabelText('새 비밀번호 확인'), b)
  await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(204, null))
})

describe('ResetPasswordPage', () => {
  it('주소창에서 토큰을 지운다', () => {
    renderAt('/reset-password?token=tok')
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/)
  })

  it('두 비밀번호가 다르면 보내지 않는다', async () => {
    renderAt('/reset-password?token=tok')
    await fill('new-password-1', 'new-password-2')
    expect(screen.getByRole('alert')).toHaveTextContent('두 비밀번호가 달라요')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('8자 미만이면 보내지 않는다', async () => {
    renderAt('/reset-password?token=tok')
    await fill('short', 'short')
    expect(screen.getByRole('alert')).toHaveTextContent('비밀번호는 8자 이상이어야 해요')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('성공하면 완료 안내와 로그인 링크', async () => {
    renderAt('/reset-password?token=tok')
    await fill('new-password-1', 'new-password-1')
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/password-reset/confirm', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ token: 'tok', newPassword: 'new-password-1' }),
    }))
    expect(await screen.findByRole('heading', { name: '비밀번호를 바꿨어요' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute('href', '/login')
  })

  it('INVALID_TOKEN이면 만료 안내와 다시 받기 링크', async () => {
    global.fetch.mockImplementation(() => reply(400, { code: 'INVALID_TOKEN', error: 'x' }))
    renderAt('/reset-password?token=tok')
    await fill('new-password-1', 'new-password-1')
    expect(await screen.findByRole('heading', { name: '링크가 만료되었어요' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '재설정 메일 다시 받기' })).toHaveAttribute('href', '/forgot-password')
  })

  it('토큰이 없으면 처음부터 만료 안내', () => {
    renderAt('/reset-password')
    expect(screen.getByRole('heading', { name: '링크가 만료되었어요' })).toBeInTheDocument()
  })
})
```

`src/pages/VerifyEmailPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import VerifyEmailPage from './VerifyEmailPage'
import { TestAuthProvider } from '../auth/AuthProvider'

const TEACHER = { id: 't1', username: 'kim', email: 'kim@x.com', displayName: null, role: 'teacher', emailVerified: false }

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function Search() {
  return <p data-testid="search">{useLocation().search}</p>
}

function renderAt(url, { user = null, refresh = vi.fn() } = {}) {
  return render(
    <TestAuthProvider user={user} refresh={refresh}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/verify-email" element={<><VerifyEmailPage /><Search /></>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(200, { email: 'kim@x.com' }))
})

describe('VerifyEmailPage', () => {
  it('토큰을 주소창에서 지우고 보내서, 성공하면 안내하고 사용자 정보를 새로 고친다', async () => {
    const refresh = vi.fn()
    renderAt('/verify-email?token=tok', { user: TEACHER, refresh })
    expect(await screen.findByRole('heading', { name: '이메일을 인증했어요' })).toBeInTheDocument()
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ token: 'tok' }),
    }))
    expect(refresh).toHaveBeenCalled()
  })

  it('만료면 안내하고, 로그인 상태면 다시 보내기 버튼', async () => {
    global.fetch.mockImplementation(url => (url === '/api/auth/email/verify'
      ? reply(400, { code: 'INVALID_TOKEN' })
      : reply(202, { pendingEmail: 'kim@x.com' })))
    renderAt('/verify-email?token=tok', { user: TEACHER })
    expect(await screen.findByRole('heading', { name: '링크가 만료되었어요' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '인증 메일 다시 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify/send', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText('메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('로그인하지 않았으면 다시 보내기 버튼이 없다', async () => {
    global.fetch.mockImplementation(() => reply(400, { code: 'INVALID_TOKEN' }))
    renderAt('/verify-email?token=tok')
    await screen.findByRole('heading', { name: '링크가 만료되었어요' })
    expect(screen.queryByRole('button', { name: '인증 메일 다시 보내기' })).toBeNull()
  })

  it('409면 다른 계정이 쓰는 주소라고 알려 준다', async () => {
    global.fetch.mockImplementation(() => reply(409, { code: 'EMAIL_TAKEN' }))
    renderAt('/verify-email?token=tok')
    expect(await screen.findByRole('heading', { name: '이미 다른 계정이 쓰는 주소예요' })).toBeInTheDocument()
  })

  it('토큰이 없으면 요청하지 않고 안내만 한다', () => {
    renderAt('/verify-email')
    expect(screen.getByRole('heading', { name: '링크가 올바르지 않아요' })).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
```

`src/pages/LoginPage.test.jsx`의 마지막 `describe` 블록 안 끝(또는 파일 끝 새 `describe`)에 추가한다.

```jsx
describe('LoginPage 비밀번호 찾기', () => {
  it('비밀번호를 잊었어요 링크가 /forgot-password로 간다', () => {
    renderAt('/login')
    expect(screen.getByRole('link', { name: '비밀번호를 잊었어요' })).toHaveAttribute('href', '/forgot-password')
  })
})
```

`src/App.test.jsx`의 `it('비로그인도 퀴즈 화면은 열린다', ...)` 다음에 추가한다.

```jsx
  it.each([
    ['/forgot-password', '비밀번호 찾기'],
    ['/reset-password', '링크가 만료되었어요'],
    ['/verify-email', '링크가 올바르지 않아요'],
  ])('비로그인도 %s 화면이 열린다', async (path, heading) => {
    renderAt(path)
    expect(await screen.findByRole('heading', { name: heading }, { timeout: 5000 })).toBeInTheDocument()
  })
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/ForgotPasswordPage.test.jsx src/pages/ResetPasswordPage.test.jsx src/pages/VerifyEmailPage.test.jsx src/pages/LoginPage.test.jsx src/App.test.jsx`
Expected: FAIL (새 파일 import 실패, 로그인 링크 없음, 새 경로 없음)

- [ ] **Step 3: 도우미 구현**

`src/auth/postJson.js`

```js
// 공개 화면(로그인 전)용 POST. 네트워크 오류는 status 0으로 돌려준다.
export async function postJson(url, body = {}) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => null)
    return { ok: res.ok, status: res.status, data }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}
```

`src/auth/useTokenFromUrl.js`

```js
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

// 메일 링크의 ?token=을 처음 그릴 때 읽어 두고, 주소창(방문 기록)에서는 바로 지운다.
export default function useTokenFromUrl() {
  const location = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => new URLSearchParams(location.search).get('token'))

  useEffect(() => {
    if (new URLSearchParams(location.search).has('token')) navigate(location.pathname, { replace: true })
  }, [location.search, location.pathname, navigate])

  return token
}
```

- [ ] **Step 4: 화면 구현**

`src/pages/ForgotPasswordPage.jsx`

```jsx
import { useState } from 'react'
import { Link } from 'react-router-dom'
import BackButton from '../components/BackButton'
import useBodyClass from '../hooks/useBodyClass'
import { postJson } from '../auth/postJson'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

export default function ForgotPasswordPage() {
  useBodyClass('onboarding-mode')
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const result = await postJson('/api/auth/password-reset/request', { email: email.trim() })
    setBusy(false)
    if (result.ok) setDone(true)
    else setError(result.data?.error ?? '요청하지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  return (
    <div className={styles.page}>
      <BackButton />
      <div className={styles.header}>
        <h1 className={styles.title}>비밀번호 찾기</h1>
        <p className={styles.subtitle}>계정에 등록하고 인증한 이메일을 입력해 주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        {done ? (
          <p role="status">가입된 인증 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요</p>
        ) : (
          <>
            <div className={styles.inputGroup}>
              <label className={styles.label} htmlFor="forgot-email">이메일</label>
              <input
                id="forgot-email"
                className={styles.input}
                type="email"
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            {error && <p className={loginStyles.error} role="alert">{error}</p>}
            <button type="submit" className={styles.gradBtn} disabled={busy}>재설정 메일 받기</button>
          </>
        )}
        <p className={loginStyles.hint}>아이디로만 로그인하는 계정은 관리자에게 문의해 주세요</p>
        <p className={loginStyles.hint}><Link to="/login">로그인으로 돌아가기</Link></p>
      </form>
    </div>
  )
}
```

`src/pages/ResetPasswordPage.jsx`

```jsx
import { useState } from 'react'
import { Link } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { postJson } from '../auth/postJson'
import useTokenFromUrl from '../auth/useTokenFromUrl'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

const MIN_PASSWORD_LENGTH = 8

export default function ResetPasswordPage() {
  useBodyClass('onboarding-mode')
  const token = useTokenFromUrl()
  const [status, setStatus] = useState(token ? 'form' : 'expired') // form | done | expired
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 해요`)
    if (password !== confirm) return setError('두 비밀번호가 달라요')
    setBusy(true)
    const result = await postJson('/api/auth/password-reset/confirm', { token, newPassword: password })
    setBusy(false)
    if (result.ok) return setStatus('done')
    if (result.data?.code === 'INVALID_TOKEN') return setStatus('expired')
    setError(result.data?.error ?? '비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  if (status === 'done') {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>비밀번호를 바꿨어요</h1>
          <p className={styles.subtitle}>새 비밀번호로 로그인해 주세요</p>
        </div>
        <div className={styles.card}>
          <Link className={styles.gradBtn} to="/login">로그인하기</Link>
        </div>
      </div>
    )
  }

  if (status === 'expired') {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>링크가 만료되었어요</h1>
          <p className={styles.subtitle}>재설정 링크는 30분 동안, 한 번만 쓸 수 있어요</p>
        </div>
        <div className={styles.card}>
          <Link className={styles.gradBtn} to="/forgot-password">재설정 메일 다시 받기</Link>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>새 비밀번호 정하기</h1>
        <p className={styles.subtitle}>8자 이상으로 정해 주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="reset-password">새 비밀번호</label>
          <input id="reset-password" className={styles.input} type="password" autoComplete="new-password"
            value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="reset-password-confirm">새 비밀번호 확인</label>
          <input id="reset-password-confirm" className={styles.input} type="password" autoComplete="new-password"
            value={confirm} onChange={e => setConfirm(e.target.value)} />
        </div>
        {error && <p className={loginStyles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.gradBtn} disabled={busy}>비밀번호 바꾸기</button>
      </form>
    </div>
  )
}
```

`src/pages/VerifyEmailPage.jsx`

```jsx
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from '../auth/AuthProvider'
import { postJson } from '../auth/postJson'
import useTokenFromUrl from '../auth/useTokenFromUrl'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

const TITLES = {
  pending: ['이메일 확인 중', '잠시만 기다려 주세요'],
  ok: ['이메일을 인증했어요', '이제 비밀번호를 잊었을 때 이 주소로 재설정할 수 있어요'],
  expired: ['링크가 만료되었어요', '인증 링크는 24시간 동안, 한 번만 쓸 수 있어요'],
  taken: ['이미 다른 계정이 쓰는 주소예요', '다른 이메일 주소로 다시 시도해 주세요'],
  invalid: ['링크가 올바르지 않아요', '메일의 링크를 다시 눌러 주세요'],
}

export default function VerifyEmailPage() {
  useBodyClass('onboarding-mode')
  const token = useTokenFromUrl()
  const { user, refresh } = useAuth()
  const [status, setStatus] = useState(token ? 'pending' : 'invalid')
  const [resendMessage, setResendMessage] = useState('')
  const started = useRef(false)

  useEffect(() => {
    // 개발 모드(StrictMode)에서 두 번 실행돼도 한 번만 보낸다. 토큰은 한 번만 쓸 수 있다.
    if (!token || started.current) return
    started.current = true
    postJson('/api/auth/email/verify', { token }).then(result => {
      if (result.ok) {
        setStatus('ok')
        refresh?.()
      } else if (result.status === 409) {
        setStatus('taken')
      } else {
        setStatus('expired')
      }
    })
  }, [token, refresh])

  async function handleResend() {
    const result = await postJson('/api/auth/email/verify/send')
    setResendMessage(result.ok ? '메일을 보냈어요. 메일함을 확인해 주세요' : (result.data?.error ?? '메일을 보내지 못했어요'))
  }

  const [title, subtitle] = TITLES[status]
  const canResend = Boolean(user) && (status === 'expired' || status === 'invalid')

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      {status !== 'pending' && (
        <div className={styles.card}>
          {canResend && <button type="button" className={styles.gradBtn} onClick={handleResend}>인증 메일 다시 보내기</button>}
          {resendMessage && <p role="status">{resendMessage}</p>}
          <p className={loginStyles.hint}><Link to="/">홈으로</Link></p>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 5: 로그인 링크** — `src/pages/LoginPage.jsx`

(1) import를 바꾼다.

```jsx
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
```

(2) `<p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>` 바로 앞에 추가한다.

```jsx
        <p className={loginStyles.hint}><Link to="/forgot-password">비밀번호를 잊었어요</Link></p>
```

- [ ] **Step 6: 경로 추가** — `src/App.jsx`

(1) `const LoginPage = lazy(() => import('./pages/LoginPage'))` 다음에 추가한다.

```jsx
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'))
```

(2) `<Route path="/login" element={<LoginPage />} />` 다음에 추가한다.

```jsx
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
```

- [ ] **Step 7: 통과 확인**

Run: `npx vitest run src/pages/ForgotPasswordPage.test.jsx src/pages/ResetPasswordPage.test.jsx src/pages/VerifyEmailPage.test.jsx src/pages/LoginPage.test.jsx src/App.test.jsx`
Expected: PASS

- [ ] **Step 8: 커밋**

```bash
git add src/auth/postJson.js src/auth/useTokenFromUrl.js src/pages/ForgotPasswordPage.jsx src/pages/ForgotPasswordPage.test.jsx src/pages/ResetPasswordPage.jsx src/pages/ResetPasswordPage.test.jsx src/pages/VerifyEmailPage.jsx src/pages/VerifyEmailPage.test.jsx src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx src/App.jsx src/App.test.jsx
git commit -m "feat: add forgot password, reset password and verify email screens"
```

---

### Task 11: 설정의 인증 표시와 관리자 화면 안내

**Files:**
- Modify: `src/pages/AdminSettings.jsx`, `src/pages/AdminSettings.module.css`, `src/pages/AdminSettings.test.jsx`
- Modify: `src/pages/AdminDashboard.jsx`, `src/pages/AdminDashboard.module.css`, `src/pages/AdminDashboard.test.jsx`

- [ ] **Step 1: 설정 테스트 수정** — `src/pages/AdminSettings.test.jsx`

(1) 기존 `it('이메일을 등록하면 /api/auth/me/email로 보내고 계정 정보를 새로 고친다', ...)`와 `it('저장 뒤 입력 칸은 서버가 돌려준 이메일로 바뀐다', ...)` 두 개를 아래로 바꾼다.

```jsx
  it('새 이메일을 보내면 인증 메일 안내를 보여 주고 칸은 지금 주소로 돌아간다', async () => {
    const onAccountChanged = vi.fn()
    global.fetch.mockImplementation(() => json({ pendingEmail: 'new@x.com' }, 202))
    render(<AdminSettings profile={{ ...TEACHER, email: 'old@x.com' }} onLogout={vi.fn()} onAccountChanged={onAccountChanged} />)
    const input = screen.getByLabelText('이메일 주소')
    await userEvent.clear(input)
    await userEvent.type(input, 'new@x.com')
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/email', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ email: 'new@x.com' }),
    }))
    expect(await screen.findByText('새 주소로 인증 메일을 보냈어요. 메일의 링크를 누르면 바뀌어요')).toBeInTheDocument()
    expect(input).toHaveValue('old@x.com')
    expect(onAccountChanged).not.toHaveBeenCalled()
  })

  it('빈 값으로 저장하면 이메일을 지우고 계정 정보를 새로 고친다', async () => {
    const onAccountChanged = vi.fn()
    global.fetch.mockImplementation(() => json({ user: { ...TEACHER, email: null } }))
    render(<AdminSettings profile={{ ...TEACHER, email: 'old@x.com' }} onLogout={vi.fn()} onAccountChanged={onAccountChanged} />)
    await userEvent.clear(screen.getByLabelText('이메일 주소'))
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(await screen.findByText('이메일을 지웠습니다')).toBeInTheDocument()
    expect(onAccountChanged).toHaveBeenCalled()
  })

  it('미인증 이메일이면 미인증 표시와 인증 메일 보내기 버튼', async () => {
    global.fetch.mockImplementation(() => json({ pendingEmail: 'kim@x.com' }, 202))
    render(<AdminSettings profile={{ ...TEACHER, email: 'kim@x.com', emailVerified: false }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByText('미인증')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '인증 메일 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify/send', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText('메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('인증된 이메일이면 인증됨 표시, 보내기 버튼 없음', () => {
    render(<AdminSettings profile={{ ...TEACHER, email: 'kim@x.com', emailVerified: true }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByText('인증됨')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '인증 메일 보내기' })).toBeNull()
  })

  it('이메일이 없으면 인증 표시가 없다', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.queryByText('미인증')).toBeNull()
    expect(screen.queryByText('인증됨')).toBeNull()
  })
```

- [ ] **Step 2: 관리자 화면 테스트 추가** — `src/pages/AdminDashboard.test.jsx`의 `describe('AdminDashboard', ...)` 안 끝에 추가한다.

```jsx
  it('이메일이 미인증이면 인증 안내를 보여 주고, 설정으로 이동할 수 있다', async () => {
    renderDashboard(TEACHER)
    expect(await screen.findByText('이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '설정으로' }))
    expect(await screen.findByRole('heading', { name: '설정' })).toBeInTheDocument()
    expect(screen.queryByText('이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요')).toBeNull()
  })

  it('이메일이 인증됐으면 안내가 없다', async () => {
    renderDashboard({ ...TEACHER, email: 'kim@x.com', emailVerified: true })
    await screen.findByText('3학년 2반')
    expect(screen.queryByText('이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요')).toBeNull()
  })
```

(`3학년 2반`은 이 파일의 `beforeEach`가 돌려주는 수업 목록이다. 수업 목록 화면의 표시가 다르면, 이 파일의 다른 테스트가 수업 목록이 그려졌음을 확인하는 방법과 같은 방법을 쓴다.)

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run src/pages/AdminSettings.test.jsx src/pages/AdminDashboard.test.jsx`
Expected: FAIL (새 문구·버튼·안내 없음)

- [ ] **Step 4: 설정 구현** — `src/pages/AdminSettings.jsx`

(1) `EmailForm`을 아래로 바꾼다.

```jsx
function EmailForm({ initialEmail, emailVerified, onSaved }) {
  const [email, setEmail] = useState(initialEmail ?? '')
  const { busy, message, run } = useSubmit()
  const verify = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const value = email.trim()
    const okText = value ? '새 주소로 인증 메일을 보냈어요. 메일의 링크를 누르면 바뀌어요' : '이메일을 지웠습니다'
    const result = await run(jsonRequest('/api/auth/me/email', 'PUT', { email: value }), okText)
    if (!result) return
    if (result.user) {
      // 지우기는 바로 반영된다.
      setEmail(result.user.email ?? '')
      onSaved()
    } else {
      // 새 주소는 인증해야 바뀐다. 칸은 지금 주소로 돌려 둔다.
      setEmail(initialEmail ?? '')
    }
  }

  function handleSendVerify() {
    verify.run(jsonRequest('/api/auth/email/verify/send', 'POST', {}), '메일을 보냈어요. 메일함을 확인해 주세요')
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>이메일</h2>
      <p className={styles.formHint}>비밀번호를 잊었을 때 재설정 메일을 받을 주소예요. 이메일로도 로그인할 수 있어요.</p>
      {initialEmail && (
        <div className={styles.emailStatusRow}>
          <span className={emailVerified ? styles.verified : styles.unverified}>{emailVerified ? '인증됨' : '미인증'}</span>
          {!emailVerified && (
            <button type="button" className={styles.secondaryBtn} disabled={verify.busy} onClick={handleSendVerify}>
              인증 메일 보내기
            </button>
          )}
        </div>
      )}
      <FormMessage message={verify.message} />
      <label className={styles.field}>
        <span className={styles.label}>이메일 주소</span>
        <input className={styles.input} type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={styles.primaryBtn} disabled={busy}>이메일 저장</button>
    </form>
  )
}
```

(2) `AdminSettings`에서 `EmailForm` 호출을 바꾼다.

```jsx
        <EmailForm initialEmail={profile.email} emailVerified={Boolean(profile.emailVerified)} onSaved={onAccountChanged} />
```

(3) `src/pages/AdminSettings.module.css` 끝에 추가한다.

```css
.emailStatusRow {
  display: flex;
  align-items: center;
  gap: 8px;
}

.verified,
.unverified {
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
}

.verified { color: #1a7f37; background: #dafbe1; }
.unverified { color: #9a6700; background: #fff8c5; }

.secondaryBtn {
  font-size: 12px;
  padding: 4px 10px;
  border: 1px solid #d0d7de;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
}

.secondaryBtn:disabled { opacity: 0.5; }
```

- [ ] **Step 5: 관리자 화면 구현** — `src/pages/AdminDashboard.jsx`

(1) `profile`을 만드는 `useMemo` 안 객체에 `emailVerified`를 추가한다.

```jsx
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
```

(2) `<AdminShell ...>` 여는 태그 바로 다음 줄(첫 자식)에 추가한다.

```jsx
      {!profile.emailVerified && section !== 'settings' && (
        <div className={styles.emailNotice} role="note">
          <span>이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요</span>
          <button type="button" className={styles.emailNoticeBtn} onClick={() => handleNavigate('settings')}>설정으로</button>
        </div>
      )}
```

`styles`는 이미 `./AdminDashboard.module.css`에서 가져오고 있다(14행).

(3) `src/pages/AdminDashboard.module.css` 끝에 추가한다.

```css
.emailNotice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 0 12px;
  padding: 10px 14px;
  border-radius: 8px;
  background: #fff8c5;
  color: #6b4f00;
  font-size: 13px;
}

.emailNoticeBtn {
  flex-shrink: 0;
  padding: 4px 10px;
  border: 1px solid #d4a72c;
  border-radius: 6px;
  background: #fff;
  font-size: 12px;
  cursor: pointer;
}
```

- [ ] **Step 6: 통과 확인**

Run: `npx vitest run src/pages/AdminSettings.test.jsx src/pages/AdminDashboard.test.jsx src/pages/AdminDashboard.mobile.test.jsx`
Expected: PASS

- [ ] **Step 7: 커밋**

```bash
git add src/pages/AdminSettings.jsx src/pages/AdminSettings.module.css src/pages/AdminSettings.test.jsx src/pages/AdminDashboard.jsx src/pages/AdminDashboard.module.css src/pages/AdminDashboard.test.jsx
git commit -m "feat: show email verification status in admin settings and dashboard"
```

---

### Task 12: 전체 확인

**Files:** 없음 (확인만)

- [ ] **Step 1: 전체 테스트**

Run: `npx vitest run`
Expected: PASS. 실패가 있으면 이번 변경과 관련 있는지 확인한다. 작업 트리의 무관한 수정 파일 때문에 실패하는 테스트는 고치지 않고 보고한다.

- [ ] **Step 2: 빌드**

Run: `npm run build`
Expected: 오류 없이 끝남

- [ ] **Step 3: 개발 서버 메일 흐름 수동 확인 (선택)**

로컬 Supabase 설정이 있으면 `npm run dev`로 띄우고, 설정 화면에서 "인증 메일 보내기"를 눌렀을 때 서버 콘솔에 `[mail] to=…`와 `http://localhost:5173/verify-email?token=…` 링크가 찍히는지 본다. 설정이 없으면 건너뛰고 그렇게 보고한다.

- [ ] **Step 4: 배포 안내 전달**

사용자에게 설계 문서 7장의 배포 순서를 알린다.
1. Resend 가입, 발신 도메인 등록, DNS(SPF·DKIM) 추가와 인증 확인
2. Supabase SQL 편집기에서 `supabase/migrations/2026-12-14-email-tokens.sql` 실행
3. Railway에 `RESEND_API_KEY`, `MAIL_FROM`, `APP_ORIGIN` 입력
4. 그 다음 배포 (순서가 바뀌면 서버가 시작하지 않음)
5. 배포 후: 인증 메일 → 인증됨 표시, 재설정 → 새 비밀번호 로그인, 이메일 변경 → 이전 주소 알림
6. 공지: 기존 교사는 이메일 등록·인증, 아이디만 있는 계정은 스스로 재설정 불가
