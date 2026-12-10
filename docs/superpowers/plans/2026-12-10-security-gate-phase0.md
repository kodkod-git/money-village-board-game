# 보안 강화 0단계 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 하드코딩 마스터 계정·기본 JWT 비밀키·공개 관리자 가입·무제한 로그인·전체 허용 CORS·공개 API 실명 노출을 막는다.

**Architecture:** 순수 보안 함수는 `server/security.js`, 관리자 계정 API(로그인·계정 생성·비밀번호 변경)는 의존성을 주입받는 라우터 `server/adminAccountRoutes.js`로 분리해 단위 테스트한다. `server/index.js`는 미들웨어와 라우터를 연결하고 랭킹·결과 응답에 마스킹을 적용한다. 프론트는 회원가입 모드를 없애고 설정 화면에 계정 폼을 추가한다.

**Tech Stack:** Node 20, Express 5, Socket.io 4, vitest, React 18, `express-rate-limit`, `helmet`, `cors`

**Spec:** `docs/superpowers/specs/2026-12-10-security-gate-phase0-design.md`

**설계 대비 조정 2가지 (구현 시 반영):**
1. `optionalAdmin`은 JWT 비밀키를 쓰므로 `security.js`가 아니라 `server/adminAuth.js`에 둔다.
2. Origin 검사는 `ALLOWED_ORIGINS` 목록 **또는 같은 도메인(Origin의 host = 요청 Host)** 이면 허용한다. 운영에서 `ALLOWED_ORIGINS`를 빠뜨려도 자기 도메인의 소켓 연결이 끊기지 않게 하기 위해서다. 다른 도메인은 여전히 막힌다.

**주의:** 작업 트리에 이 작업과 무관한 수정 파일(`src/components/...`, `src/constants/gameData.js` 등)이 있다. 커밋할 때는 각 Task에 적힌 파일만 `git add` 한다.

---

## 파일 구조

| 파일 | 상태 | 역할 |
| --- | --- | --- |
| `server/security.js` | 새로 | `resolveJwtSecret`, `parseAllowedOrigins`, `isOriginAllowed`, `maskName`, `maskRows`, `createLimiter` |
| `server/security.test.js` | 새로 | 위 함수 단위 테스트 |
| `server/adminAuth.js` | 수정 | 비밀키를 `resolveJwtSecret`으로, `optionalAdmin` 추가 |
| `server/adminAuth.test.js` | 수정 | `optionalAdmin` 테스트 |
| `server/admins.js` | 수정 | `0000` 시드 제거, `updateAdminPassword` 추가 |
| `server/admins.test.js` | 수정 | 시드·비밀번호 변경 테스트 |
| `server/adminAccountRoutes.js` | 새로 | `POST /login`, `POST /accounts`, `PUT /me/password` |
| `server/adminAccountRoutes.test.js` | 새로 | 라우터 테스트 (403·400·409·429 등) |
| `server/index.js` | 수정 | 미들웨어 연결, signup·login 제거 후 라우터 연결, 소켓 Origin 검사, 마스킹 |
| `index.html`, `public/robots.txt` | 수정/새로 | noindex |
| `src/pages/AdminLogin.jsx` (+test, css) | 수정 | 회원가입 모드 제거 |
| `src/pages/AdminSettings.jsx` (+css, 새 test) | 수정 | 비밀번호 변경 폼, 마스터용 계정 만들기 폼 |
| `src/pages/AdminRankingView.jsx`, `AdminClassDashboard.jsx`, `AdminAllResults.jsx` (+tests) | 수정 | 랭킹 조회를 `adminFetch`로 |

---

### Task 1: 의존성 설치

**Files:** Modify `package.json`, `package-lock.json`

- [ ] **Step 1: 설치**

Run: `npm install express-rate-limit helmet cors`
Expected: `added N packages`, `package.json` dependencies에 세 패키지 추가.

- [ ] **Step 2: 버전 확인**

Run: `node -e "import('express-rate-limit').then(m => console.log(typeof m.rateLimit, typeof m.ipKeyGenerator))"`
Expected: `function function` (v8 이상). `ipKeyGenerator`가 `undefined`면 `npm install express-rate-limit@^8` 로 올린다.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add express-rate-limit, helmet, cors"
```

---

### Task 2: `maskName`, `maskRows`

**Files:** Create `server/security.js`, `server/security.test.js`

- [ ] **Step 1: 실패하는 테스트 작성** — `server/security.test.js`

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { maskName, maskRows } from './security.js'

describe('maskName', () => {
  it.each([
    [null, null],
    [undefined, undefined],
    ['', ''],
    ['김', '김'],
    ['김수', '김*'],
    ['김민수', '김*수'],
    ['남궁민호', '남**호'],
    ['Tom Lee', 'T*****e'],
  ])('%s → %s', (input, expected) => {
    expect(maskName(input)).toBe(expected)
  })

  it('앞뒤 공백은 지우고 마스킹한다', () => {
    expect(maskName(' 김민수 ')).toBe('김*수')
  })
})

describe('maskRows', () => {
  it('지정한 필드만 마스킹하고 나머지는 그대로 둔다', () => {
    const rows = [{ name: '김민수', affiliation: '서울중', totalAssets: 100 }]
    expect(maskRows(rows, 'name')).toEqual([{ name: '김*수', affiliation: '서울중', totalAssets: 100 }])
  })

  it('원본 배열을 바꾸지 않는다', () => {
    const rows = [{ name: '김민수' }]
    maskRows(rows, 'name')
    expect(rows[0].name).toBe('김민수')
  })

  it('배열이 아니면 그대로 돌려준다', () => {
    expect(maskRows(undefined, 'name')).toBeUndefined()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/security.test.js`
Expected: FAIL — `Failed to resolve import "./security.js"`

- [ ] **Step 3: 구현** — `server/security.js`

```js
// 보안 관련 순수 함수 모음 (docs/superpowers/specs/2026-12-10-security-gate-phase0-design.md)

// 이름 가운데를 *로 가린다. 2자: 김*, 3자 이상: 첫 글자 + * + 끝 글자.
export function maskName(name) {
  if (typeof name !== 'string') return name
  const chars = [...name.trim()]
  if (chars.length <= 1) return chars.join('')
  if (chars.length === 2) return `${chars[0]}*`
  return chars[0] + '*'.repeat(chars.length - 2) + chars[chars.length - 1]
}

export function maskRows(rows, field) {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => ({ ...row, [field]: maskName(row[field]) }))
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/security.test.js`
Expected: PASS (11 tests)

- [ ] **Step 5: Commit**

```bash
git add server/security.js server/security.test.js
git commit -m "feat: add name masking helpers"
```

---

### Task 3: Origin 허용 검사

**Files:** Modify `server/security.js`, `server/security.test.js`

- [ ] **Step 1: 실패하는 테스트 추가** — `server/security.test.js` 끝에 추가하고, 첫 import를 `import { maskName, maskRows, parseAllowedOrigins, isOriginAllowed } from './security.js'`로 바꾼다.

```js
describe('parseAllowedOrigins', () => {
  it('쉼표로 나누고 공백·끝 슬래시를 정리한다', () => {
    expect(parseAllowedOrigins({ ALLOWED_ORIGINS: 'https://a.com/, https://b.com' }))
      .toEqual(['https://a.com', 'https://b.com'])
  })

  it('값이 없으면 로컬 개발 주소만 돌려준다', () => {
    expect(parseAllowedOrigins({})).toEqual(['http://localhost:5173', 'http://localhost:3001'])
  })
})

describe('isOriginAllowed', () => {
  const allowed = ['https://a.com']

  it('Origin이 없으면 허용한다 (같은 도메인 요청, 헬스체크)', () => {
    expect(isOriginAllowed(undefined, allowed)).toBe(true)
  })

  it('목록에 있으면 허용한다', () => {
    expect(isOriginAllowed('https://a.com', allowed)).toBe(true)
  })

  it('목록에 없으면 거부한다', () => {
    expect(isOriginAllowed('https://evil.com', allowed)).toBe(false)
  })

  it('목록에 없어도 요청 Host와 같은 도메인이면 허용한다', () => {
    expect(isOriginAllowed('https://app.up.railway.app', allowed, 'app.up.railway.app')).toBe(true)
  })

  it('Host가 다르면 거부한다', () => {
    expect(isOriginAllowed('https://evil.com', allowed, 'app.up.railway.app')).toBe(false)
  })

  it('잘못된 Origin 문자열은 거부한다', () => {
    expect(isOriginAllowed('not a url', allowed, 'app.up.railway.app')).toBe(false)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/security.test.js`
Expected: FAIL — `parseAllowedOrigins is not a function`

- [ ] **Step 3: 구현** — `server/security.js` 끝에 추가

```js
const DEV_ORIGINS = ['http://localhost:5173', 'http://localhost:3001']

export function parseAllowedOrigins(env) {
  const list = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return list.length ? list : DEV_ORIGINS
}

// Origin이 없거나, 허용 목록에 있거나, 요청 Host와 같은 도메인이면 허용한다.
export function isOriginAllowed(origin, allowed, host) {
  if (!origin) return true
  if (allowed.includes(origin)) return true
  if (!host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/security.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/security.js server/security.test.js
git commit -m "feat: add origin allowlist helpers"
```

---

### Task 4: JWT 비밀키 검사와 `optionalAdmin`

**Files:** Modify `server/security.js`, `server/security.test.js`, `server/adminAuth.js`, `server/adminAuth.test.js`

- [ ] **Step 1: 실패하는 테스트 추가**

`server/security.test.js` import에 `resolveJwtSecret` 추가, 파일 끝에:

```js
describe('resolveJwtSecret', () => {
  const STRONG = 'x'.repeat(32)

  it('운영 환경에서 값이 없으면 오류를 낸다', () => {
    expect(() => resolveJwtSecret({ NODE_ENV: 'production' })).toThrow(/ADMIN_JWT_SECRET/)
  })

  it('운영 환경에서 32자 미만이면 오류를 낸다', () => {
    expect(() => resolveJwtSecret({ NODE_ENV: 'production', ADMIN_JWT_SECRET: 'short' })).toThrow(/32/)
  })

  it('운영 환경에서 32자 이상이면 그 값을 쓴다', () => {
    expect(resolveJwtSecret({ NODE_ENV: 'production', ADMIN_JWT_SECRET: STRONG })).toBe(STRONG)
  })

  it('개발 환경에서 값이 없으면 개발용 기본값을 쓴다', () => {
    expect(resolveJwtSecret({})).toBe('dev-secret-change-me')
  })
})
```

`server/adminAuth.test.js` import를 `import { signAdminToken, requireAdmin, optionalAdmin } from './adminAuth.js'`로 바꾸고 파일 끝에:

```js
describe('optionalAdmin', () => {
  it('유효한 토큰이면 관리자 정보를 돌려준다', () => {
    const token = signAdminToken({ id: 'a1', username: 'kim', isSuper: false })
    expect(optionalAdmin({ get: () => `Bearer ${token}` })).toMatchObject({ adminId: 'a1', username: 'kim' })
  })

  it('토큰이 없으면 null', () => {
    expect(optionalAdmin({ get: () => undefined })).toBeNull()
  })

  it('토큰이 잘못되면 null (401을 내지 않음)', () => {
    expect(optionalAdmin({ get: () => 'Bearer forged' })).toBeNull()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/security.test.js server/adminAuth.test.js`
Expected: FAIL — `resolveJwtSecret is not a function`, `optionalAdmin is not a function`

- [ ] **Step 3: 구현**

`server/security.js` 끝에 추가:

```js
const DEV_JWT_SECRET = 'dev-secret-change-me'
const MIN_SECRET_LENGTH = 32

// 운영 환경에서는 충분히 긴 비밀키가 없으면 서버가 시작하지 않게 한다.
export function resolveJwtSecret(env) {
  const secret = env.ADMIN_JWT_SECRET
  if (env.NODE_ENV === 'production') {
    if (!secret) throw new Error('ADMIN_JWT_SECRET 환경변수가 없습니다')
    if (secret.length < MIN_SECRET_LENGTH) throw new Error(`ADMIN_JWT_SECRET은 ${MIN_SECRET_LENGTH}자 이상이어야 합니다`)
    return secret
  }
  if (!secret) {
    console.warn('[security] ADMIN_JWT_SECRET이 없어 개발용 기본값을 씁니다')
    return DEV_JWT_SECRET
  }
  return secret
}
```

`server/adminAuth.js` 전체를 다음으로 교체:

```js
import jwt from 'jsonwebtoken'
import { resolveJwtSecret } from './security.js'

const JWT_SECRET = resolveJwtSecret(process.env)
const TOKEN_EXPIRY = '12h'

export function signAdminToken(admin) {
  return jwt.sign(
    { adminId: admin.id, username: admin.username, isSuper: admin.isSuper },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  )
}

function readBearer(req) {
  const header = req.get('Authorization') || ''
  return header.startsWith('Bearer ') ? header.slice(7) : null
}

export function requireAdmin(req, res, next) {
  const token = readBearer(req)
  if (!token) return res.status(401).json({ error: 'Missing token' })
  try {
    req.admin = jwt.verify(token, JWT_SECRET)
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}

// 토큰이 유효하면 관리자 정보, 없거나 잘못되면 null. 공개 API에서 원본/마스킹을 고를 때 쓴다.
export function optionalAdmin(req) {
  const token = readBearer(req)
  if (!token) return null
  try {
    return jwt.verify(token, JWT_SECRET)
  } catch {
    return null
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/security.test.js server/adminAuth.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/security.js server/security.test.js server/adminAuth.js server/adminAuth.test.js
git commit -m "feat: require strong JWT secret in production, add optionalAdmin"
```

---

### Task 5: 마스터 시드와 비밀번호 변경 (admins.js)

**Files:** Modify `server/admins.js`, `server/admins.test.js`

- [ ] **Step 1: 테스트 수정·추가**

`server/admins.test.js`의 import를 `import { createAdmin, verifyAdminPassword, seedMasterAdmin, updateAdminPassword } from './admins.js'`로 바꾼다.

`describe('seedMasterAdmin', ...)` 블록 전체를 다음으로 교체:

```js
describe('seedMasterAdmin', () => {
  it('비밀번호가 주어지지 않으면 DB를 건드리지 않는다', async () => {
    // 빈 문자열을 넘겨 환경변수 기본값이 끼어들지 않게 한다.
    await seedMasterAdmin({ password: '' })
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('admin 계정이 이미 있으면 새로 만들지 않는다', async () => {
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'a1', username: 'admin', password_hash: 'x', is_super: true },
      error: null,
    })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    const mockInsert = vi.fn()
    mockFrom.mockReturnValue({ select: mockSelect, insert: mockInsert })

    await seedMasterAdmin({ password: 'strong-password-1' })

    expect(mockInsert).not.toHaveBeenCalled()
  })

  it('admin 계정이 없으면 주어진 비밀번호의 해시로 is_super=true 계정을 만든다', async () => {
    const bcrypt = await import('bcryptjs')
    const mockSingle = vi.fn().mockResolvedValue({ data: null, error: { message: 'not found' } })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    const mockInsert = vi.fn().mockResolvedValue({ error: null })
    mockFrom.mockReturnValue({ select: mockSelect, insert: mockInsert })

    await seedMasterAdmin({ password: 'strong-password-1' })

    const row = mockInsert.mock.calls[0][0]
    expect(row).toMatchObject({ username: 'admin', is_super: true })
    expect(await bcrypt.compare('strong-password-1', row.password_hash)).toBe(true)
    expect(await bcrypt.compare('0000', row.password_hash)).toBe(false)
  })
})

describe('updateAdminPassword', () => {
  it('새 비밀번호를 해시해 해당 id의 행을 갱신한다', async () => {
    const bcrypt = await import('bcryptjs')
    const mockEq = vi.fn().mockResolvedValue({ error: null })
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq })
    mockFrom.mockReturnValue({ update: mockUpdate })

    await updateAdminPassword('a1', 'new-password-1')

    expect(mockFrom).toHaveBeenCalledWith('admins')
    expect(mockEq).toHaveBeenCalledWith('id', 'a1')
    const { password_hash } = mockUpdate.mock.calls[0][0]
    expect(await bcrypt.compare('new-password-1', password_hash)).toBe(true)
  })

  it('DB 오류면 throw 한다', async () => {
    const mockEq = vi.fn().mockResolvedValue({ error: { message: 'boom' } })
    mockFrom.mockReturnValue({ update: vi.fn().mockReturnValue({ eq: mockEq }) })
    await expect(updateAdminPassword('a1', 'new-password-1')).rejects.toBeTruthy()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/admins.test.js`
Expected: FAIL — `updateAdminPassword is not a function`, 시드 테스트 실패(`mockFrom`이 호출됨)

- [ ] **Step 3: 구현** — `server/admins.js`

`const MASTER_PASSWORD = '0000'` 줄을 삭제하고, `seedMasterAdmin` 함수를 다음으로 교체한 뒤 `updateAdminPassword`를 추가한다:

```js
// MASTER_ADMIN_PASSWORD가 있을 때만, admin 계정이 없으면 한 번 만든다. 비밀번호를 코드에 두지 않는다.
export async function seedMasterAdmin({ password = process.env.MASTER_ADMIN_PASSWORD } = {}) {
  if (!password) return
  const existing = await findAdminByUsername(MASTER_USERNAME)
  if (existing) return
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)
  const { error } = await supabase
    .from('admins')
    .insert({ username: MASTER_USERNAME, password_hash: passwordHash, is_super: true })
  if (error) throw error
}

export async function updateAdminPassword(adminId, newPassword) {
  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS)
  const { error } = await supabase
    .from('admins')
    .update({ password_hash: passwordHash })
    .eq('id', adminId)
  if (error) throw error
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/admins.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/admins.js server/admins.test.js
git commit -m "fix: remove hardcoded master password, add admin password update"
```

---

### Task 6: 요청 제한기 `createLimiter`

**Files:** Modify `server/security.js`

로그인용(IP+아이디)과 일반용(IP) 두 가지를 같은 함수로 만든다. 동작 검증은 Task 7 라우터 테스트(6번째 실패 → 429)에서 한다.

- [ ] **Step 1: 구현** — `server/security.js` 맨 위에 import 추가, 끝에 함수 추가

```js
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
```

```js
const LIMIT_WINDOW_MS = 10 * 60 * 1000
const LIMIT_MAX_FAILURES = 5
const TOO_MANY = { error: '시도가 너무 많습니다. 잠시 후 다시 시도해주세요' }

// 10분에 실패 5회까지. 성공 응답(<400)은 세지 않는다. 메모리 저장(서버 1대 전제).
// byUsername: true면 IP + 아이디 조합으로 센다(로그인용).
export function createLimiter({ byUsername = false } = {}) {
  return rateLimit({
    windowMs: LIMIT_WINDOW_MS,
    limit: LIMIT_MAX_FAILURES,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: TOO_MANY,
    keyGenerator: req => {
      const ip = ipKeyGenerator(req.ip ?? '')
      if (!byUsername) return ip
      const username = String(req.body?.username ?? '').trim().toLowerCase()
      return `${ip}|${username}`
    },
  })
}
```

- [ ] **Step 2: 기존 테스트가 깨지지 않는지 확인**

Run: `npx vitest run server/security.test.js`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add server/security.js
git commit -m "feat: add login rate limiter factory"
```

---

### Task 7: 관리자 계정 라우터

**Files:** Create `server/adminAccountRoutes.js`, `server/adminAccountRoutes.test.js`

라우터는 `/api/admin`에 연결된다. 경로: `POST /login`, `POST /accounts`, `PUT /me/password`. signup 경로는 만들지 않는다(→ 404).

- [ ] **Step 1: 실패하는 테스트 작성** — `server/adminAccountRoutes.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import express from 'express'
import { once } from 'node:events'
import { createAdminAccountRouter } from './adminAccountRoutes.js'
import { createLimiter } from './security.js'

const MASTER = { adminId: 'm1', username: 'admin', isSuper: true }
const TEACHER = { adminId: 't1', username: 'kim', isSuper: false }

function fakeAdmins(overrides = {}) {
  return {
    verifyAdminPassword: vi.fn(async (u, p) => (p === 'right-password' ? { id: 'x1', username: u, isSuper: false } : null)),
    createAdmin: vi.fn(async u => ({ id: 'n1', username: u, isSuper: false })),
    updateAdminPassword: vi.fn(async () => {}),
    ...overrides,
  }
}

async function startApp({ admins = fakeAdmins(), admin = TEACHER, limiters } = {}) {
  const app = express()
  app.use(express.json())
  const requireAdmin = (req, res, next) => {
    if (!admin) return res.status(401).json({ error: 'Missing token' })
    req.admin = admin
    next()
  }
  app.use('/api/admin', createAdminAccountRouter({
    admins,
    requireAdmin,
    signToken: a => `token-${a.username}`,
    loginLimiter: limiters?.login ?? ((_req, _res, next) => next()),
    accountLimiter: limiters?.account ?? ((_req, _res, next) => next()),
  }))
  const server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/admin`
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  return { call, close: () => server.close() }
}

describe('POST /login', () => {
  it('맞는 비밀번호면 토큰과 프로필을 준다', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: 'right-password' })
    app.close()
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ token: 'token-kim', username: 'kim', isSuper: false })
  })

  it('틀린 비밀번호면 401', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: 'nope' })
    app.close()
    expect(res.status).toBe(401)
  })

  it('같은 아이디로 6번째 실패하면 429', async () => {
    const app = await startApp({ limiters: { login: createLimiter({ byUsername: true }) } })
    const statuses = []
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.call('POST', '/login', { username: 'kim', password: 'nope' })).status)
    }
    const other = await app.call('POST', '/login', { username: 'lee', password: 'right-password' })
    app.close()
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
    expect(other.status).toBe(200)
  })
})

describe('POST /signup', () => {
  it('없어졌다 (404)', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/signup', { username: 'x', password: 'y' })
    app.close()
    expect(res.status).toBe(404)
  })
})

describe('POST /accounts', () => {
  it('마스터가 아니면 403', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: TEACHER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    app.close()
    expect(res.status).toBe(403)
    expect(admins.createAdmin).not.toHaveBeenCalled()
  })

  it('마스터면 201과 계정 정보를 주고 토큰은 주지 않는다', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: ' lee ', password: 'password-123' })
    app.close()
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ id: 'n1', username: 'lee' })
    expect(admins.createAdmin).toHaveBeenCalledWith('lee', 'password-123')
  })

  it('비밀번호가 8자 미만이면 400', async () => {
    const app = await startApp({ admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'short' })
    app.close()
    expect(res.status).toBe(400)
  })

  it('아이디가 비었으면 400', async () => {
    const app = await startApp({ admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: '  ', password: 'password-123' })
    app.close()
    expect(res.status).toBe(400)
  })

  it('중복 아이디면 409', async () => {
    const admins = fakeAdmins({ createAdmin: vi.fn(async () => { throw Object.assign(new Error('dup'), { code: '23505' }) }) })
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    app.close()
    expect(res.status).toBe(409)
  })

  it('로그인하지 않았으면 401', async () => {
    const app = await startApp({ admin: null })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    app.close()
    expect(res.status).toBe(401)
  })
})

describe('PUT /me/password', () => {
  it('현재 비밀번호가 맞으면 내 id로 비밀번호를 바꾼다', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: TEACHER })
    const res = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'new-password-1' })
    app.close()
    expect(res.status).toBe(204)
    expect(admins.verifyAdminPassword).toHaveBeenCalledWith('kim', 'right-password')
    expect(admins.updateAdminPassword).toHaveBeenCalledWith('t1', 'new-password-1')
  })

  it('현재 비밀번호가 틀리면 401', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins })
    const res = await app.call('PUT', '/me/password', { currentPassword: 'nope', newPassword: 'new-password-1' })
    app.close()
    expect(res.status).toBe(401)
    expect(admins.updateAdminPassword).not.toHaveBeenCalled()
  })

  it('새 비밀번호가 8자 미만이면 400', async () => {
    const app = await startApp()
    const res = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'short' })
    app.close()
    expect(res.status).toBe(400)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/adminAccountRoutes.test.js`
Expected: FAIL — `Failed to resolve import "./adminAccountRoutes.js"`

- [ ] **Step 3: 구현** — `server/adminAccountRoutes.js`

```js
// /api/admin 아래 계정 API: 로그인, 마스터 전용 계정 생성, 내 비밀번호 변경.
// 공개 회원가입(/signup)은 없다. (docs/superpowers/specs/2026-12-10-security-gate-phase0-design.md)
import express from 'express'

export const MIN_PASSWORD_LENGTH = 8

function isValidPassword(pw) {
  return typeof pw === 'string' && pw.length >= MIN_PASSWORD_LENGTH
}

export function createAdminAccountRouter({ admins, requireAdmin, signToken, loginLimiter, accountLimiter }) {
  const router = express.Router()

  router.post('/login', loginLimiter, async (req, res) => {
    const { username, password } = req.body ?? {}
    if (!username?.trim() || !password?.trim()) {
      return res.status(400).json({ error: '아이디와 비밀번호를 입력해주세요' })
    }
    const admin = await admins.verifyAdminPassword(username.trim(), password)
    if (!admin) return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다' })
    res.json({ token: signToken(admin), username: admin.username, isSuper: admin.isSuper })
  })

  router.post('/accounts', requireAdmin, accountLimiter, async (req, res) => {
    if (!req.admin.isSuper) return res.status(403).json({ error: '마스터 관리자만 계정을 만들 수 있습니다' })
    const { username, password } = req.body ?? {}
    if (!username?.trim()) return res.status(400).json({ error: '아이디를 입력해주세요' })
    if (!isValidPassword(password)) {
      return res.status(400).json({ error: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    try {
      const created = await admins.createAdmin(username.trim(), password)
      res.status(201).json({ id: created.id, username: created.username })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 존재하는 아이디입니다' })
      console.error('create admin account error:', err)
      res.status(500).json({ error: '계정을 만들지 못했습니다' })
    }
  })

  router.put('/me/password', requireAdmin, accountLimiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {}
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    const ok = await admins.verifyAdminPassword(req.admin.username, currentPassword ?? '')
    if (!ok) return res.status(401).json({ error: '현재 비밀번호가 올바르지 않습니다' })
    try {
      await admins.updateAdminPassword(req.admin.adminId, newPassword)
      res.status(204).end()
    } catch (err) {
      console.error('update admin password error:', err)
      res.status(500).json({ error: '비밀번호를 바꾸지 못했습니다' })
    }
  })

  return router
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/adminAccountRoutes.test.js`
Expected: PASS (13 tests). 429 테스트가 `ERR_ERL_*` 경고만 출력하고 통과하는 것은 정상(테스트 앱에는 `trust proxy`가 없음).

- [ ] **Step 5: Commit**

```bash
git add server/adminAccountRoutes.js server/adminAccountRoutes.test.js
git commit -m "feat: add admin account router with master-only account creation"
```

---

### Task 8: `server/index.js` 연결

**Files:** Modify `server/index.js`

이 파일은 HTTP 테스트가 없으므로, 변경 후 전체 서버 테스트와 수동 기동으로 확인한다.

- [ ] **Step 1: import 수정**

```js
// 기존
import { Server } from 'socket.io'
// 아래 세 줄을 그 다음에 추가
import helmet from 'helmet'
import cors from 'cors'
```

```js
// 기존
import { createAdmin, verifyAdminPassword, seedMasterAdmin } from './admins.js'
import { signAdminToken, requireAdmin } from './adminAuth.js'
// 교체
import { createAdmin, verifyAdminPassword, seedMasterAdmin, updateAdminPassword } from './admins.js'
import { signAdminToken, requireAdmin, optionalAdmin } from './adminAuth.js'
import { parseAllowedOrigins, isOriginAllowed, maskRows, createLimiter } from './security.js'
import { createAdminAccountRouter } from './adminAccountRoutes.js'
```

- [ ] **Step 2: 앱·소켓 설정 교체**

```js
// 기존
const io = new Server(httpServer, { cors: { origin: '*' } })
const PORT = process.env.PORT || 3001

app.use(express.json())
```

```js
// 교체
const allowedOrigins = parseAllowedOrigins(process.env)
// 웹소켓에는 브라우저 CORS가 적용되지 않으므로 allowRequest에서 Origin을 직접 확인한다.
const io = new Server(httpServer, {
  cors: { origin: allowedOrigins },
  allowRequest: (req, callback) => callback(null, isOriginAllowed(req.headers.origin, allowedOrigins, req.headers.host)),
})
const PORT = process.env.PORT || 3001

// Railway 프록시 뒤에서 req.ip가 실제 접속 IP가 되도록 한다 (로그인 시도 제한에 필요).
app.set('trust proxy', 1)
// CSP는 Vite 빌드·외부 리소스 확인 후 별도로 켠다.
app.use(helmet({ contentSecurityPolicy: false }))
app.use((_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow')
  next()
})
app.use((req, res, next) => cors({
  origin: (origin, cb) => cb(null, isOriginAllowed(origin, allowedOrigins, req.headers.host)),
})(req, res, next))
app.use(express.json())
```

- [ ] **Step 3: signup·login 라우트를 라우터로 교체**

`app.post('/api/admin/signup', ...)` 블록과 `app.post('/api/admin/login', ...)` 블록(현재 305~330행 부근) 전체를 삭제하고 그 자리에:

```js
app.use('/api/admin', createAdminAccountRouter({
  admins: { verifyAdminPassword, createAdmin, updateAdminPassword },
  requireAdmin,
  signToken: signAdminToken,
  loginLimiter: createLimiter({ byUsername: true }),
  accountLimiter: createLimiter(),
}))
```

- [ ] **Step 4: 공개 API 마스킹**

`/api/official-rankings` 핸들러에서

```js
    const rows = await getOfficialResultRows({ classId, boardCount: classId ? null : boardCount })
    res.json({ contests, ...buildOfficialRankings(rows) })
```

를 다음으로 교체:

```js
    const rows = await getOfficialResultRows({ classId, boardCount: classId ? null : boardCount })
    const rankings = buildOfficialRankings(rows)
    // 관리자 토큰이 없으면 아이 실명 가운데를 가린다 (보안 0단계 0-6).
    if (optionalAdmin(req)) return res.json({ contests, ...rankings })
    res.json({ contests, points: maskRows(rankings.points, 'realName'), bestAssets: maskRows(rankings.bestAssets, 'realName') })
```

`/api/rankings` 핸들러에서 `res.json(rankings)`를 다음으로 교체:

```js
    res.json(optionalAdmin(req) ? rankings : maskRows(rankings, 'name'))
```

`/api/results/:sessionId` 핸들러에서 `res.json({` 바로 위에 `const players = results.map((r, i) => ({ ...기존 매핑... }))`로 매핑을 빼낸다. 즉 기존 `players: results.map((r, i) => ({ ... })),` 의 `results.map(...)` 식을 그대로 `const players = ...`로 옮기고, 응답 객체에서는 다음 한 줄로 바꾼다:

```js
      players: optionalAdmin(req) ? players : maskRows(players, 'name'),
```

- [ ] **Step 5: 서버 테스트 전체 실행**

Run: `npx vitest run server`
Expected: PASS (전부)

- [ ] **Step 6: 수동 기동 확인** (터미널 2개)

Run: `node server/index.js` (개발 모드, Supabase `.env` 필요)
Expected: `[security] ADMIN_JWT_SECRET이 없어...` 경고(값이 없을 때) 후 `Server running on port 3001`.

다른 터미널에서:

```bash
curl -s -X POST localhost:3001/api/admin/signup -H "Content-Type: application/json" -d '{}' -o /dev/null -w "%{http_code}\n"
curl -sI localhost:3001/api/rooms/health | grep -i "x-robots-tag"
curl -s "localhost:3001/api/rankings" | head -c 300
```

Expected: 첫 줄 `404`(운영 빌드가 아니라 SPA fallback이 없으므로 404), 둘째 줄 `X-Robots-Tag: noindex, nofollow`, 셋째 줄의 `"name"` 값이 `김*수` 형태.

운영 모드 비밀키 확인:

Run: `npx cross-env NODE_ENV=production ADMIN_JWT_SECRET= node server/index.js`
Expected: `ADMIN_JWT_SECRET 환경변수가 없습니다` 오류로 즉시 종료.

> 운영 모드(`NODE_ENV=production`)에서는 `/api/admin/signup` POST가 SPA fallback으로 가지 않는지도 확인한다: fallback은 `app.use((_req, res) => res.sendFile(...))`라 POST에도 index.html(200)을 돌려줄 수 있다. 이 경우에도 계정은 만들어지지 않으므로 보안상 문제는 없다.

- [ ] **Step 7: Commit**

```bash
git add server/index.js
git commit -m "feat: wire security middleware, account router and name masking into server"
```

---

### Task 9: 검색엔진 차단 (noindex)

**Files:** Modify `index.html`; Create `public/robots.txt`

- [ ] **Step 1: meta 추가** — `index.html`의 `<meta name="viewport" ... />` 바로 아래에:

```html
    <meta name="robots" content="noindex, nofollow" />
```

- [ ] **Step 2: robots.txt 생성** — `public/robots.txt`

```
User-agent: *
Disallow: /
```

- [ ] **Step 3: 빌드 확인**

Run: `npm run build`
Expected: 성공. `dist/robots.txt` 존재, `dist/index.html`에 `noindex` 포함.

- [ ] **Step 4: Commit**

```bash
git add index.html public/robots.txt
git commit -m "feat: block search engine indexing"
```

---

### Task 10: 로그인 화면에서 회원가입 제거

**Files:** Modify `src/pages/AdminLogin.jsx`, `src/pages/AdminLogin.test.jsx`, `src/pages/AdminLogin.module.css`

- [ ] **Step 1: 테스트 수정** — `src/pages/AdminLogin.test.jsx`의 `'회원가입 탭 클릭 시 회원가입하기 버튼으로 바뀐다'` 테스트를 다음으로 교체:

```js
  it('회원가입 탭이 없다 (계정은 마스터가 만든다)', () => {
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByText('회원가입')).not.toBeInTheDocument()
    expect(screen.getByText('계정은 마스터 관리자에게 요청해주세요')).toBeInTheDocument()
  })
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/AdminLogin.test.jsx`
Expected: FAIL — '회원가입' 텍스트가 존재함

- [ ] **Step 3: 구현** — `src/pages/AdminLogin.jsx`

- `const [mode, setMode] = useState('login')` 줄 삭제.
- `const url = mode === 'login' ? '/api/admin/login' : '/api/admin/signup'` 를 삭제하고 `fetch(url, {` 를 `fetch('/api/admin/login', {` 로 바꾼다.
- `<div className={loginStyles.tabs}> ... </div>` 블록(버튼 두 개 포함) 전체 삭제.
- 제출 버튼 텍스트 `{mode === 'login' ? '로그인하기' : '회원가입하기'}` 를 `로그인하기` 로 바꾼다.
- 제출 버튼 바로 아래에 추가:

```jsx
        <p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>
```

- 파일 상단 주석의 `// 로그인/회원가입 탭만 이 화면 전용 스타일이다.` 를 `// 에러·안내 문구만 이 화면 전용 스타일이다.` 로 바꾼다.

`src/pages/AdminLogin.module.css`: `.tabs`, `.tab`, `.tabActive` 규칙을 삭제하고 끝에 추가:

```css
.hint {
  margin-top: 12px;
  font-size: 12px;
  text-align: center;
  color: #8a8a8a;
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/pages/AdminLogin.test.jsx src/pages/AdminDashboard.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/AdminLogin.jsx src/pages/AdminLogin.test.jsx src/pages/AdminLogin.module.css
git commit -m "feat: remove public signup from admin login"
```

---

### Task 11: 설정 화면 — 비밀번호 변경·계정 만들기

**Files:** Modify `src/pages/AdminSettings.jsx`, `src/pages/AdminSettings.module.css`; Create `src/pages/AdminSettings.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성** — `src/pages/AdminSettings.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import AdminSettings from './AdminSettings'
import { setAdminSession, clearAdminSession } from '../utils/adminAuth'

const TEACHER = { username: 'kim', isSuper: false }
const MASTER = { username: 'admin', isSuper: true }

beforeEach(() => {
  setAdminSession('tok', TEACHER)
  global.fetch = vi.fn()
})
afterEach(() => clearAdminSession())

describe('AdminSettings', () => {
  it('교사에게는 계정 만들기 폼이 보이지 않는다', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '계정 만들기' })).not.toBeInTheDocument()
  })

  it('마스터에게는 계정 만들기 폼이 보인다', () => {
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '계정 만들기' })).toBeInTheDocument()
  })

  it('비밀번호 변경을 토큰과 함께 요청하고 완료 문구를 보여준다', async () => {
    global.fetch.mockResolvedValue({ ok: true, status: 204, json: () => Promise.resolve(null) })
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'old-password')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))

    expect(global.fetch).toHaveBeenCalledWith('/api/admin/me/password', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ currentPassword: 'old-password', newPassword: 'new-password-1' }),
      headers: expect.objectContaining({ Authorization: 'Bearer tok' }),
    }))
    expect(await screen.findByText('비밀번호를 바꿨습니다')).toBeInTheDocument()
  })

  it('서버 오류 메시지를 보여준다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401, json: () => Promise.resolve({ error: '현재 비밀번호가 올바르지 않습니다' }) })
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'wrong')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })

  it('마스터가 계정을 만들면 완료 문구를 보여주고 입력을 비운다', async () => {
    setAdminSession('tok', MASTER)
    global.fetch.mockResolvedValue({ ok: true, status: 201, json: () => Promise.resolve({ id: 'n1', username: 'lee' }) })
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('새 계정 아이디'), 'lee')
    await userEvent.type(screen.getByLabelText('초기 비밀번호'), 'password-123')
    await userEvent.click(screen.getByRole('button', { name: '계정 만들기' }))

    expect(global.fetch).toHaveBeenCalledWith('/api/admin/accounts', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'lee', password: 'password-123' }),
    }))
    expect(await screen.findByText('lee 계정을 만들었습니다')).toBeInTheDocument()
    expect(screen.getByLabelText('새 계정 아이디')).toHaveValue('')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/AdminSettings.test.jsx`
Expected: FAIL — '비밀번호 변경' heading 없음

- [ ] **Step 3: 구현** — `src/pages/AdminSettings.jsx` 전체 교체

```jsx
import { useState } from 'react'
import { adminFetch } from '../utils/adminAuth'
import styles from './AdminSettings.module.css'

// 폼 하나의 제출 상태(진행 중·결과 문구)를 관리한다.
function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null) // { kind: 'ok' | 'error', text }

  async function run(request, okText) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await request()
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setMessage({ kind: 'error', text: data?.error ?? '오류가 발생했습니다' })
        return false
      }
      setMessage({ kind: 'ok', text: okText })
      return true
    } catch {
      setMessage({ kind: 'error', text: '서버에 연결하지 못했습니다' })
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, message, run }
}

function FormMessage({ message }) {
  if (!message) return null
  return <p className={message.kind === 'ok' ? styles.ok : styles.error}>{message.text}</p>
}

function jsonRequest(url, method, body) {
  return () => adminFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function PasswordChangeForm() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const ok = await run(jsonRequest('/api/admin/me/password', 'PUT', { currentPassword, newPassword }), '비밀번호를 바꿨습니다')
    if (ok) { setCurrentPassword(''); setNewPassword('') }
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>비밀번호 변경</h2>
      <label className={styles.field}>
        <span className={styles.label}>현재 비밀번호</span>
        <input className={styles.input} type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>새 비밀번호</span>
        <input className={styles.input} type="password" placeholder="8자 이상" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={styles.primaryBtn} disabled={busy}>비밀번호 바꾸기</button>
    </form>
  )
}

function AccountCreateForm() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const name = username.trim()
    const ok = await run(jsonRequest('/api/admin/accounts', 'POST', { username: name, password }), `${name} 계정을 만들었습니다`)
    if (ok) { setUsername(''); setPassword('') }
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>계정 만들기</h2>
      <label className={styles.field}>
        <span className={styles.label}>새 계정 아이디</span>
        <input className={styles.input} value={username} onChange={e => setUsername(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>초기 비밀번호</span>
        <input className={styles.input} type="password" placeholder="8자 이상" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={styles.primaryBtn} disabled={busy}>계정 만들기</button>
    </form>
  )
}

export default function AdminSettings({ profile, onLogout }) {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>설정</h1>
        <p className={styles.subtitle}>계정 정보를 확인하고 로그아웃할 수 있습니다</p>
      </div>
      <div className={styles.content}>
        <div className={styles.card}>
          <div>
            <p className={styles.label}>로그인 계정</p>
            <p className={styles.username}>{profile.username}</p>
          </div>
          <button type="button" className={styles.logoutBtn} onClick={onLogout}>로그아웃</button>
        </div>
        <PasswordChangeForm />
        {profile.isSuper && <AccountCreateForm />}
      </div>
    </div>
  )
}
```

주의: 테스트의 `getByRole('button', { name: '계정 만들기' })`와 heading `'계정 만들기'`는 역할이 달라 충돌하지 않는다.

`src/pages/AdminSettings.module.css`의 `@media` 블록 **위에** 추가:

```css
.formCard {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 480px;
  margin-top: 16px;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border);
  border-radius: var(--admin-r-lg);
  padding: 18px 20px;
}

.formTitle {
  font-size: 14px;
  font-weight: 700;
  color: var(--admin-text);
}

.field {
  display: flex;
  flex-direction: column;
}

.input {
  height: 38px;
  padding: 0 12px;
  border-radius: var(--admin-r-sm);
  border: 1px solid var(--admin-border);
  background: var(--admin-bg);
  font-size: 14px;
  color: var(--admin-text);
}

.primaryBtn {
  height: 38px;
  border-radius: var(--admin-r-sm);
  border: none;
  background: var(--admin-text);
  color: var(--admin-surface);
  font-size: 13px;
  font-weight: 700;
}

.primaryBtn:disabled { opacity: 0.5; }

.ok { font-size: 12px; color: #1a7f37; }

.error { font-size: 12px; color: #d1242f; }
```

`@media (max-width: 767px)` 블록 안에 추가: `.formCard { max-width: none; }`

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/pages/AdminSettings.test.jsx src/pages/AdminDashboard.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/AdminSettings.jsx src/pages/AdminSettings.module.css src/pages/AdminSettings.test.jsx
git commit -m "feat: add password change and master account creation to admin settings"
```

---

### Task 12: 관리자 랭킹 조회에 토큰 붙이기

**Files:** Modify `src/pages/AdminRankingView.jsx`, `src/pages/AdminClassDashboard.jsx`, `src/pages/AdminAllResults.jsx`, `src/pages/AdminAllResults.test.jsx`, `src/pages/AdminClassDashboard.test.jsx`

- [ ] **Step 1: 테스트 기대값 수정 (먼저 실패하게)**

`src/pages/AdminAllResults.test.jsx:43`:

```js
    expect(fetch).toHaveBeenCalledWith('/api/rankings?includeOfficial=1', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Bearer /) }),
    }))
```

`src/pages/AdminClassDashboard.test.jsx:157`:

```js
    expect(global.fetch).toHaveBeenCalledWith('/api/rankings?classId=class-1', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Bearer /) }),
    }))
```

`src/pages/AdminRankingView.test.jsx`의 `describe('AdminRankingView', ...)` 블록 안 마지막에 추가 (파일에 이미 있는 `renderView()`와 `waitFor` import를 쓴다):

```js
  it('랭킹을 관리자 토큰과 함께 요청한다 (실명 조회)', async () => {
    mockViewport(1280)
    renderView()
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/rankings\?/),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Bearer /) }) }),
    ))
  })
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/pages/AdminAllResults.test.jsx src/pages/AdminClassDashboard.test.jsx src/pages/AdminRankingView.test.jsx`
Expected: FAIL — 세 테스트 모두 두 번째 인자가 없어 불일치

- [ ] **Step 3: 구현**

`src/pages/AdminRankingView.jsx`: import 목록에 `import { adminFetch } from '../utils/adminAuth'` 추가, 68행 `fetch(\`/api/rankings?${params.toString()}\`)` → `adminFetch(\`/api/rankings?${params.toString()}\`)`.

`src/pages/AdminClassDashboard.jsx` (이미 `adminFetch` import 있음): 81행 `fetch(\`/api/rankings?classId=${encodeURIComponent(classId)}\`)` → `adminFetch(\`/api/rankings?classId=${encodeURIComponent(classId)}\`)`.

`src/pages/AdminAllResults.jsx`: import 목록에 `import { adminFetch } from '../utils/adminAuth'` 추가, 117행 `fetch('/api/rankings?includeOfficial=1')` → `adminFetch('/api/rankings?includeOfficial=1')`.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/pages/AdminAllResults.test.jsx src/pages/AdminClassDashboard.test.jsx src/pages/AdminClassDashboard.mobile.test.jsx src/pages/AdminRankingView.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/AdminRankingView.jsx src/pages/AdminClassDashboard.jsx src/pages/AdminAllResults.jsx src/pages/AdminAllResults.test.jsx src/pages/AdminClassDashboard.test.jsx src/pages/AdminRankingView.test.jsx
git commit -m "feat: send admin token when loading rankings to see real names"
```

---

### Task 13: 전체 검증

- [ ] **Step 1: 전체 테스트**

Run: `npx vitest run`
Expected: 모두 PASS. 실패가 이번 작업과 무관한 기존 수정 파일(작업 트리의 미커밋 변경) 때문이면 그 사실을 기록하고 이번 작업 파일만 확인한다.

- [ ] **Step 2: 빌드**

Run: `npm run build`
Expected: 성공

- [ ] **Step 3: 하드코딩 비밀번호가 남지 않았는지 확인**

Run: `git grep -n "'0000'\|\"0000\"\|dev-secret-change-me" -- server`
Expected: `server/security.js`의 `DEV_JWT_SECRET` 한 줄과 테스트 파일의 비교용 `'0000'`만 나온다.

- [ ] **Step 4: 개발 서버로 화면 확인**

Run: `npm run dev` 후 `http://localhost:5173/admin` 에서:
- 로그인 화면에 회원가입 탭이 없다.
- 마스터로 로그인 → 설정에 "비밀번호 변경", "계정 만들기"가 보인다. 교사 계정에는 "계정 만들기"가 없다.
- 관리자 랭킹 화면에서 실명이 보이고, 로그아웃 상태의 `/ranking`에서는 `김*수` 형태로 보인다.
- 게임 방 입장(소켓 연결)이 정상 동작한다.

- [ ] **Step 5: 배포 체크리스트 전달** (계정 소유자 작업, 코드 아님)

1. Railway 변수: `ADMIN_JWT_SECRET`(32자 이상 무작위, 예: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`), `ALLOWED_ORIGINS`(운영 도메인, 같은 도메인만 쓰면 생략 가능), 필요 시 `MASTER_ADMIN_PASSWORD`.
2. 배포 후 `admin`으로 로그인 → 설정 → 비밀번호 변경.
3. 비밀키가 바뀌어 기존 관리자 로그인은 모두 풀린다. 다시 로그인하도록 안내.
