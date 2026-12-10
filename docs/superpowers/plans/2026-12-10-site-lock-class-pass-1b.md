# 보안 강화 1-B단계 (사이트 잠금 + 학생 QR 입장권) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 로그인하지 않은 사람이 게임 방·수업 API와 소켓을 쓰지 못하게 서버에서 막고, 학생은 교사가 보여 주는 수업 QR로 받은 당일 입장권으로 그 수업의 게임만 쓰게 한다.

**Architecture:** 입장권은 `수업id.만료.HMAC` 서명 토큰(DB 저장 없음)이고 HttpOnly 쿠키 `mv_class_pass`로 유지한다. `/api` 앞의 정책 미들웨어가 경로 표로 등급(공개 / 학생 또는 회원 / 교사 / 기본 회원)을 판정하고, 수업 범위는 라우트와 소켓 이벤트가 공통 함수 `canUseClass`로 확인한다. 화면은 `RouteGate`로 이동만 처리한다.

**Tech Stack:** Node 20, Express 5, Socket.io 4, React 18, react-router-dom 7, vitest, Testing Library

**Spec:** `docs/superpowers/specs/2026-12-10-site-lock-class-pass-1b-design.md`

**설계 대비 조정 (마지막 Task에서 spec에도 적는다):**
1. 시너지 결과는 화면이 두 사람 이름(`my_name`, `citizen_name`)을 보여 주므로 이름은 남기고 답변 등 나머지 열을 뺀다. 퀴즈 결과는 아이 이름·성별·나이를 뺀다.
2. 팀 QR(`/api/rooms/:code/join-link`)은 요청자의 토큰을 재사용하지 않고 항상 새로 서명한다(만료는 같은 날 자정이라 결과가 같다).
3. 소켓 신원은 연결할 때 쿠키로 정해지므로, 화면은 로그인·로그아웃·입장권 발급 직후 공유 소켓을 다시 연결한다(`reconnectSharedSocket`).
4. `character-preview`는 클라이언트가 보낸 방 코드로 방송하므로, 요청 소켓이 그 방에 들어가 있을 때만 처리한다.
5. 대회 실명 확인 요청 제한은 성공 요청도 센다(`createLimiter`에 `skipSuccessful` 옵션 추가).

**주의:**
- 작업 트리에 이 작업과 무관한 수정 파일(`src/components/BadgePicker.jsx` 등, `.omc/`)이 있다. 각 Task에 적힌 파일만 `git add` 한다.
- 커밋 메시지 끝에 빈 줄과 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙인다.
- 서버를 실제 DB에 붙여 띄우지 않는다.

---

## 파일 구조

| 파일 | 상태 | 역할 |
| --- | --- | --- |
| `server/auth/cookies.js` (+test) | 수정 | 범용 `parseCookie`/`readCookie`, 입장권 쿠키 쓰기·지우기 |
| `server/auth/classPass.js` (+test) | 새로 | 토큰 서명·검증, 한국 시간 자정, 비밀키 확인 |
| `server/auth/accessPolicy.js` (+test) | 새로 | 정책 표, `createAccessGate`, `createClassPassLoader`, `canUseClass`, `canWatchClass` |
| `server/auth/classPassRoutes.js` (+test) | 새로 | `/api/class-pass` 라우터, `buildJoinUrl` |
| `server/auth/socketAuth.js` (+test) | 새로 | `io.use` 신원 확인 |
| `server/security.js` (+test) | 수정 | `createLimiter`의 `skipSuccessful` 옵션 |
| `server/quiz.js`, `server/synergy.js` (+tests) | 수정 | 결과 조회 열 제한 |
| `server/index.js` | 수정 | 연결, 방 라우트 범위 확인, `join-link`, 소켓 이벤트 확인, `/qr` 제거 |
| `src/hooks/useSocket.js` (+test) | 수정 | `reconnectSharedSocket` |
| `src/auth/AuthProvider.jsx` (+test) | 수정 | 로그인·로그아웃 후 소켓 재연결 |
| `src/auth/ClassPassProvider.jsx` (+test) | 새로 | 입장권 상태, `redeem`, `TestClassPassProvider` |
| `src/auth/RouteGate.jsx` (+test) | 새로 | `RouteGate`, `JoinGate`, `JoinRequired` |
| `src/auth/RouteGate.module.css` | 새로 | 안내 화면 보조 스타일 |
| `src/main.jsx`, `src/App.jsx`, `src/App.test.jsx` | 수정 | 공급자·화면 잠금 연결 |
| `src/components/admin/ClassQRModal.jsx` (+test) | 수정 | 서버 서명 주소 사용 |
| `src/components/QRCodeImage.jsx` (+test) | 수정 | 팀 코드면 `join-link` 사용 |

---

### Task 1: 쿠키 도우미 일반화와 입장권 토큰

**Files:** Modify `server/auth/cookies.js`, `server/auth/cookies.test.js`; Create `server/auth/classPass.js`, `server/auth/classPass.test.js`

- [ ] **Step 1: 쿠키 테스트 추가** — `server/auth/cookies.test.js`의 import를 다음으로 바꾸고 파일 끝에 블록을 추가한다:

```js
import {
  readSessionToken, setSessionCookie, clearSessionCookie, SESSION_COOKIE,
  parseCookie, readCookie, CLASS_PASS_COOKIE, setClassPassCookie,
} from './cookies.js'
```

```js
describe('parseCookie / readCookie', () => {
  it('이름으로 값을 찾는다', () => {
    expect(parseCookie('a=1; mv_class_pass=x.y.z', CLASS_PASS_COOKIE)).toBe('x.y.z')
    expect(readCookie({ headers: { cookie: 'mv_class_pass=abc' } }, CLASS_PASS_COOKIE)).toBe('abc')
  })

  it('헤더가 없거나 이름이 없으면 null', () => {
    expect(parseCookie(undefined, 'a')).toBeNull()
    expect(parseCookie('b=1', 'a')).toBeNull()
  })
})

describe('setClassPassCookie', () => {
  it('HttpOnly·Lax·Path=/와 남은 시간을 maxAge로 건다', () => {
    const res = { cookie: vi.fn() }
    setClassPassCookie(res, 'tok', { expiresAt: new Date(10_000), secure: true, now: 4_000 })
    expect(res.cookie).toHaveBeenCalledWith(CLASS_PASS_COOKIE, 'tok', {
      httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 6_000,
    })
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/cookies.test.js`
Expected: FAIL — `parseCookie is not a function` 등

- [ ] **Step 3: `cookies.js` 수정** — `readSessionToken` 함수를 지우고 다음으로 바꾼 뒤, 파일 끝에 입장권 쿠키 함수를 추가한다:

```js
export const CLASS_PASS_COOKIE = 'mv_class_pass'

// Cookie 헤더 문자열에서 이름이 같은 값을 찾는다. 소켓 handshake에서도 쓴다.
export function parseCookie(header, name) {
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

export function readCookie(req, name) {
  return parseCookie(req.headers?.cookie, name)
}

export function readSessionToken(req) {
  return readCookie(req, SESSION_COOKIE)
}
```

```js
// 학생 입장권. 만료는 토큰과 같은 시각(발급 당일 한국 시간 자정)이다.
export function setClassPassCookie(res, token, { expiresAt, secure, now = Date.now() }) {
  res.cookie(CLASS_PASS_COOKIE, token, { ...baseOptions(secure), maxAge: Math.max(0, expiresAt.getTime() - now) })
}
```

`export const CLASS_PASS_COOKIE`는 `SESSION_COOKIE` 선언 바로 아래에 둔다.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/cookies.test.js`
Expected: PASS

- [ ] **Step 5: 실패하는 테스트 — 토큰** — `server/auth/classPass.test.js`

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { signClassPass, verifyClassPass, endOfKstDay, resolveClassPassSecret } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
// 2026-12-10 09:00 KST = 2026-12-10 00:00 UTC
const MORNING = Date.UTC(2026, 11, 10, 0, 0, 0)
// 그날 한국 시간 자정 = 2026-12-10 15:00 UTC
const MIDNIGHT = Date.UTC(2026, 11, 10, 15, 0, 0)

describe('endOfKstDay', () => {
  it('한국 시간 기준 다음 자정을 돌려준다', () => {
    expect(endOfKstDay(MORNING)).toBe(MIDNIGHT)
  })

  it('한국 시간 23:59에도 같은 날 자정', () => {
    expect(endOfKstDay(MIDNIGHT - 60_000)).toBe(MIDNIGHT)
  })

  it('한국 시간 자정 정각이면 다음 날 자정', () => {
    expect(endOfKstDay(MIDNIGHT)).toBe(MIDNIGHT + 86_400_000)
  })
})

describe('signClassPass / verifyClassPass', () => {
  it('서명한 토큰을 검증하면 수업 id와 만료를 돌려준다', () => {
    const { token, expiresAt } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    expect(expiresAt.getTime()).toBe(MIDNIGHT)
    expect(verifyClassPass(token, { secret: SECRET, now: MORNING })).toEqual({ classId: 'class-1', expiresAt: new Date(MIDNIGHT) })
  })

  it('만료 시각이 지나면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    expect(verifyClassPass(token, { secret: SECRET, now: MIDNIGHT })).toBeNull()
  })

  it('수업 id를 바꾸면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    const [, exp, sig] = token.split('.')
    expect(verifyClassPass(`class-2.${exp}.${sig}`, { secret: SECRET, now: MORNING })).toBeNull()
  })

  it('만료를 늘리면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    const [id, exp, sig] = token.split('.')
    expect(verifyClassPass(`${id}.${Number(exp) + 86400}.${sig}`, { secret: SECRET, now: MORNING })).toBeNull()
  })

  it('다른 비밀키로 서명했으면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: 'other-secret-other-secret-other-12', now: MORNING })
    expect(verifyClassPass(token, { secret: SECRET, now: MORNING })).toBeNull()
  })

  it.each([undefined, '', 'abc', 'a.b', 'a.notnum.sig', 'a.1.sig.extra', 'x'.repeat(400)])('형식이 틀리면 null: %s', value => {
    expect(verifyClassPass(value, { secret: SECRET, now: MORNING })).toBeNull()
  })
})

describe('resolveClassPassSecret', () => {
  it('32자 이상이면 그 값을 쓴다', () => {
    expect(resolveClassPassSecret({ CLASS_PASS_SECRET: ` ${SECRET} ` })).toBe(SECRET)
  })

  it('운영에서 없거나 짧으면 예외', () => {
    expect(() => resolveClassPassSecret({ NODE_ENV: 'production' })).toThrow('CLASS_PASS_SECRET')
    expect(() => resolveClassPassSecret({ NODE_ENV: 'production', CLASS_PASS_SECRET: 'short' })).toThrow('CLASS_PASS_SECRET')
  })

  it('개발에서는 고정 개발값을 쓴다', () => {
    expect(resolveClassPassSecret({}).length).toBeGreaterThanOrEqual(32)
  })
})
```

- [ ] **Step 6: 실패 확인**

Run: `npx vitest run server/auth/classPass.test.js`
Expected: FAIL — `Failed to resolve import "./classPass.js"`

- [ ] **Step 7: 구현** — `server/auth/classPass.js`

```js
// 학생 입장권: "<classId>.<만료 unix초>.<HMAC-SHA256 base64url>". DB에 저장하지 않는다.
// 만료는 발급 시각이 속한 날의 한국 시간 자정이다. 무효화가 필요하면 CLASS_PASS_SECRET을 바꾼다.
import crypto from 'node:crypto'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_SECRET_LENGTH = 32
const MAX_TOKEN_LENGTH = 300
const DEV_SECRET = 'dev-class-pass-secret-not-for-production'

export function resolveClassPassSecret(env = process.env) {
  const secret = (env.CLASS_PASS_SECRET ?? '').trim()
  if (secret.length >= MIN_SECRET_LENGTH) return secret
  if (env.NODE_ENV === 'production') {
    throw new Error(`CLASS_PASS_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters in production`)
  }
  return DEV_SECRET
}

export function endOfKstDay(nowMs) {
  const kstMs = nowMs + KST_OFFSET_MS
  return (Math.floor(kstMs / DAY_MS) + 1) * DAY_MS - KST_OFFSET_MS
}

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url')
}

export function signClassPass({ classId, secret, now = Date.now() }) {
  const exp = Math.floor(endOfKstDay(now) / 1000)
  const payload = `${classId}.${exp}`
  return { token: `${payload}.${sign(secret, payload)}`, expiresAt: new Date(exp * 1000) }
}

export function verifyClassPass(token, { secret, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [classId, expStr, signature] = parts
  if (!classId || !/^\d+$/.test(expStr)) return null
  const expected = Buffer.from(sign(secret, `${classId}.${expStr}`))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null
  const expiresAtMs = Number(expStr) * 1000
  if (expiresAtMs <= now) return null
  return { classId, expiresAt: new Date(expiresAtMs) }
}
```

- [ ] **Step 8: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS (기존 auth 테스트 포함)

- [ ] **Step 9: Commit**

```bash
git add server/auth/cookies.js server/auth/cookies.test.js server/auth/classPass.js server/auth/classPass.test.js
git commit -m "feat: add signed class pass tokens and cookie helpers"
```

---

### Task 2: 접근 정책 미들웨어와 수업 범위 함수

**Files:** Create `server/auth/accessPolicy.js`, `server/auth/accessPolicy.test.js`; Modify `server/security.js`, `server/security.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/accessPolicy.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import {
  accessLevelFor, createAccessGate, createClassPassLoader, canUseClass, canWatchClass,
} from './accessPolicy.js'
import { signClassPass } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
const NOW = Date.UTC(2026, 11, 10, 0, 0, 0)
const PASS = { classId: 'c1', expiresAt: new Date(NOW + 60_000) }
const MEMBER = { id: 'p1', role: 'member' }
const TEACHER = { id: 't1', role: 'teacher' }

function mockRes() {
  return {
    statusCode: null, body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}

function run(gate, { method = 'GET', path, user = null, classPass = null }) {
  const req = { method, baseUrl: '/api', path: path.replace(/^\/api/, ''), user, classPass }
  const res = mockRes()
  const next = vi.fn()
  gate(req, res, next)
  return { res, next }
}

describe('accessLevelFor', () => {
  it.each([
    ['POST', '/api/auth/login', 'public'],
    ['GET', '/api/auth/me', 'public'],
    ['POST', '/api/class-pass', 'public'],
    ['GET', '/api/class-pass/me', 'public'],
    ['GET', '/api/rooms/health', 'public'],
    ['GET', '/api/quiz/results/abc', 'public'],
    ['POST', '/api/synergy/results', 'public'],
    ['GET', '/api/synergy/thumbnail/FTSN/FASE.jpg', 'public'],
    ['POST', '/api/survey/events', 'public'],
    ['GET', '/api/results/s1', 'public'],
    ['GET', '/api/rankings', 'public'],
    ['GET', '/api/official-rankings', 'public'],
    ['POST', '/api/rooms', 'classOrMember'],
    ['GET', '/api/rooms', 'classOrMember'],
    ['GET', '/api/rooms/AB12CD', 'classOrMember'],
    ['GET', '/api/rooms/AB12CD/kind', 'classOrMember'],
    ['POST', '/api/rooms/AB12CD/submit', 'classOrMember'],
    ['GET', '/api/rooms/AB12CD/join-link', 'classOrMember'],
    ['GET', '/api/classes/c1/kind', 'classOrMember'],
    ['POST', '/api/contests/c1/players/resolve', 'classOrMember'],
    ['GET', '/api/admin/classes', 'teacher'],
    ['DELETE', '/api/admin/users/u1', 'teacher'],
    ['GET', '/api/something-new', 'member'],
    ['DELETE', '/api/rooms/AB12CD', 'member'],
    ['GET', '/api/results/s1/extra', 'member'],
  ])('%s %s → %s', (method, path, level) => {
    expect(accessLevelFor(method, path)).toBe(level)
  })
})

describe('createAccessGate', () => {
  const gate = createAccessGate()

  it('공개 경로는 누구나 통과', () => {
    expect(run(gate, { path: '/api/rankings' }).next).toHaveBeenCalled()
  })

  it('classOrMember: 신원이 없으면 401, 입장권이나 회원이면 통과', () => {
    expect(run(gate, { path: '/api/rooms/AB12CD' }).res.statusCode).toBe(401)
    expect(run(gate, { path: '/api/rooms/AB12CD', classPass: PASS }).next).toHaveBeenCalled()
    expect(run(gate, { path: '/api/rooms/AB12CD', user: MEMBER }).next).toHaveBeenCalled()
  })

  it('표에 없는 경로는 회원만 (입장권만으로는 401)', () => {
    expect(run(gate, { path: '/api/new', classPass: PASS }).res.statusCode).toBe(401)
    expect(run(gate, { path: '/api/new', user: MEMBER }).next).toHaveBeenCalled()
  })

  it('teacher: 비로그인 401, member 403, teacher 통과', () => {
    expect(run(gate, { path: '/api/admin/classes' }).res.statusCode).toBe(401)
    const forbidden = run(gate, { path: '/api/admin/classes', user: MEMBER }).res
    expect(forbidden.statusCode).toBe(403)
    expect(forbidden.body.code).toBe('FORBIDDEN')
    expect(run(gate, { path: '/api/admin/classes', user: TEACHER }).next).toHaveBeenCalled()
  })

  it('401 응답은 AUTH_REQUIRED 코드', () => {
    expect(run(gate, { path: '/api/new' }).res.body.code).toBe('AUTH_REQUIRED')
  })
})

describe('createClassPassLoader', () => {
  it('유효한 쿠키면 req.classPass를 채운다', () => {
    const { token } = signClassPass({ classId: 'c1', secret: SECRET, now: NOW })
    const loader = createClassPassLoader({ secret: SECRET, now: () => NOW })
    const req = { headers: { cookie: `mv_class_pass=${token}` } }
    const next = vi.fn()
    loader(req, {}, next)
    expect(req.classPass.classId).toBe('c1')
    expect(next).toHaveBeenCalled()
  })

  it('없거나 위조면 null', () => {
    const loader = createClassPassLoader({ secret: SECRET, now: () => NOW })
    const req = { headers: { cookie: 'mv_class_pass=c1.9999999999.bad' } }
    loader(req, {}, vi.fn())
    expect(req.classPass).toBeNull()
  })
})

describe('canUseClass', () => {
  it('회원이면 어떤 수업이든 true, classId가 null이어도 true', () => {
    expect(canUseClass({ user: MEMBER }, 'c9', NOW)).toBe(true)
    expect(canUseClass({ user: MEMBER }, null, NOW)).toBe(true)
  })

  it('입장권은 같은 수업만, 만료 전에만', () => {
    expect(canUseClass({ classPass: PASS }, 'c1', NOW)).toBe(true)
    expect(canUseClass({ classPass: PASS }, 'c2', NOW)).toBe(false)
    expect(canUseClass({ classPass: PASS }, 'c1', NOW + 60_000)).toBe(false)
  })

  it('입장권만으로는 수업 없는 방(null)을 쓸 수 없다', () => {
    expect(canUseClass({ classPass: PASS }, null, NOW)).toBe(false)
    expect(canUseClass({}, 'c1', NOW)).toBe(false)
  })
})

describe('canWatchClass', () => {
  it('교사 이상 또는 같은 수업 입장권', () => {
    expect(canWatchClass({ user: TEACHER }, 'c9', NOW)).toBe(true)
    expect(canWatchClass({ user: MEMBER }, 'c9', NOW)).toBe(false)
    expect(canWatchClass({ classPass: PASS }, 'c1', NOW)).toBe(true)
    expect(canWatchClass({ classPass: PASS }, 'c2', NOW)).toBe(false)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/accessPolicy.test.js`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `server/auth/accessPolicy.js`

```js
// /api 접근 정책. 위에서부터 처음 맞는 줄의 등급을 쓰고, 표에 없는 API는 회원 전용(기본 거부)이다.
// 수업 범위(이 입장권이 이 수업의 것인가)는 라우트·소켓이 canUseClass로 따로 확인한다.
import { roleAtLeast } from './users.js'
import { readCookie, CLASS_PASS_COOKIE } from './cookies.js'
import { verifyClassPass } from './classPass.js'

const ANY = '*'

const POLICY = [
  // 공개
  [ANY, /^\/api\/auth(\/|$)/, 'public'],
  [ANY, /^\/api\/class-pass(\/me)?$/, 'public'],
  ['GET', /^\/api\/rooms\/health$/, 'public'],
  [ANY, /^\/api\/quiz(\/|$)/, 'public'],
  [ANY, /^\/api\/synergy(\/|$)/, 'public'],
  ['POST', /^\/api\/survey\/events$/, 'public'],
  ['GET', /^\/api\/results\/[^/]+$/, 'public'],
  ['GET', /^\/api\/rankings$/, 'public'],
  ['GET', /^\/api\/official-rankings$/, 'public'],
  // 학생(입장권) 또는 회원
  ['POST', /^\/api\/rooms$/, 'classOrMember'],
  ['GET', /^\/api\/rooms$/, 'classOrMember'],
  ['GET', /^\/api\/rooms\/[^/]+$/, 'classOrMember'],
  ['GET', /^\/api\/rooms\/[^/]+\/kind$/, 'classOrMember'],
  ['POST', /^\/api\/rooms\/[^/]+\/submit$/, 'classOrMember'],
  ['GET', /^\/api\/rooms\/[^/]+\/join-link$/, 'classOrMember'],
  ['GET', /^\/api\/classes\/[^/]+\/kind$/, 'classOrMember'],
  ['POST', /^\/api\/contests\/[^/]+\/players\/resolve$/, 'classOrMember'],
  // 교사 (세부 권한은 기존 라우트가 확인)
  [ANY, /^\/api\/admin(\/|$)/, 'teacher'],
]

export function accessLevelFor(method, path) {
  for (const [m, pattern, level] of POLICY) {
    if ((m === ANY || m === method) && pattern.test(path)) return level
  }
  return 'member'
}

function unauthorized(res) {
  return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
}

function forbidden(res) {
  return res.status(403).json({ error: '권한이 없습니다', code: 'FORBIDDEN' })
}

export function createAccessGate() {
  return (req, res, next) => {
    const level = accessLevelFor(req.method, `${req.baseUrl}${req.path}`)
    if (level === 'public') return next()
    if (level === 'classOrMember') return req.user || req.classPass ? next() : unauthorized(res)
    if (!req.user) return unauthorized(res)
    if (level === 'teacher' && !roleAtLeast(req.user.role, 'teacher')) return forbidden(res)
    next()
  }
}

export function createClassPassLoader({ secret, now = () => Date.now() }) {
  return (req, _res, next) => {
    const token = readCookie(req, CLASS_PASS_COOKIE)
    req.classPass = token ? verifyClassPass(token, { secret, now: now() }) : null
    next()
  }
}

function passCovers(classPass, classId, now) {
  return Boolean(classPass && classId != null && classPass.classId === classId && classPass.expiresAt.getTime() > now)
}

// identity: req 또는 socket.data ({ user, classPass })
export function canUseClass(identity, classId, now = Date.now()) {
  if (identity?.user) return true
  return passCovers(identity?.classPass, classId, now)
}

export function canWatchClass(identity, classId, now = Date.now()) {
  if (identity?.user && roleAtLeast(identity.user.role, 'teacher')) return true
  return passCovers(identity?.classPass, classId, now)
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/accessPolicy.test.js`
Expected: PASS

- [ ] **Step 5: 제한기 옵션 테스트** — `server/security.test.js`의 `createLimiter` 관련 describe 블록 안(없으면 파일 끝에 새 describe)에 추가한다:

```js
  it('skipSuccessful: false면 성공 요청도 센다', async () => {
    const express = (await import('express')).default
    const { once } = await import('node:events')
    const app = express()
    app.get('/x', createLimiter({ key: 'ip', limit: 2, skipSuccessful: false }), (_req, res) => res.json({ ok: true }))
    const server = app.listen(0)
    await once(server, 'listening')
    const url = `http://127.0.0.1:${server.address().port}/x`
    const statuses = []
    for (let i = 0; i < 3; i++) statuses.push((await fetch(url)).status)
    server.close()
    expect(statuses).toEqual([200, 200, 429])
  })
```

(`createLimiter`가 이미 import되어 있지 않으면 import 줄에 추가한다.)

- [ ] **Step 6: 실패 확인**

Run: `npx vitest run server/security.test.js`
Expected: FAIL — `[200, 200, 200]`

- [ ] **Step 7: 구현** — `server/security.js`의 `createLimiter` 시그니처와 옵션을 바꾼다:

```js
export function createLimiter({ key = 'ip', limit = DEFAULT_LIMIT, message = TOO_MANY, skipSuccessful = true } = {}) {
  return rateLimit({
    windowMs: LIMIT_WINDOW_MS,
    limit,
    skipSuccessfulRequests: skipSuccessful,
```

(나머지는 그대로.) 함수 위 주석에 `skipSuccessful: false면 성공 요청도 센다(조회 남용 방지용)` 한 줄을 추가한다.

- [ ] **Step 8: 통과 확인**

Run: `npx vitest run server/security.test.js server/auth`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add server/auth/accessPolicy.js server/auth/accessPolicy.test.js server/security.js server/security.test.js
git commit -m "feat: add api access policy gate and class scope checks"
```

---

### Task 3: `/api/class-pass` 라우터

**Files:** Create `server/auth/classPassRoutes.js`, `server/auth/classPassRoutes.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/classPassRoutes.test.js`

```js
// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import express from 'express'
import { once } from 'node:events'
import { createClassPassRouter, buildJoinUrl } from './classPassRoutes.js'
import { createClassPassLoader } from './accessPolicy.js'
import { signClassPass } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
let server

afterEach(() => server?.close())

async function start() {
  const app = express()
  app.use(express.json())
  app.use('/api', createClassPassLoader({ secret: SECRET }))
  app.use('/api/class-pass', createClassPassRouter({ secret: SECRET, secureCookies: false }))
  server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  return async (method, path, { body, cookie } = {}) => {
    const headers = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (cookie) headers.Cookie = cookie
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    const setCookie = res.headers.getSetCookie().find(c => c.startsWith('mv_class_pass=')) ?? null
    return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : null, setCookie }
  }
}

describe('POST /api/class-pass', () => {
  it('유효한 토큰이면 HttpOnly 쿠키를 걸고 수업 id를 돌려준다', async () => {
    const request = await start()
    const { token } = signClassPass({ classId: 'c1', secret: SECRET })
    const res = await request('POST', '/api/class-pass', { body: { token } })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ classId: 'c1', expiresAt: expect.any(String) })
    expect(res.setCookie).toMatch(/HttpOnly/i)
    expect(res.setCookie).toMatch(/SameSite=Lax/i)
  })

  it('무효 토큰이면 400 INVALID_PASS, 쿠키 없음', async () => {
    const request = await start()
    const res = await request('POST', '/api/class-pass', { body: { token: 'c1.1.bad' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_PASS')
    expect(res.setCookie).toBeNull()
  })
})

describe('GET /api/class-pass/me', () => {
  it('쿠키가 있으면 수업 id, 없으면 401', async () => {
    const request = await start()
    const { token } = signClassPass({ classId: 'c1', secret: SECRET })
    expect((await request('GET', '/api/class-pass/me', { cookie: `mv_class_pass=${token}` })).body.classId).toBe('c1')
    expect((await request('GET', '/api/class-pass/me')).status).toBe(401)
  })
})

describe('buildJoinUrl', () => {
  it('요청 프로토콜·호스트로 /join 주소를 만든다', () => {
    const req = { protocol: 'https', get: name => (name === 'host' ? 'mv.example.com' : undefined) }
    expect(buildJoinUrl(req, { classId: 'c1', t: 'a.b.c' })).toBe('https://mv.example.com/join?classId=c1&t=a.b.c')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/classPassRoutes.test.js`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `server/auth/classPassRoutes.js`

```js
// /api/class-pass: QR의 토큰을 학생 입장권 쿠키로 바꾸고, 현재 입장권을 알려 준다.
import express from 'express'
import { verifyClassPass } from './classPass.js'
import { setClassPassCookie } from './cookies.js'

export function buildJoinUrl(req, params) {
  return `${req.protocol}://${req.get('host')}/join?${new URLSearchParams(params)}`
}

export function createClassPassRouter({ secret, secureCookies, now = () => Date.now() }) {
  const router = express.Router()

  router.post('/', (req, res) => {
    const pass = verifyClassPass(req.body?.token, { secret, now: now() })
    if (!pass) {
      return res.status(400).json({ error: 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요', code: 'INVALID_PASS' })
    }
    setClassPassCookie(res, req.body.token, { expiresAt: pass.expiresAt, secure: secureCookies, now: now() })
    res.json({ classId: pass.classId, expiresAt: pass.expiresAt.toISOString() })
  })

  router.get('/me', (req, res) => {
    if (!req.classPass) return res.status(401).json({ error: '입장권이 없습니다', code: 'AUTH_REQUIRED' })
    res.json({ classId: req.classPass.classId, expiresAt: req.classPass.expiresAt.toISOString() })
  })

  return router
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/classPassRoutes.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/auth/classPassRoutes.js server/auth/classPassRoutes.test.js
git commit -m "feat: add class pass redeem and status routes"
```

---

### Task 4: 소켓 신원 확인

**Files:** Create `server/auth/socketAuth.js`, `server/auth/socketAuth.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/socketAuth.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createSocketAuth } from './socketAuth.js'
import { signClassPass } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
const TEACHER = { id: 't1', role: 'teacher' }

function fakeSocket(cookie) {
  return { handshake: { headers: cookie ? { cookie } : {} }, data: {} }
}

describe('createSocketAuth', () => {
  it('세션 쿠키와 입장권 쿠키로 socket.data를 채우고 연결을 허용한다', async () => {
    const sessions = { getSessionUser: vi.fn(async t => (t === 'sess' ? TEACHER : null)) }
    const { token } = signClassPass({ classId: 'c1', secret: SECRET })
    const socket = fakeSocket(`mv_session=sess; mv_class_pass=${token}`)
    const next = vi.fn()
    await createSocketAuth({ sessions, secret: SECRET })(socket, next)
    expect(socket.data.user).toEqual(TEACHER)
    expect(socket.data.classPass.classId).toBe('c1')
    expect(next).toHaveBeenCalledWith()
  })

  it('쿠키가 없어도 연결은 허용하고 신원은 null', async () => {
    const sessions = { getSessionUser: vi.fn() }
    const socket = fakeSocket(null)
    const next = vi.fn()
    await createSocketAuth({ sessions, secret: SECRET })(socket, next)
    expect(socket.data).toEqual({ user: null, classPass: null })
    expect(sessions.getSessionUser).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith()
  })

  it('세션 조회가 실패해도 연결은 허용한다', async () => {
    const sessions = { getSessionUser: vi.fn(async () => { throw new Error('db') }) }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const socket = fakeSocket('mv_session=sess')
    const next = vi.fn()
    await createSocketAuth({ sessions, secret: SECRET })(socket, next)
    expect(socket.data.user).toBeNull()
    expect(next).toHaveBeenCalledWith()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/socketAuth.test.js`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `server/auth/socketAuth.js`

```js
// 소켓 연결 때 쿠키로 신원(회원·입장권)을 정해 socket.data에 둔다. 연결 자체는 막지 않는다
// (퀴즈처럼 비로그인 화면도 앱 전체에서 소켓을 연다). 실제 차단은 이벤트마다 canUseClass/canWatchClass로 한다.
// 신원은 연결 시점 기준이라, 화면이 로그인·로그아웃·입장권 발급 후 소켓을 다시 연결한다.
import { parseCookie, SESSION_COOKIE, CLASS_PASS_COOKIE } from './cookies.js'
import { verifyClassPass } from './classPass.js'

export function createSocketAuth({ sessions, secret, now = () => Date.now() }) {
  return async (socket, next) => {
    const header = socket.handshake?.headers?.cookie
    socket.data.user = null
    socket.data.classPass = null
    const sessionToken = parseCookie(header, SESSION_COOKIE)
    if (sessionToken) {
      try {
        socket.data.user = await sessions.getSessionUser(sessionToken)
      } catch (err) {
        console.error('socket session lookup error:', err)
      }
    }
    const passToken = parseCookie(header, CLASS_PASS_COOKIE)
    if (passToken) socket.data.classPass = verifyClassPass(passToken, { secret, now: now() })
    next()
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/socketAuth.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/auth/socketAuth.js server/auth/socketAuth.test.js
git commit -m "feat: resolve socket identity from session and class pass cookies"
```

---

### Task 5: 퀴즈·시너지 결과 응답 열 제한

**Files:** Modify `server/quiz.js`, `server/quiz.test.js`, `server/synergy.js`, `server/synergy.test.js`

- [ ] **Step 1: 테스트 추가** — `server/quiz.test.js`의 `describe('getQuizResult', ...)` 안에 추가:

```js
  it('결과 화면에 필요한 열만 조회한다 (아이 이름·성별·나이 제외)', async () => {
    const builder = makeQueryBuilder({ data: { id: 'r1' }, error: null })
    mockFrom.mockReturnValue(builder)
    await getQuizResult('r1')
    expect(builder.select).toHaveBeenCalledWith('id, result_group, axis_today_tomorrow, axis_safety_adventure')
  })
```

`server/synergy.test.js`의 `describe('getSynergyResult', ...)` 안에 추가:

```js
  it('결과 화면에 필요한 열만 조회한다 (답변 제외)', async () => {
    const builder = makeQueryBuilder({ data: { id: 'synergy-1' }, error: null })
    mockFrom.mockReturnValue(builder)
    await getSynergyResult('synergy-1')
    expect(builder.select).toHaveBeenCalledWith('id, my_name, citizen_name, my_type, citizen_type')
  })
```

(`describe('getQuizResult'`가 없으면 파일 끝에 같은 이름으로 만든다.)

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/quiz.test.js server/synergy.test.js`
Expected: FAIL — `select`가 `'*'`로 호출됨

- [ ] **Step 3: 구현**
  - `server/quiz.js` `getQuizResult`: `.select('*')` → `.select('id, result_group, axis_today_tomorrow, axis_safety_adventure')`, 함수 위에 `// 공유 링크로 누구나 여는 결과라 아이 이름·성별·나이는 내보내지 않는다.` 주석.
  - `server/synergy.js` `getSynergyResult`: `.select('*')` → `.select('id, my_name, citizen_name, my_type, citizen_type')`, 함수 위에 `// 결과 화면이 두 이름을 보여 주므로 이름은 남기고 답변은 내보내지 않는다.` 주석.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/quiz.test.js server/synergy.test.js`
Expected: PASS

- [ ] **Step 5: 화면 확인**

Run: `git grep -n "result\.\|result?\." -- src/pages/QuizResult.jsx src/pages/SynergyResult.jsx`
Expected: 쓰는 필드가 `result_group`, `axis_today_tomorrow`, `axis_safety_adventure`, `my_name`, `citizen_name`, `my_type`, `citizen_type`뿐이다. 다른 필드가 나오면 select 목록에 추가하고 보고한다.

- [ ] **Step 6: Commit**

```bash
git add server/quiz.js server/quiz.test.js server/synergy.js server/synergy.test.js
git commit -m "fix: return only displayed columns from public quiz and synergy results"
```

---

### Task 6: 서버 연결

**Files:** Modify `server/index.js`

`server/index.js`는 테스트가 없는 진입점이다. 각 Step은 앞 Task에서 테스트한 함수만 연결한다. 바꾸기 전에 해당 부분을 읽는다.

- [ ] **Step 1: import** — `import { createUserAdminRouter } from './auth/userAdminRoutes.js'` 아래에 추가:

```js
import { resolveClassPassSecret, signClassPass } from './auth/classPass.js'
import { createAccessGate, createClassPassLoader, canUseClass, canWatchClass } from './auth/accessPolicy.js'
import { createClassPassRouter, buildJoinUrl } from './auth/classPassRoutes.js'
import { createSocketAuth } from './auth/socketAuth.js'
```

`import qrcode from 'qrcode'` 줄은 Step 7에서 `/qr` 라우트와 함께 지운다.

- [ ] **Step 2: 서비스와 미들웨어** — `const secureCookies = ...` 아래에 추가:

```js
// 운영에서 CLASS_PASS_SECRET이 없거나 짧으면 여기서 예외가 나 서버가 시작하지 않는다.
const classPassSecret = resolveClassPassSecret()
const FORBIDDEN_BODY = { error: '권한이 없습니다', code: 'FORBIDDEN' }
```

`app.use('/api', requireSameOrigin(allowedOrigins))` 바로 아래에 추가:

```js
app.use('/api', createClassPassLoader({ secret: classPassSecret }))
app.use('/api', createAccessGate())
app.use('/api/class-pass', createClassPassRouter({ secret: classPassSecret, secureCookies }))
```

`io`를 만든 직후(`const io = new Server(...)` 블록 아래)는 `sessions`가 아직 없으므로, `const sessions = ...` 줄 아래에 추가:

```js
io.use(createSocketAuth({ sessions, secret: classPassSecret }))
```

- [ ] **Step 3: 방 만들기·목록·수업 종류** — 각 라우트 맨 앞에 범위 확인을 넣는다.

`app.post('/api/rooms', ...)`: `const classId = req.body?.classId ?? null` 바로 아래에

```js
  if (!canUseClass(req, classId)) return res.status(403).json(FORBIDDEN_BODY)
```

`app.get('/api/classes/:classId/kind', ...)`: `try {` 앞에

```js
  if (!canUseClass(req, req.params.classId)) return res.status(403).json(FORBIDDEN_BODY)
```

`app.get('/api/rooms', ...)`: `if (!classId) return res.status(400)...` 바로 아래에

```js
  if (!canUseClass(req, classId)) return res.status(403).json(FORBIDDEN_BODY)
```

- [ ] **Step 4: 방 단위 라우트** — 방을 찾은 뒤(`if (!room) return ...404...` 다음 줄) 확인을 넣는다:
  - `app.get('/api/rooms/:code/kind', ...)`
  - `app.get('/api/rooms/:code', ...)` (404 분기는 그대로 두고, 그 아래)
  - `app.post('/api/rooms/:code/submit', ...)`

```js
  if (!canUseClass(req, room.classId)) return res.status(403).json(FORBIDDEN_BODY)
```

- [ ] **Step 5: 대회 실명 확인** — `app.post('/api/contests/:classId/players/resolve', async (req, res) => {`를 다음으로 바꾸고, 핸들러 첫 줄(`const { classId } = req.params` 다음)에 범위 확인을 넣는다:

```js
// 실명이 대회에 있는지 확인하는 데 악용되지 않게 성공 요청도 센다.
const resolveLimiter = createLimiter({ key: 'ip', limit: 30, skipSuccessful: false })
app.post('/api/contests/:classId/players/resolve', resolveLimiter, async (req, res) => {
```

```js
  if (!canUseClass(req, classId)) return res.status(403).json(FORBIDDEN_BODY)
```

- [ ] **Step 6: 입장 주소 API** — `app.get('/api/rooms/:code/qr', ...)` 라우트 전체를 다음으로 바꾼다:

```js
// 팀 QR 주소. 수업이 있는 방이면 그 수업의 당일 입장권 토큰을 붙인다.
app.get('/api/rooms/:code/join-link', (req, res) => {
  const code = req.params.code.toUpperCase()
  const room = getRoom(code)
  if (!room) return res.status(404).json({ error: 'Room not found' })
  if (!canUseClass(req, room.classId)) return res.status(403).json(FORBIDDEN_BODY)
  if (room.classId == null) return res.json({ url: buildJoinUrl(req, { code }), expiresAt: null })
  const { token, expiresAt } = signClassPass({ classId: room.classId, secret: classPassSecret })
  res.json({ url: buildJoinUrl(req, { code, t: token }), expiresAt: expiresAt.toISOString() })
})
```

`/api/admin/...` 라우트들이 모인 곳(예: `app.get('/api/admin/classes', ...)` 근처)에 추가한다. 기존 라우트가 `hasClassAccess(req.admin, id)`를 쓰는 방식을 그대로 따른다:

```js
// 교사 화면의 수업 QR 주소. 당일 한국 시간 자정까지 유효한 입장권 토큰을 붙인다.
app.get('/api/admin/classes/:classId/join-link', requireAdmin, async (req, res) => {
  const { classId } = req.params
  try {
    if (!(await hasClassAccess(req.admin, classId))) return res.status(403).json({ error: 'Forbidden' })
    const { token, expiresAt } = signClassPass({ classId, secret: classPassSecret })
    res.json({ url: buildJoinUrl(req, { classId, t: token }), expiresAt: expiresAt.toISOString() })
  } catch (err) {
    console.error('class join link error:', err)
    res.status(500).json({ error: 'Failed to create join link' })
  }
})
```

- [ ] **Step 7: `qrcode` 정리**

Run: `git grep -n "qrcode" -- server/index.js`
Expected: import 줄만 남았다. 그 줄을 지운다. (`qrcode` 패키지는 화면이 쓰므로 package.json에서 지우지 않는다.)

- [ ] **Step 8: 소켓 이벤트** — `io.on('connection', (socket) => {` 안에서:
  - `join-room`: `const target = getRoom(upper)` 바로 아래에

```js
      if (target && !canUseClass(socket.data, target.classId)) throw new Error('FORBIDDEN')
```

  - `character-preview` 핸들러 전체를 다음으로 바꾼다:

```js
  // 클라이언트가 보낸 코드로 방송하므로, 이 소켓이 실제로 들어가 있는 방일 때만 보낸다.
  socket.on('character-preview', ({ code, character } = {}) => {
    const upper = typeof code === 'string' ? code.toUpperCase() : ''
    if (!upper || !socket.rooms.has(upper)) return
    socket.to(upper).emit('character-locked', { character, socketId: socket.id })
  })
```

  - `watch-class-rooms` 핸들러를 다음으로 바꾼다:

```js
  socket.on('watch-class-rooms', ({ classId } = {}) => {
    if (classId && canWatchClass(socket.data, classId)) socket.join(`class:${classId}`)
  })
```

- [ ] **Step 9: 확인**

Run: `node --check server/index.js`
Expected: 출력 없음

Run: `git grep -n "canUseClass\|canWatchClass" -- server/index.js`
Expected: `POST /api/rooms`, `GET /api/rooms`, `classes/:classId/kind`, `rooms/:code/kind`, `rooms/:code`, `submit`, `resolve`, `join-link`, `join-room`, `watch-class-rooms` — 10곳 이상.

Run: `npx vitest run server`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add server/index.js
git commit -m "feat: lock api and socket events behind session or class pass"
```

---

### Task 7: 화면 — 소켓 재연결과 입장권 공급자

**Files:** Modify `src/hooks/useSocket.js`, `src/hooks/useSocket.test.js`, `src/auth/AuthProvider.jsx`, `src/main.jsx`; Create `src/auth/ClassPassProvider.jsx`, `src/auth/ClassPassProvider.test.jsx`

- [ ] **Step 1: 재연결 테스트** — `src/hooks/useSocket.test.js`의 import 줄을 `import useSocket, { reconnectSharedSocket } from './useSocket'`로 바꾸고, mock 소켓 객체에 `connect: vi.fn()`을 추가한 뒤 파일 끝에 추가:

```js
describe('reconnectSharedSocket', () => {
  it('공유 소켓을 끊었다가 다시 연결한다 (새 쿠키로 신원 갱신)', async () => {
    const { io } = await import('socket.io-client')
    renderHook(() => useSocket())
    const socket = io.mock.results[0].value
    reconnectSharedSocket()
    expect(socket.disconnect).toHaveBeenCalled()
    expect(socket.connect).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/hooks/useSocket.test.js`
Expected: FAIL — `reconnectSharedSocket is not a function`

- [ ] **Step 3: 구현** — `src/hooks/useSocket.js`의 `let sharedSocket = null` 아래에 추가:

```js
// 소켓 신원은 연결할 때 쿠키로 정해진다. 로그인·로그아웃·입장권 발급 뒤 새 쿠키로 다시 연결한다.
export function reconnectSharedSocket() {
  if (!sharedSocket) return
  sharedSocket.disconnect()
  sharedSocket.connect()
}
```

`src/auth/AuthProvider.jsx`: `import { reconnectSharedSocket } from '../hooks/useSocket'`를 추가하고, `login`의 `setUser(data.user)` 다음 줄과 `logout`의 `finally` 블록 `setUser(null)` 다음 줄에 `reconnectSharedSocket()`을 넣는다.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/hooks/useSocket.test.js src/auth/AuthProvider.test.jsx`
Expected: PASS

- [ ] **Step 5: 실패하는 테스트 — 입장권 공급자** — `src/auth/ClassPassProvider.test.jsx`

```jsx
import { render, screen, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClassPassProvider, useClassPass } from './ClassPassProvider'

vi.mock('../hooks/useSocket', () => ({ reconnectSharedSocket: vi.fn() }))
import { reconnectSharedSocket } from '../hooks/useSocket'

function Probe() {
  const { classPass, loading, redeem } = useClassPass()
  return (
    <div>
      <p>{loading ? 'loading' : classPass ? `pass:${classPass.classId}` : 'none'}</p>
      <button onClick={() => redeem('tok').then(r => { window.__redeem = r })}>redeem</button>
    </div>
  )
}

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn()
  window.__redeem = undefined
  reconnectSharedSocket.mockClear()
})

describe('ClassPassProvider', () => {
  it('시작할 때 /api/class-pass/me로 상태를 불러온다', async () => {
    global.fetch.mockReturnValue(json({ classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' }))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    expect(await screen.findByText('pass:c1')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith('/api/class-pass/me', { credentials: 'same-origin' })
  })

  it('401이면 입장권 없음', async () => {
    global.fetch.mockReturnValue(json({}, 401))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    expect(await screen.findByText('none')).toBeInTheDocument()
  })

  it('redeem 성공 시 상태를 바꾸고 소켓을 다시 연결한다', async () => {
    global.fetch
      .mockReturnValueOnce(json({}, 401))
      .mockReturnValueOnce(json({ classId: 'c2', expiresAt: '2026-12-10T15:00:00.000Z' }))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    await screen.findByText('none')
    await act(async () => { screen.getByText('redeem').click() })
    expect(await screen.findByText('pass:c2')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenLastCalledWith('/api/class-pass', expect.objectContaining({
      method: 'POST', credentials: 'same-origin', body: JSON.stringify({ token: 'tok' }),
    }))
    expect(reconnectSharedSocket).toHaveBeenCalled()
    expect(window.__redeem.ok).toBe(true)
  })

  it('redeem 실패 시 서버 문구를 돌려준다', async () => {
    global.fetch
      .mockReturnValueOnce(json({}, 401))
      .mockReturnValueOnce(json({ error: 'QR이 만료되었어요', code: 'INVALID_PASS' }, 400))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    await screen.findByText('none')
    await act(async () => { screen.getByText('redeem').click() })
    await waitFor(() => expect(window.__redeem).toEqual({ ok: false, error: 'QR이 만료되었어요' }))
  })

  it('공급자 밖에서는 입장권 없음·로딩 끝 기본값을 쓴다', () => {
    render(<Probe />)
    expect(screen.getByText('none')).toBeInTheDocument()
  })
})
```

- [ ] **Step 6: 실패 확인**

Run: `npx vitest run src/auth/ClassPassProvider.test.jsx`
Expected: FAIL — import 실패

- [ ] **Step 7: 구현** — `src/auth/ClassPassProvider.jsx`

```jsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { reconnectSharedSocket } from '../hooks/useSocket'

// 학생 입장권(HttpOnly 쿠키 mv_class_pass)의 상태. 화면은 /api/class-pass/me로 알아 온다.
const EXPIRED_MESSAGE = 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요'

const DEFAULT_VALUE = {
  classPass: null,
  loading: false,
  refresh: async () => {},
  redeem: async () => ({ ok: false, error: EXPIRED_MESSAGE }),
}

const ClassPassContext = createContext(DEFAULT_VALUE)

export function ClassPassProvider({ children }) {
  const [classPass, setClassPass] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/class-pass/me', { credentials: 'same-origin' })
      setClassPass(res.ok ? await res.json() : null)
    } catch {
      // 네트워크 오류면 지금 상태를 유지한다.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const redeem = useCallback(async token => {
    try {
      const res = await fetch('/api/class-pass', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) return { ok: false, error: data?.error ?? EXPIRED_MESSAGE }
      setClassPass(data)
      reconnectSharedSocket()
      return { ok: true, classPass: data }
    } catch {
      return { ok: false, error: '서버에 연결하지 못했습니다' }
    }
  }, [])

  const value = useMemo(() => ({ classPass, loading, refresh, redeem }), [classPass, loading, refresh, redeem])
  return <ClassPassContext.Provider value={value}>{children}</ClassPassContext.Provider>
}

export function useClassPass() {
  return useContext(ClassPassContext)
}

// 테스트에서 입장권 상태를 직접 정할 때 쓴다.
export function TestClassPassProvider({ classPass = null, loading = false, children, ...overrides }) {
  const value = { ...DEFAULT_VALUE, classPass, loading, ...overrides }
  return <ClassPassContext.Provider value={value}>{children}</ClassPassContext.Provider>
}
```

`src/main.jsx`: `import { ClassPassProvider } from './auth/ClassPassProvider'`를 추가하고 `<AuthProvider>` 안쪽, `<SocketProvider>` 바깥을 `<ClassPassProvider>`로 감싼다:

```jsx
    <AuthProvider>
      <ClassPassProvider>
        <SocketProvider>
          <App />
        </SocketProvider>
      </ClassPassProvider>
    </AuthProvider>
```

- [ ] **Step 8: 통과 확인**

Run: `npx vitest run src/auth src/hooks`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/hooks/useSocket.js src/hooks/useSocket.test.js src/auth/AuthProvider.jsx src/auth/ClassPassProvider.jsx src/auth/ClassPassProvider.test.jsx src/main.jsx
git commit -m "feat: add class pass provider and reconnect socket on identity change"
```

---

### Task 8: 화면 잠금 (`RouteGate`, `JoinGate`)

**Files:** Create `src/auth/RouteGate.jsx`, `src/auth/RouteGate.module.css`, `src/auth/RouteGate.test.jsx`; Modify `src/App.jsx`, `src/App.test.jsx`

- [ ] **Step 1: 실패하는 테스트** — `src/auth/RouteGate.test.jsx`

```jsx
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import RouteGate, { JoinGate } from './RouteGate'
import { TestAuthProvider } from './AuthProvider'
import { TestClassPassProvider } from './ClassPassProvider'

const MEMBER = { id: 'p1', username: 'p', email: null, displayName: null, role: 'member' }
const PASS = { classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' }

function Where() {
  const location = useLocation()
  return <p>at:{location.pathname}{location.search}</p>
}

function renderGate(path, element, { user = null, classPass = null, authLoading = false, passLoading = false, redeem } = {}) {
  const passProps = redeem ? { redeem } : {}
  return render(
    <TestAuthProvider user={user} loading={authLoading}>
      <TestClassPassProvider classPass={classPass} loading={passLoading} {...passProps}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<Where />} />
            <Route path="/home" element={element} />
            <Route path="/lobby" element={element} />
            <Route path="/join" element={element} />
          </Routes>
        </MemoryRouter>
      </TestClassPassProvider>
    </TestAuthProvider>
  )
}

describe('RouteGate member', () => {
  it('비로그인이면 next를 붙여 /login으로 보낸다', () => {
    renderGate('/home?x=1', <RouteGate level="member"><p>비밀</p></RouteGate>)
    expect(screen.getByText('at:/login?next=%2Fhome%3Fx%3D1')).toBeInTheDocument()
  })

  it('입장권만 있으면 여전히 /login', () => {
    renderGate('/home', <RouteGate level="member"><p>비밀</p></RouteGate>, { classPass: PASS })
    expect(screen.getByText('at:/login?next=%2Fhome')).toBeInTheDocument()
  })

  it('회원이면 보여 준다', () => {
    renderGate('/home', <RouteGate level="member"><p>비밀</p></RouteGate>, { user: MEMBER })
    expect(screen.getByText('비밀')).toBeInTheDocument()
  })

  it('로딩 중에는 아무것도 그리지 않는다', () => {
    const { container } = renderGate('/home', <RouteGate level="member"><p>비밀</p></RouteGate>, { authLoading: true })
    expect(container).toBeEmptyDOMElement()
  })
})

describe('RouteGate classOrMember', () => {
  it('입장권이나 회원이면 보여 준다', () => {
    renderGate('/lobby', <RouteGate level="classOrMember"><p>로비</p></RouteGate>, { classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('아무것도 없으면 QR 안내와 교사 로그인 링크', () => {
    renderGate('/lobby', <RouteGate level="classOrMember"><p>로비</p></RouteGate>)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '선생님이신가요? 로그인' })).toHaveAttribute('href', '/login?next=%2Flobby')
  })
})

describe('JoinGate', () => {
  it('t가 있으면 입장권으로 바꾸고 주소에서 t를 지운다', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: true, classPass: PASS })
    // 실제 공급자는 redeem 성공 시 classPass를 채운다. 테스트 공급자는 상태가 고정이라 미리 넣어 둔다.
    renderGate('/join?classId=c1&t=tok', <JoinGate><Where /></JoinGate>, { redeem, classPass: PASS })
    await waitFor(() => expect(screen.getByText('at:/join?classId=c1')).toBeInTheDocument())
    expect(redeem).toHaveBeenCalledWith('tok')
  })

  it('교환에 실패하면 만료 안내', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: false, error: 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요' })
    renderGate('/join?classId=c1&t=old', <JoinGate><Where /></JoinGate>, { redeem })
    expect(await screen.findByText('QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요')).toBeInTheDocument()
  })

  it('t가 없으면 classOrMember와 같다', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
  })

  it('t가 없고 입장권이 있으면 통과', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>, { classPass: PASS })
    expect(screen.getByText('이름 입력')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/auth/RouteGate.test.jsx`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `src/auth/RouteGate.jsx`

```jsx
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from './AuthProvider'
import { useClassPass } from './ClassPassProvider'
import styles from '../pages/NameInput.module.css'
import gateStyles from './RouteGate.module.css'

// 화면 이동 처리용 잠금. 실제 차단은 서버(정책 미들웨어·수업 범위 확인)가 한다.
//   member         로그인 필요 → 아니면 /login?next=
//   classOrMember  로그인 또는 학생 입장권 → 아니면 QR 안내

function currentPath(location) {
  return `${location.pathname}${location.search}`
}

export function JoinRequired({ message = '선생님이 보여 주는 QR을 찍어 주세요' }) {
  useBodyClass('onboarding-mode')
  const location = useLocation()
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>수업 QR이 필요해요</h1>
        <p className={styles.subtitle}>{message}</p>
      </div>
      <div className={styles.card}>
        <Link className={gateStyles.loginLink} to={`/login?next=${encodeURIComponent(currentPath(location))}`}>
          선생님이신가요? 로그인
        </Link>
      </div>
    </div>
  )
}

export default function RouteGate({ level, children }) {
  const { user, loading } = useAuth()
  const { classPass, loading: passLoading } = useClassPass()
  const location = useLocation()

  if (loading || (level === 'classOrMember' && passLoading)) return null
  if (user) return children
  if (level === 'classOrMember' && classPass) return children
  if (level === 'member') {
    return <Navigate to={`/login?next=${encodeURIComponent(currentPath(location))}`} replace />
  }
  return <JoinRequired />
}

// /join: QR 주소의 t(입장 토큰)를 먼저 입장권 쿠키로 바꾸고, 주소에서 t를 지운 뒤 이어 간다.
export function JoinGate({ children }) {
  const [searchParams] = useSearchParams()
  const { redeem } = useClassPass()
  const navigate = useNavigate()
  const location = useLocation()
  const token = searchParams.get('t')
  const [error, setError] = useState('')
  const started = useRef(false)

  useEffect(() => {
    if (!token || started.current) return
    started.current = true
    redeem(token).then(result => {
      if (!result.ok) {
        setError(result.error)
        return
      }
      const params = new URLSearchParams(searchParams)
      params.delete('t')
      const query = params.toString()
      navigate(`${location.pathname}${query ? `?${query}` : ''}`, { replace: true })
    })
  }, [token, redeem, navigate, location.pathname, searchParams])

  if (error) return <JoinRequired message={error} />
  if (token) return null
  return <RouteGate level="classOrMember">{children}</RouteGate>
}
```

`src/auth/RouteGate.module.css`:

```css
.loginLink {
  display: block;
  text-align: center;
  font-size: 14px;
  font-weight: 600;
  color: #555;
  text-decoration: underline;
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/auth/RouteGate.test.jsx`
Expected: PASS

- [ ] **Step 5: 라우트 연결** — `src/App.jsx`: `import RouteGate, { JoinGate } from './auth/RouteGate'`를 추가하고 라우트를 다음처럼 감싼다 (나머지 라우트는 그대로):

```jsx
          <Route element={<RouteGate level="member"><HomeLayout /></RouteGate>}>
            {/* /, /about, /curriculum, /contact 그대로 */}
          </Route>
          <Route path="/game" element={<RouteGate level="member"><LandingPage /></RouteGate>} />
          <Route path="/join-code" element={<RouteGate level="classOrMember"><TeamCodeInput /></RouteGate>} />
          <Route path="/join" element={<JoinGate><NameInput /></JoinGate>} />
          <Route path="/select" element={<RouteGate level="classOrMember"><CharacterSelect /></RouteGate>} />
          <Route path="/lobby" element={<RouteGate level="classOrMember"><Lobby /></RouteGate>} />
          <Route path="/team/:code" element={<RouteGate level="classOrMember"><Team /></RouteGate>} />
          <Route path="/team/:code/individual" element={<RouteGate level="classOrMember"><IndividualPage /></RouteGate>} />
          <Route path="/ranking" element={<RouteGate level="member"><RankingPage /></RouteGate>} />
          <Route path="/ranking/official" element={<RouteGate level="classOrMember"><OfficialRankingPage /></RouteGate>} />
```

`/result/*`, `/quiz*`, `/synergy*`, `/login`, `/admin`은 바꾸지 않는다.

- [ ] **Step 6: App 테스트 갱신** — `src/App.test.jsx`:
  - import에 `import { TestClassPassProvider } from './auth/ClassPassProvider'` 추가.
  - `renderAt`을 다음으로 바꾼다:

```jsx
const MEMBER = { id: 'p1', username: 'p', email: null, displayName: null, role: 'member' }

function renderAt(path, { user = null, classPass = null } = {}) {
  return render(
    <TestAuthProvider user={user}>
      <TestClassPassProvider classPass={classPass}>
        <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
      </TestClassPassProvider>
    </TestAuthProvider>
  )
}
```

  - `/`, `/about`, `/curriculum`, `/contact`, `/game` 테스트는 `renderAt(path, { user: MEMBER })`로 바꾼다.
  - `/join` 테스트는 `renderAt('/join?code=ABC123', { classPass: { classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' } })`로 바꾼다.
  - 테스트를 추가한다:

```jsx
  it('비로그인으로 / 에 오면 /login으로 보낸다', async () => {
    renderAt('/')
    expect(await screen.findByRole('button', { name: '로그인하기' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('입장권 없이 /lobby에 오면 QR 안내를 보여 준다', async () => {
    renderAt('/lobby?classId=c1')
    expect(await screen.findByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
  })

  it('비로그인도 퀴즈 화면은 열린다', async () => {
    renderAt('/quiz')
    expect(await screen.findByRole('button', { name: '테스트 시작하기' }, { timeout: 5000 })).toBeInTheDocument()
  })
```


- [ ] **Step 7: 전체 프론트 테스트**

Run: `npx vitest run src`
Expected: PASS. `Lobby`, `Team`, `NameInput`, `TeamCodeInput` 등 페이지 테스트는 페이지 컴포넌트를 직접 렌더하므로 영향이 없어야 한다. 실패하면 원인(라우트 감싸기)을 확인하고 테스트에 `TestAuthProvider`/`TestClassPassProvider`를 감싸는 방식으로만 고친다.

- [ ] **Step 8: Commit**

```bash
git add src/auth/RouteGate.jsx src/auth/RouteGate.module.css src/auth/RouteGate.test.jsx src/App.jsx src/App.test.jsx
git commit -m "feat: lock member pages and gate student pages behind class pass"
```

---

### Task 9: QR 주소를 서버 서명 주소로

**Files:** Modify `src/components/admin/ClassQRModal.jsx`, `src/components/admin/ClassQRModal.test.jsx`, `src/components/QRCodeImage.jsx`; Create `src/components/QRCodeImage.test.jsx`

- [ ] **Step 1: 실패하는 테스트 — 수업 QR** — `src/components/admin/ClassQRModal.test.jsx`의 세 번째 테스트(`classId 쿼리로 QR을 생성한다`)를 지우고 다음을 추가한다. 파일 위쪽에 `beforeEach`를 import하고 fetch를 준비한다:

```jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'

const SIGNED_URL = 'http://localhost/join?classId=class-abc-123&t=class-abc-123.1765378800.sig'

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: () => Promise.resolve({ url: SIGNED_URL, expiresAt: '2026-12-10T15:00:00.000Z' }),
  })
})
```

```jsx
  it('서버가 서명한 입장 주소로 QR을 만든다', async () => {
    const QRCode = (await import('qrcode')).default
    render(<ClassQRModal classId="class-abc-123" name="3학년 2반" onClose={vi.fn()} />)
    await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith(SIGNED_URL, expect.anything()))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/classes/class-abc-123/join-link', { credentials: 'same-origin' })
    expect(screen.getByText('오늘 자정까지 쓸 수 있어요')).toBeInTheDocument()
  })

  it('주소를 받지 못하면 안내 문구', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) })
    render(<ClassQRModal classId="class-abc-123" name="3학년 2반" onClose={vi.fn()} />)
    expect(await screen.findByText('QR을 만들지 못했어요. 다시 시도해 주세요')).toBeInTheDocument()
  })
```

(`waitFor`를 `@testing-library/react` import에 추가한다.)

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/components/admin/ClassQRModal.test.jsx`
Expected: FAIL

- [ ] **Step 3: 구현** — `src/components/admin/ClassQRModal.jsx` 전체:

```jsx
import { useEffect, useState } from 'react'
import QRCodeImage from '../QRCodeImage'
import { adminFetch } from '../../utils/adminAuth'
import styles from './ClassQRModal.module.css'

// 수업 QR 주소에는 서버가 서명한 당일 입장권 토큰이 들어간다 (한국 시간 자정까지 유효).
export default function ClassQRModal({ classId, name, onClose }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    adminFetch(`/api/admin/classes/${encodeURIComponent(classId)}/join-link`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(data => { if (!cancelled) setUrl(data.url) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [classId])

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <button className={styles.close} onClick={onClose} aria-label="닫기">×</button>
        <h2>{name} 수업 QR 코드</h2>
        <div className={styles.divider} />
        <p className={styles.subtitle}>스캔하면 이름만 입력하고 바로 참가할 수 있어요</p>
        {failed && <p className={styles.subtitle} role="alert">QR을 만들지 못했어요. 다시 시도해 주세요</p>}
        {url && (
          <>
            <QRCodeImage url={url} className={styles.qr} />
            <p className={styles.subtitle}>오늘 자정까지 쓸 수 있어요</p>
          </>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/components/admin/ClassQRModal.test.jsx`
Expected: PASS

- [ ] **Step 5: 실패하는 테스트 — 팀 QR** — `src/components/QRCodeImage.test.jsx`

```jsx
import { render, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import QRCodeImage from './QRCodeImage'

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,fake') },
}))
import QRCode from 'qrcode'

beforeEach(() => {
  QRCode.toDataURL.mockClear()
  global.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: () => Promise.resolve({ url: 'http://localhost/join?code=AB12CD&t=c1.1.sig', expiresAt: null }),
  })
})

describe('QRCodeImage', () => {
  it('url을 주면 그대로 QR을 만든다', async () => {
    render(<QRCodeImage url="http://localhost/survey" />)
    await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith('http://localhost/survey', expect.anything()))
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('팀 코드를 주면 서버의 입장 주소로 QR을 만든다', async () => {
    render(<QRCodeImage code="AB12CD" />)
    await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith('http://localhost/join?code=AB12CD&t=c1.1.sig', expect.anything()))
    expect(global.fetch).toHaveBeenCalledWith('/api/rooms/AB12CD/join-link', { credentials: 'same-origin' })
  })

  it('주소를 받지 못하면 QR을 만들지 않는다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 403, json: () => Promise.resolve({}) })
    render(<QRCodeImage code="AB12CD" />)
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    expect(QRCode.toDataURL).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 6: 실패 확인**

Run: `npx vitest run src/components/QRCodeImage.test.jsx`
Expected: FAIL — 팀 코드 경우 fetch가 호출되지 않음

- [ ] **Step 7: 구현** — `src/components/QRCodeImage.jsx` 전체:

```jsx
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

// url을 주면 그대로, 팀 코드를 주면 서버가 만든 입장 주소(당일 입장권 토큰 포함)로 QR을 그린다.
function useJoinLink(code, url) {
  const [joinUrl, setJoinUrl] = useState(null)
  useEffect(() => {
    if (url || !code) return
    let cancelled = false
    fetch(`/api/rooms/${encodeURIComponent(code)}/join-link`, { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(data => { if (!cancelled) setJoinUrl(data.url) })
      .catch(() => { if (!cancelled) setJoinUrl(null) })
    return () => { cancelled = true }
  }, [code, url])
  return url ?? joinUrl
}

export default function QRCodeImage({ code, url, className }) {
  const target = useJoinLink(code, url)
  const [src, setSrc] = useState('')

  useEffect(() => {
    if (!target) return
    let cancelled = false
    QRCode.toDataURL(target, { margin: 1, width: 220 })
      .then(dataUrl => { if (!cancelled) setSrc(dataUrl) })
      .catch(() => { if (!cancelled) setSrc('') })
    return () => { cancelled = true }
  }, [target])

  return <img src={src} alt="QR 코드" className={className} />
}
```

- [ ] **Step 8: 통과 확인**

Run: `npx vitest run src/components src/pages`
Expected: PASS. `Team.test.jsx`·`QRModal` 관련 테스트가 fetch 미준비로 실패하면, 그 테스트의 `global.fetch` 모의가 `/join-link` 요청에 `{ ok: false }`를 돌려주도록 한 줄 추가하는 방식으로만 고친다.

- [ ] **Step 9: Commit**

```bash
git add src/components/admin/ClassQRModal.jsx src/components/admin/ClassQRModal.test.jsx src/components/QRCodeImage.jsx src/components/QRCodeImage.test.jsx
git commit -m "feat: use server-signed join links for class and team QR codes"
```

(Step 8에서 고친 테스트 파일이 있으면 함께 `git add` 한다.)

---

### Task 10: 전체 검증과 문서

**Files:** Modify `docs/superpowers/specs/2026-12-10-site-lock-class-pass-1b-design.md`

- [ ] **Step 1: 전체 테스트·빌드**

Run: `npx vitest run`
Expected: 모두 PASS

Run: `npm run build`
Expected: 성공

- [ ] **Step 2: 남은 참조 확인**

Run: `git grep -n "/api/rooms/.*/qr\|join?classId=\${\|join?code=\${" -- src server`
Expected: `src/pages/TeamCodeInput.jsx`의 `/join?code=` 이동만 남는다 (입장권이 있는 기기에서만 쓰는 화면).

- [ ] **Step 3: spec에 조정 사항 반영** — spec 문서 끝에 추가:

```markdown
## 10. 구현 중 조정

- 시너지 결과는 화면이 두 이름을 보여 주므로 `my_name`·`citizen_name`은 남기고 답변 열을 뺐다. 퀴즈 결과는 아이 이름·성별·나이를 뺐다.
- 팀 QR(`/api/rooms/:code/join-link`)은 요청자의 토큰을 재사용하지 않고 항상 새로 서명한다(만료가 같은 날 자정이라 결과가 같다).
- 소켓 신원은 연결 시점의 쿠키로 정해지므로, 화면이 로그인·로그아웃·입장권 발급 직후 공유 소켓을 다시 연결한다(`reconnectSharedSocket`).
- `character-preview`는 요청 소켓이 그 방에 들어가 있을 때만 방송한다.
- 대회 실명 확인 요청 제한은 성공 요청도 센다(`createLimiter`의 `skipSuccessful: false`).
```

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-10-site-lock-class-pass-1b-design.md
git commit -m "docs: record 1-B implementation adjustments"
```
