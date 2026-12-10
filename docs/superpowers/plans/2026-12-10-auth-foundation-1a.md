# 보안 강화 1-A단계 (계정과 인증 기반) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 관리자 전용 JWT 로그인을 `users`(member/teacher/master) + 서버 세션 HttpOnly 쿠키 로그인으로 바꾸고, `/login`·홈페이지 헤더 로그인·마스터 회원 관리를 만든다.

**Architecture:** 서버 인증 코드는 `server/auth/`에 모은다. 저장소는 어댑터(`authDb`) 하나로 감싸서, 운영은 Supabase 어댑터, 테스트는 메모리 어댑터를 쓴다. 기존 관리자 라우트는 `const requireAdmin = requireRole('teacher')` 한 줄로 그대로 동작하게 한다(`req.admin` 호환). 프론트는 `AuthProvider`(`useAuth`)로 로그인 상태를 공유하고, `adminFetch`는 쿠키만 보내도록 바꾼다.

**Tech Stack:** Node 20, Express 5, Supabase(`boardgame` 스키마), bcryptjs, express-rate-limit v8, React 18, react-router-dom 7, vitest, Testing Library

**Spec:** `docs/superpowers/specs/2026-12-10-auth-foundation-1a-design.md`

**설계 대비 조정 (구현 시 반영, 마지막 Task에서 spec에도 적는다):**
1. `user_sessions.last_seen_at`은 쓰는 곳이 없어 만들지 않는다 (YAGNI).
2. `PUT /api/auth/me/password`에서 현재 비밀번호가 틀리면 **400** `{ code: 'WRONG_PASSWORD' }`로 응답한다. 401은 "로그인이 풀렸다"는 뜻으로만 쓰고, 프론트가 401을 받으면 로그인 화면으로 보내기 때문이다.
3. 요청 제한 키 이름: `'ip+username'` → `'ip+login'`(본문 `login`), `'admin'` → `'user'`(`req.user.id`).
4. 세션 만료(401) 처리: `adminFetch`가 401을 받으면 `mv:auth-expired` 이벤트를 보내고, `AuthProvider`가 이를 듣고 로그아웃 상태로 바꾼다. `/admin`은 로그아웃 상태가 되면 `/login?next=/admin`으로 이동한다.

**주의:**
- 작업 트리에 이 작업과 무관한 수정 파일(`src/components/BadgePicker.jsx` 등, `.omc/`)이 있다. 각 Task에 적힌 파일만 `git add` 한다.
- 파일의 기존 줄바꿈(CRLF/LF)을 유지한다.
- 커밋 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙인다.

---

## 파일 구조

| 파일 | 상태 | 역할 |
| --- | --- | --- |
| `supabase/migrations/2026-12-10-users-and-sessions.sql` | 새로 | `admins`→`users`, 역할 열, `user_sessions` |
| `server/auth/memoryDb.js` | 새로 | 테스트용 메모리 어댑터 |
| `server/auth/supabaseDb.js` (+test) | 새로 | 운영용 Supabase 어댑터 (행 변환 함수만 테스트) |
| `server/auth/users.js` (+test) | 새로 | 계정 로직 (`createUserService(db)`) |
| `server/auth/sessions.js` (+test) | 새로 | 세션 로직 + 30초 캐시 (`createSessionStore`) |
| `server/auth/cookies.js` (+test) | 새로 | `mv_session` 쿠키 읽기·쓰기 |
| `server/auth/middleware.js` (+test) | 새로 | `loadSession`, `requireRole`, `requireSameOrigin`, `isStaff` |
| `server/auth/routes.js` (+test) | 새로 | `/api/auth` |
| `server/auth/userAdminRoutes.js` (+test) | 새로 | `/api/admin/users` (마스터) |
| `server/security.js` (+test) | 수정 | 제한 키 이름 변경, `resolveJwtSecret` 제거 |
| `server/index.js` | 수정 | 연결, 기존 JWT 코드 제거 |
| `server/admins.js`, `server/adminAuth.js`, `server/adminAccountRoutes.js` (+tests) | 삭제 | `server/auth/`로 대체 |
| `src/auth/AuthProvider.jsx` (+test) | 새로 | `AuthProvider`, `useAuth`, `TestAuthProvider`, `isStaffRole` |
| `src/pages/LoginPage.jsx` (+test, `.module.css`) | 새로 | `/login` (`AdminLogin` 대체) |
| `src/utils/adminAuth.js` (+test) | 수정 | 쿠키 전송 + 401 이벤트만 |
| `src/pages/AdminDashboard.jsx` (+tests) | 수정 | `useAuth` 기반 접근 분기 |
| `src/pages/AdminSettings.jsx` (+test, css) | 수정 | 비밀번호·이메일·회원 관리 |
| `src/components/admin/UserManagement.jsx` (+test, css) | 새로 | 마스터 회원 관리 |
| `src/features/homepage/components/HeaderAuth.jsx` (+test, css) | 새로 | 헤더 로그인/계정 메뉴 |

---

### Task 1: 마이그레이션 SQL

**Files:** Create `supabase/migrations/2026-12-10-users-and-sessions.sql`

- [ ] **Step 1: 파일 작성**

```sql
-- 1-A단계: 관리자 계정을 통합 회원(users)으로 넓히고 서버 세션 테이블을 만든다.
-- (docs/superpowers/specs/2026-12-10-auth-foundation-1a-design.md)
-- 서버 배포 "전에" 적용한다. 서비스 롤 키로만 접근하므로 RLS 정책은 두지 않는다.

ALTER TABLE boardgame.admins RENAME TO users;

ALTER TABLE boardgame.users ALTER COLUMN username DROP NOT NULL;
ALTER TABLE boardgame.users
  ADD COLUMN email TEXT,
  ADD COLUMN display_name TEXT,
  ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'teacher', 'master')),
  ADD COLUMN deactivated_at TIMESTAMPTZ,
  ADD COLUMN last_login_at TIMESTAMPTZ,
  ADD CONSTRAINT users_login_id_present CHECK (username IS NOT NULL OR email IS NOT NULL);

-- 이메일은 서버가 항상 소문자로 저장한다. 대소문자만 다른 중복도 막는다.
CREATE UNIQUE INDEX users_email_lower_key ON boardgame.users (lower(email)) WHERE email IS NOT NULL;

UPDATE boardgame.users SET role = CASE WHEN is_super THEN 'master' ELSE 'teacher' END;

CREATE TABLE boardgame.user_sessions (
  id TEXT PRIMARY KEY,               -- 쿠키 토큰의 SHA-256(hex). 원본 토큰은 저장하지 않는다
  user_id UUID NOT NULL REFERENCES boardgame.users(id) ON DELETE CASCADE,
  remember BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_sessions_user_id_idx ON boardgame.user_sessions (user_id);
CREATE INDEX user_sessions_expires_at_idx ON boardgame.user_sessions (expires_at);

-- 검증 (적용 후 실행): master 수 = 기존 is_super=true 수, teacher 수 = 나머지
-- SELECT role, count(*) FROM boardgame.users GROUP BY role;
-- SELECT is_super, count(*) FROM boardgame.users GROUP BY is_super;
-- is_super 열은 코드가 role로 모두 옮겨진 뒤 다음 마이그레이션에서 지운다.
```

- [ ] **Step 2: Commit**

```bash
git add supabase/migrations/2026-12-10-users-and-sessions.sql
git commit -m "feat: add users/sessions migration for unified login"
```

---

### Task 2: 저장소 어댑터 (메모리·Supabase)

**Files:** Create `server/auth/memoryDb.js`, `server/auth/supabaseDb.js`, `server/auth/supabaseDb.test.js`

어댑터 계약 (두 구현이 같은 모양을 지킨다). 사용자 객체: `{ id, username, email, displayName, role, passwordHash, deactivatedAt, lastLoginAt, createdAt }`. 세션 객체: `{ id, userId, remember, expiresAt }` (`expiresAt`은 ISO 문자열). 중복은 `{ code: '23505' }` 오류로 던진다.

- [ ] **Step 1: 실패하는 테스트** — `server/auth/supabaseDb.test.js`

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { toUser, toUserRow } from './supabaseDb.js'

describe('toUser', () => {
  it('DB 행을 사용자 객체로 바꾼다', () => {
    expect(toUser({
      id: 'u1', username: 'kim', email: 'a@b.c', display_name: '김', role: 'teacher',
      password_hash: 'h', deactivated_at: null, last_login_at: null, created_at: '2026-01-01',
    })).toEqual({
      id: 'u1', username: 'kim', email: 'a@b.c', displayName: '김', role: 'teacher',
      passwordHash: 'h', deactivatedAt: null, lastLoginAt: null, createdAt: '2026-01-01',
    })
  })

  it('null이면 null', () => {
    expect(toUser(null)).toBeNull()
  })
})

describe('toUserRow', () => {
  it('아는 필드만 열 이름으로 바꾼다', () => {
    expect(toUserRow({ displayName: '김', passwordHash: 'h', deactivatedAt: 'x', id: 'ignored', foo: 1 }))
      .toEqual({ display_name: '김', password_hash: 'h', deactivated_at: 'x' })
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/supabaseDb.test.js`
Expected: FAIL — `Failed to resolve import "./supabaseDb.js"`

- [ ] **Step 3: 구현** — `server/auth/supabaseDb.js`

```js
// 인증 저장소의 Supabase 구현 (boardgame.users, boardgame.user_sessions).
// 로직(users.js, sessions.js)은 이 어댑터 모양만 알고, 테스트는 memoryDb.js를 쓴다.

const USER_COLUMNS = 'id, username, email, display_name, role, password_hash, deactivated_at, last_login_at, created_at'

const USER_FIELD_TO_COLUMN = {
  username: 'username',
  email: 'email',
  displayName: 'display_name',
  role: 'role',
  passwordHash: 'password_hash',
  deactivatedAt: 'deactivated_at',
  lastLoginAt: 'last_login_at',
}

export function toUser(row) {
  if (!row) return null
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    passwordHash: row.password_hash,
    deactivatedAt: row.deactivated_at,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  }
}

export function toUserRow(fields) {
  const row = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key in USER_FIELD_TO_COLUMN) row[USER_FIELD_TO_COLUMN[key]] = value
  }
  return row
}

function toSession(row) {
  if (!row) return null
  return { id: row.id, userId: row.user_id, remember: row.remember, expiresAt: row.expires_at }
}

export function createSupabaseAuthDb(supabase) {
  const users = () => supabase.from('users')
  const sessions = () => supabase.from('user_sessions')

  return {
    async findUserByUsername(username) {
      const { data, error } = await users().select(USER_COLUMNS).eq('username', username).maybeSingle()
      if (error) throw error
      return toUser(data)
    },
    // 이메일은 항상 소문자로 저장하므로 소문자 값으로 정확히 비교한다 (ilike는 %·_가 와일드카드라 쓰지 않는다).
    async findUserByEmail(email) {
      const { data, error } = await users().select(USER_COLUMNS).eq('email', email.toLowerCase()).maybeSingle()
      if (error) throw error
      return toUser(data)
    },
    // uuid 형식이 아니면 PostgREST가 오류를 내므로 "없음"으로 본다.
    async getUserById(id) {
      const { data, error } = await users().select(USER_COLUMNS).eq('id', id).maybeSingle()
      if (error) return null
      return toUser(data)
    },
    async insertUser(fields) {
      const { data, error } = await users().insert(toUserRow(fields)).select(USER_COLUMNS).single()
      if (error) throw error
      return toUser(data)
    },
    async updateUser(id, fields) {
      const { data, error } = await users().update(toUserRow(fields)).eq('id', id).select(USER_COLUMNS).maybeSingle()
      if (error) throw error
      return toUser(data)
    },
    async listUsers() {
      const { data, error } = await users().select(USER_COLUMNS).order('created_at', { ascending: false })
      if (error) throw error
      return data.map(toUser)
    },
    async countActiveMasters() {
      const { count, error } = await users()
        .select('id', { count: 'exact', head: true })
        .eq('role', 'master')
        .is('deactivated_at', null)
      if (error) throw error
      return count ?? 0
    },
    async insertSession(session) {
      const { error } = await sessions().insert({
        id: session.id, user_id: session.userId, remember: session.remember, expires_at: session.expiresAt,
      })
      if (error) throw error
    },
    async getSession(id) {
      const { data, error } = await sessions().select('id, user_id, remember, expires_at').eq('id', id).maybeSingle()
      if (error) throw error
      return toSession(data)
    },
    async deleteSession(id) {
      const { error } = await sessions().delete().eq('id', id)
      if (error) throw error
    },
    async deleteSessionsByUser(userId, exceptId = null) {
      let query = sessions().delete().eq('user_id', userId)
      if (exceptId) query = query.neq('id', exceptId)
      const { error } = await query
      if (error) throw error
    },
    async deleteExpiredSessions(nowIso) {
      const { error } = await sessions().delete().lte('expires_at', nowIso)
      if (error) throw error
    },
  }
}
```

`server/auth/memoryDb.js`:

```js
// 테스트용 인증 저장소. supabaseDb.js와 같은 모양을 지킨다 (중복은 code 23505).

const USER_DEFAULTS = {
  username: null, email: null, displayName: null, role: 'member',
  passwordHash: '', deactivatedAt: null, lastLoginAt: null,
}

function duplicateError() {
  return Object.assign(new Error('duplicate key'), { code: '23505' })
}

export function createMemoryAuthDb() {
  const users = new Map()
  const sessions = new Map()
  let seq = 0

  function assertUnique(candidate, ignoreId) {
    for (const other of users.values()) {
      if (other.id === ignoreId) continue
      if (candidate.username && other.username === candidate.username) throw duplicateError()
      if (candidate.email && other.email && other.email.toLowerCase() === candidate.email.toLowerCase()) throw duplicateError()
    }
  }

  return {
    async findUserByUsername(username) {
      const found = [...users.values()].find(u => u.username === username)
      return found ? { ...found } : null
    },
    async findUserByEmail(email) {
      const found = [...users.values()].find(u => u.email && u.email.toLowerCase() === email.toLowerCase())
      return found ? { ...found } : null
    },
    async getUserById(id) {
      return users.has(id) ? { ...users.get(id) } : null
    },
    async insertUser(fields) {
      seq += 1
      const user = { ...USER_DEFAULTS, ...fields, id: `u${seq}`, createdAt: new Date(Date.UTC(2026, 0, seq)).toISOString() }
      assertUnique(user)
      users.set(user.id, user)
      return { ...user }
    },
    async updateUser(id, fields) {
      if (!users.has(id)) return null
      const next = { ...users.get(id), ...fields }
      assertUnique(next, id)
      users.set(id, next)
      return { ...next }
    },
    async listUsers() {
      return [...users.values()].reverse().map(u => ({ ...u }))
    },
    async countActiveMasters() {
      return [...users.values()].filter(u => u.role === 'master' && !u.deactivatedAt).length
    },
    async insertSession(session) {
      sessions.set(session.id, { ...session })
    },
    async getSession(id) {
      return sessions.has(id) ? { ...sessions.get(id) } : null
    },
    async deleteSession(id) {
      sessions.delete(id)
    },
    async deleteSessionsByUser(userId, exceptId = null) {
      for (const [id, s] of sessions) if (s.userId === userId && id !== exceptId) sessions.delete(id)
    },
    async deleteExpiredSessions(nowIso) {
      for (const [id, s] of sessions) if (s.expiresAt <= nowIso) sessions.delete(id)
    },
    // 테스트에서 저장 상태를 들여다볼 때만 쓴다.
    _sessions: sessions,
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/supabaseDb.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add server/auth/memoryDb.js server/auth/supabaseDb.js server/auth/supabaseDb.test.js
git commit -m "feat: add auth storage adapters (supabase and in-memory)"
```

---

### Task 3: 계정 로직 `users.js`

**Files:** Create `server/auth/users.js`, `server/auth/users.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/users.test.js`

```js
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import bcrypt from 'bcryptjs'
import { createMemoryAuthDb } from './memoryDb.js'
import { createUserService, roleAtLeast, publicUser, isValidEmail } from './users.js'

function setup() {
  const db = createMemoryAuthDb()
  return { db, users: createUserService(db) }
}

describe('roleAtLeast', () => {
  it.each([
    ['master', 'teacher', true],
    ['teacher', 'teacher', true],
    ['member', 'teacher', false],
    ['teacher', 'master', false],
    ['unknown', 'member', false],
  ])('%s >= %s → %s', (role, min, expected) => {
    expect(roleAtLeast(role, min)).toBe(expected)
  })
})

describe('isValidEmail', () => {
  it.each([['a@b.co', true], ['  a@b.co ', true], ['ab.co', false], ['a@b', false], [12, false]])('%s → %s', (v, ok) => {
    expect(isValidEmail(v)).toBe(ok)
  })
})

describe('createUser / verifyLogin', () => {
  it('비밀번호는 해시로 저장하고 이메일은 소문자로 저장한다', async () => {
    const { users } = setup()
    const user = await users.createUser({ email: 'Kim@Example.com', password: 'password-1', role: 'teacher' })
    expect(user.email).toBe('kim@example.com')
    expect(user.passwordHash).not.toBe('password-1')
    expect(await bcrypt.compare('password-1', user.passwordHash)).toBe(true)
  })

  it('아이디로 로그인한다', async () => {
    const { users } = setup()
    await users.createUser({ username: 'kim', password: 'password-1', role: 'teacher' })
    expect((await users.verifyLogin('kim', 'password-1'))?.username).toBe('kim')
  })

  it('@가 있으면 이메일로 찾고 대소문자를 무시한다', async () => {
    const { users } = setup()
    await users.createUser({ email: 'kim@example.com', password: 'password-1' })
    expect((await users.verifyLogin('KIM@example.com', 'password-1'))?.email).toBe('kim@example.com')
  })

  it('비밀번호가 틀리면 null', async () => {
    const { users } = setup()
    await users.createUser({ username: 'kim', password: 'password-1' })
    expect(await users.verifyLogin('kim', 'wrong-password')).toBeNull()
  })

  it('없는 계정이면 null', async () => {
    const { users } = setup()
    expect(await users.verifyLogin('nobody', 'password-1')).toBeNull()
  })

  it('비활성 계정은 비밀번호가 맞아도 null', async () => {
    const { users } = setup()
    const u = await users.createUser({ username: 'kim', password: 'password-1' })
    await users.deactivate(u.id)
    expect(await users.verifyLogin('kim', 'password-1')).toBeNull()
  })

  it('역할을 주지 않으면 teacher로 만든다', async () => {
    const { users } = setup()
    expect((await users.createUser({ username: 'kim', password: 'password-1' })).role).toBe('teacher')
  })
})

describe('verifyPassword', () => {
  it('저장된 최신 해시로 확인한다', async () => {
    const { users } = setup()
    const u = await users.createUser({ username: 'kim', password: 'password-1' })
    await users.updatePassword(u.id, 'password-2')
    expect(await users.verifyPassword(u.id, 'password-1')).toBe(false)
    expect(await users.verifyPassword(u.id, 'password-2')).toBe(true)
  })
})

describe('seedMaster', () => {
  it('비밀번호가 없으면 아무것도 만들지 않는다', async () => {
    const { db, users } = setup()
    await users.seedMaster({ password: '' })
    expect(await db.listUsers()).toEqual([])
  })

  it('admin이 없으면 master로 만든다', async () => {
    const { users } = setup()
    await users.seedMaster({ password: 'strong-password-1' })
    const admin = await users.verifyLogin('admin', 'strong-password-1')
    expect(admin.role).toBe('master')
  })

  it('admin이 이미 있으면 건드리지 않는다', async () => {
    const { users } = setup()
    await users.createUser({ username: 'admin', password: 'existing-pw-1', role: 'master' })
    await users.seedMaster({ password: 'strong-password-1' })
    expect(await users.verifyLogin('admin', 'existing-pw-1')).not.toBeNull()
  })
})

describe('publicUser', () => {
  it('비밀번호 해시 등 내부 값은 빼고 돌려준다', () => {
    expect(publicUser({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', passwordHash: 'h', deactivatedAt: null }))
      .toEqual({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher' })
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/users.test.js`
Expected: FAIL — `Failed to resolve import "./users.js"`

- [ ] **Step 3: 구현** — `server/auth/users.js`

```js
// 계정 로직. 저장소(db)는 supabaseDb.js 또는 memoryDb.js 모양을 따른다.
import bcrypt from 'bcryptjs'

export const ROLES = ['member', 'teacher', 'master']
export const MIN_PASSWORD_LENGTH = 8
const SALT_ROUNDS = 10
const MASTER_USERNAME = 'admin'
// 없는 계정에도 bcrypt 비교를 해서, 응답 시간으로 계정 존재 여부를 알아내지 못하게 한다.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', SALT_ROUNDS)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function roleAtLeast(role, minRole) {
  const rank = ROLES.indexOf(role)
  return rank >= 0 && rank >= ROLES.indexOf(minRole)
}

export function isValidEmail(value) {
  return typeof value === 'string' && EMAIL_PATTERN.test(value.trim())
}

export function normalizeEmail(value) {
  return value.trim().toLowerCase()
}

// 화면·API로 내보내도 되는 값만 담는다.
export function publicUser(user) {
  return {
    id: user.id,
    username: user.username ?? null,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    role: user.role,
  }
}

export function createUserService(db) {
  async function findByLogin(login) {
    const value = login.trim()
    return value.includes('@') ? db.findUserByEmail(normalizeEmail(value)) : db.findUserByUsername(value)
  }

  async function createUser({ username, email, displayName, password, role = 'teacher' }) {
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)
    return db.insertUser({
      username: username?.trim() || null,
      email: email ? normalizeEmail(email) : null,
      displayName: displayName?.trim() || null,
      role,
      passwordHash,
    })
  }

  return {
    // 비밀번호가 맞고 활성 계정이면 사용자, 아니면 null
    async verifyLogin(login, password) {
      const user = await findByLogin(login)
      if (!user || user.deactivatedAt) {
        await bcrypt.compare(password, DUMMY_HASH)
        return null
      }
      return (await bcrypt.compare(password, user.passwordHash)) ? user : null
    },
    // 세션 캐시의 오래된 해시가 아니라 DB의 최신 해시로 확인한다.
    async verifyPassword(userId, password) {
      const user = await db.getUserById(userId)
      if (!user) return false
      return bcrypt.compare(password, user.passwordHash)
    },
    getUser: id => db.getUserById(id),
    createUser,
    updateRole: (id, role) => db.updateUser(id, { role }),
    deactivate: (id, now = new Date()) => db.updateUser(id, { deactivatedAt: now.toISOString() }),
    async updatePassword(id, password) {
      return db.updateUser(id, { passwordHash: await bcrypt.hash(password, SALT_ROUNDS) })
    },
    updateEmail: (id, email) => db.updateUser(id, { email: email ? normalizeEmail(email) : null }),
    touchLastLogin: (id, now = new Date()) => db.updateUser(id, { lastLoginAt: now.toISOString() }),
    listUsers: () => db.listUsers(),
    countActiveMasters: () => db.countActiveMasters(),
    // MASTER_ADMIN_PASSWORD가 있고 admin 계정이 없을 때만 한 번 만든다 (0단계 규칙 유지).
    async seedMaster({ password = process.env.MASTER_ADMIN_PASSWORD } = {}) {
      if (!password) return
      if (await db.findUserByUsername(MASTER_USERNAME)) return
      await createUser({ username: MASTER_USERNAME, password, role: 'master' })
    },
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/users.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/auth/users.js server/auth/users.test.js
git commit -m "feat: add user service with roles and login lookup"
```

---

### Task 4: 세션 로직 `sessions.js`

**Files:** Create `server/auth/sessions.js`, `server/auth/sessions.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/sessions.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'
import { createUserService } from './users.js'
import { createSessionStore, hashToken, SHORT_SESSION_MS, LONG_SESSION_MS } from './sessions.js'

async function setup() {
  const db = createMemoryAuthDb()
  const users = createUserService(db)
  let nowMs = Date.UTC(2026, 11, 10, 9, 0, 0)
  const clock = { now: () => nowMs, advance: ms => { nowMs += ms } }
  const sessions = createSessionStore({ db, users, now: clock.now })
  const user = await users.createUser({ username: 'kim', password: 'password-1' })
  return { db, users, sessions, clock, user }
}

describe('createSession', () => {
  it('DB에는 토큰 원본이 아니라 해시만 저장한다', async () => {
    const { db, sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    expect(db._sessions.has(token)).toBe(false)
    expect(db._sessions.has(hashToken(token))).toBe(true)
  })

  it('유지 체크가 없으면 12시간, 있으면 30일 뒤 만료', async () => {
    const { sessions, user, clock } = await setup()
    const short = await sessions.createSession(user.id)
    const long = await sessions.createSession(user.id, { remember: true })
    expect(short.expiresAt.getTime()).toBe(clock.now() + SHORT_SESSION_MS)
    expect(long.expiresAt.getTime()).toBe(clock.now() + LONG_SESSION_MS)
  })
})

describe('getSessionUser', () => {
  it('유효한 토큰이면 사용자를 돌려준다', async () => {
    const { sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    expect((await sessions.getSessionUser(token))?.id).toBe(user.id)
  })

  it('토큰이 없거나 모르는 값이면 null', async () => {
    const { sessions } = await setup()
    expect(await sessions.getSessionUser(null)).toBeNull()
    expect(await sessions.getSessionUser('unknown')).toBeNull()
  })

  it('만료되면 null', async () => {
    const { sessions, user, clock } = await setup()
    const { token } = await sessions.createSession(user.id)
    clock.advance(SHORT_SESSION_MS + 1)
    expect(await sessions.getSessionUser(token)).toBeNull()
  })

  it('비활성 계정이면 null', async () => {
    const { sessions, users, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    await users.deactivate(user.id)
    await sessions.evictUser(user.id)
    expect(await sessions.getSessionUser(token)).toBeNull()
  })

  it('30초 안에는 캐시를 써서 DB를 다시 읽지 않는다', async () => {
    const { db, sessions, user, clock } = await setup()
    const { token } = await sessions.createSession(user.id)
    const spy = vi.spyOn(db, 'getSession')
    await sessions.getSessionUser(token)
    await sessions.getSessionUser(token)
    expect(spy).toHaveBeenCalledTimes(1)
    clock.advance(30_001)
    await sessions.getSessionUser(token)
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('deleteSession / deleteUserSessions', () => {
  it('삭제하면 캐시가 있어도 즉시 null', async () => {
    const { sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    await sessions.getSessionUser(token)
    await sessions.deleteSession(token)
    expect(await sessions.getSessionUser(token)).toBeNull()
  })

  it('exceptToken을 뺀 그 사용자의 세션을 모두 지운다', async () => {
    const { sessions, user } = await setup()
    const a = await sessions.createSession(user.id)
    const b = await sessions.createSession(user.id)
    await sessions.getSessionUser(b.token)
    await sessions.deleteUserSessions(user.id, { exceptToken: a.token })
    expect(await sessions.getSessionUser(a.token)).not.toBeNull()
    expect(await sessions.getSessionUser(b.token)).toBeNull()
  })
})

describe('pruneExpired', () => {
  it('만료된 세션만 DB에서 지운다', async () => {
    const { db, sessions, user, clock } = await setup()
    await sessions.createSession(user.id)
    const long = await sessions.createSession(user.id, { remember: true })
    clock.advance(SHORT_SESSION_MS + 1)
    await sessions.pruneExpired()
    expect([...db._sessions.keys()]).toEqual([hashToken(long.token)])
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/sessions.test.js`
Expected: FAIL — `Failed to resolve import "./sessions.js"`

- [ ] **Step 3: 구현** — `server/auth/sessions.js`

```js
// 서버 세션. 쿠키에는 무작위 토큰, DB에는 그 SHA-256만 저장한다.
// 요청마다 DB를 읽지 않도록 30초 메모리 캐시를 둔다 (서버 1대 전제). 삭제 함수는 캐시도 함께 지운다.
import crypto from 'node:crypto'

export const SHORT_SESSION_MS = 12 * 60 * 60 * 1000
export const LONG_SESSION_MS = 30 * 24 * 60 * 60 * 1000
const CACHE_TTL_MS = 30_000

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function createSessionStore({ db, users, now = () => Date.now(), cacheTtlMs = CACHE_TTL_MS }) {
  const cache = new Map() // sessionId → { user, expiresAtMs, cachedAtMs }

  function evictWhere(predicate) {
    for (const [id, entry] of cache) if (predicate(id, entry)) cache.delete(id)
  }

  return {
    async createSession(userId, { remember = false } = {}) {
      const token = crypto.randomBytes(32).toString('base64url')
      const expiresAt = new Date(now() + (remember ? LONG_SESSION_MS : SHORT_SESSION_MS))
      await db.insertSession({ id: hashToken(token), userId, remember, expiresAt: expiresAt.toISOString() })
      return { token, expiresAt }
    },

    async getSessionUser(token) {
      if (!token) return null
      const id = hashToken(token)
      const hit = cache.get(id)
      if (hit && now() - hit.cachedAtMs < cacheTtlMs) return now() < hit.expiresAtMs ? hit.user : null

      const session = await db.getSession(id)
      const expiresAtMs = session ? Date.parse(session.expiresAt) : 0
      if (!session || expiresAtMs <= now()) {
        cache.delete(id)
        return null
      }
      const user = await users.getUser(session.userId)
      if (!user || user.deactivatedAt) {
        cache.delete(id)
        return null
      }
      cache.set(id, { user, expiresAtMs, cachedAtMs: now() })
      return user
    },

    async deleteSession(token) {
      const id = hashToken(token)
      cache.delete(id)
      await db.deleteSession(id)
    },

    async deleteUserSessions(userId, { exceptToken } = {}) {
      const exceptId = exceptToken ? hashToken(exceptToken) : null
      evictWhere((id, entry) => entry.user.id === userId && id !== exceptId)
      await db.deleteSessionsByUser(userId, exceptId)
    },

    // 세션은 두고 캐시된 사용자 정보만 버린다 (이메일 변경 등 정보가 바뀐 뒤).
    async evictUser(userId) {
      evictWhere((_id, entry) => entry.user.id === userId)
    },

    async pruneExpired() {
      await db.deleteExpiredSessions(new Date(now()).toISOString())
    },
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/sessions.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/auth/sessions.js server/auth/sessions.test.js
git commit -m "feat: add server session store with short cache"
```

---

### Task 5: 쿠키 `cookies.js`

**Files:** Create `server/auth/cookies.js`, `server/auth/cookies.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/cookies.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { readSessionToken, setSessionCookie, clearSessionCookie, SESSION_COOKIE } from './cookies.js'

describe('readSessionToken', () => {
  it('Cookie 헤더에서 mv_session 값을 읽는다', () => {
    expect(readSessionToken({ headers: { cookie: 'a=1; mv_session=abc%2Bdef; b=2' } })).toBe('abc+def')
  })

  it('없으면 null', () => {
    expect(readSessionToken({ headers: {} })).toBeNull()
    expect(readSessionToken({ headers: { cookie: 'a=1' } })).toBeNull()
  })

  it('잘못된 인코딩이면 null', () => {
    expect(readSessionToken({ headers: { cookie: 'mv_session=%E0%A4%A' } })).toBeNull()
  })
})

describe('setSessionCookie / clearSessionCookie', () => {
  it('HttpOnly·SameSite=Lax·Path=/와 maxAge로 쿠키를 건다', () => {
    const res = { cookie: vi.fn(), clearCookie: vi.fn() }
    setSessionCookie(res, 'tok', { maxAgeMs: 1000, secure: true })
    expect(res.cookie).toHaveBeenCalledWith(SESSION_COOKIE, 'tok', {
      httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 1000,
    })
  })

  it('같은 속성으로 쿠키를 지운다', () => {
    const res = { cookie: vi.fn(), clearCookie: vi.fn() }
    clearSessionCookie(res, { secure: false })
    expect(res.clearCookie).toHaveBeenCalledWith(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: false, path: '/' })
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/cookies.test.js`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `server/auth/cookies.js`

```js
// 로그인 세션 쿠키. 스크립트가 읽지 못하게 HttpOnly, 다른 사이트 요청에 실리지 않게 SameSite=Lax.
export const SESSION_COOKIE = 'mv_session'

function baseOptions(secure) {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/' }
}

export function readSessionToken(req) {
  const header = req.headers?.cookie
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

export function setSessionCookie(res, token, { maxAgeMs, secure }) {
  res.cookie(SESSION_COOKIE, token, { ...baseOptions(secure), maxAge: maxAgeMs })
}

export function clearSessionCookie(res, { secure }) {
  res.clearCookie(SESSION_COOKIE, baseOptions(secure))
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/cookies.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/auth/cookies.js server/auth/cookies.test.js
git commit -m "feat: add session cookie helpers"
```

---

### Task 6: 미들웨어 `middleware.js`

**Files:** Create `server/auth/middleware.js`, `server/auth/middleware.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/middleware.test.js`

```js
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createAuthMiddleware, requireRole, requireSameOrigin, isStaff, toAdminContext } from './middleware.js'

function mockRes() {
  return {
    statusCode: null, body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}

const TEACHER = { id: 't1', username: 'kim', email: null, role: 'teacher' }
const MASTER = { id: 'm1', username: null, email: 'boss@x.com', role: 'master' }
const MEMBER = { id: 'p1', username: 'parent', email: null, role: 'member' }

describe('loadSession', () => {
  it('쿠키 토큰으로 req.user를 채운다', async () => {
    const sessions = { getSessionUser: vi.fn(async t => (t === 'tok' ? TEACHER : null)) }
    const { loadSession } = createAuthMiddleware({ sessions })
    const req = { headers: { cookie: 'mv_session=tok' } }
    const next = vi.fn()
    await loadSession(req, {}, next)
    expect(req.user).toEqual(TEACHER)
    expect(req.sessionToken).toBe('tok')
    expect(next).toHaveBeenCalled()
  })

  it('쿠키가 없으면 user는 null', async () => {
    const sessions = { getSessionUser: vi.fn() }
    const { loadSession } = createAuthMiddleware({ sessions })
    const req = { headers: {} }
    await loadSession(req, {}, vi.fn())
    expect(req.user).toBeNull()
    expect(sessions.getSessionUser).not.toHaveBeenCalled()
  })

  it('세션 조회가 실패해도 요청은 비로그인으로 계속된다', async () => {
    const sessions = { getSessionUser: vi.fn(async () => { throw new Error('db down') }) }
    const { loadSession } = createAuthMiddleware({ sessions })
    const req = { headers: { cookie: 'mv_session=tok' } }
    const next = vi.fn()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await loadSession(req, {}, next)
    expect(req.user).toBeNull()
    expect(next).toHaveBeenCalled()
  })
})

describe('requireRole', () => {
  it('비로그인이면 401 AUTH_REQUIRED', () => {
    const res = mockRes()
    requireRole('teacher')({ user: null }, res, vi.fn())
    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('AUTH_REQUIRED')
  })

  it('역할이 부족하면 403', () => {
    const res = mockRes()
    const next = vi.fn()
    requireRole('teacher')({ user: MEMBER }, res, next)
    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('teacher 이상이면 통과하고 기존 라우트용 req.admin을 채운다', () => {
    const req = { user: MASTER }
    const next = vi.fn()
    requireRole('teacher')(req, mockRes(), next)
    expect(next).toHaveBeenCalled()
    expect(req.admin).toEqual({ adminId: 'm1', username: 'boss@x.com', isSuper: true })
  })

  it('member 경로는 member도 통과하고 req.admin은 채우지 않는다', () => {
    const req = { user: MEMBER }
    const next = vi.fn()
    requireRole('member')(req, mockRes(), next)
    expect(next).toHaveBeenCalled()
    expect(req.admin).toBeUndefined()
  })
})

describe('toAdminContext / isStaff', () => {
  it('아이디가 없으면 이메일을 username 자리에 쓴다', () => {
    expect(toAdminContext(TEACHER)).toEqual({ adminId: 't1', username: 'kim', isSuper: false })
  })

  it('teacher 이상만 staff', () => {
    expect(isStaff({ user: TEACHER })).toBe(true)
    expect(isStaff({ user: MEMBER })).toBe(false)
    expect(isStaff({ user: null })).toBe(false)
  })
})

describe('requireSameOrigin', () => {
  const guard = requireSameOrigin(['http://localhost:5173'])

  it('GET은 Origin과 관계없이 통과', () => {
    const next = vi.fn()
    guard({ method: 'GET', headers: { origin: 'https://evil.com', host: 'app.com' } }, mockRes(), next)
    expect(next).toHaveBeenCalled()
  })

  it('Origin이 없는 POST는 통과', () => {
    const next = vi.fn()
    guard({ method: 'POST', headers: { host: 'app.com' } }, mockRes(), next)
    expect(next).toHaveBeenCalled()
  })

  it('같은 도메인 POST는 통과', () => {
    const next = vi.fn()
    guard({ method: 'POST', headers: { origin: 'https://app.com', host: 'app.com' } }, mockRes(), next)
    expect(next).toHaveBeenCalled()
  })

  it('다른 도메인 POST는 403', () => {
    const res = mockRes()
    guard({ method: 'DELETE', headers: { origin: 'https://evil.com', host: 'app.com' } }, res, vi.fn())
    expect(res.statusCode).toBe(403)
    expect(res.body.code).toBe('BAD_ORIGIN')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/middleware.test.js`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `server/auth/middleware.js`

```js
// 요청 인증 미들웨어. loadSession은 /api 전체에 붙이고, 역할 검사는 라우트마다 붙인다.
import { readSessionToken } from './cookies.js'
import { roleAtLeast } from './users.js'
import { isOriginAllowed } from '../security.js'

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// 기존 관리자 라우트(수업·방·EFTI·클랜)가 쓰던 req.admin 모양
export function toAdminContext(user) {
  return { adminId: user.id, username: user.username ?? user.email, isSuper: user.role === 'master' }
}

export function isStaff(req) {
  return Boolean(req.user && roleAtLeast(req.user.role, 'teacher'))
}

export function createAuthMiddleware({ sessions }) {
  async function loadSession(req, _res, next) {
    req.sessionToken = readSessionToken(req)
    req.user = null
    if (req.sessionToken) {
      try {
        req.user = await sessions.getSessionUser(req.sessionToken)
      } catch (err) {
        console.error('session lookup error:', err)
      }
    }
    next()
  }
  return { loadSession }
}

export function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
    if (!roleAtLeast(req.user.role, minRole)) return res.status(403).json({ error: '권한이 없습니다', code: 'FORBIDDEN' })
    if (roleAtLeast(req.user.role, 'teacher')) req.admin = toAdminContext(req.user)
    next()
  }
}

// 쿠키 로그인을 다른 사이트가 이용하지 못하게(CSRF), 상태를 바꾸는 요청은 우리 화면에서 온 것만 받는다.
export function requireSameOrigin(allowedOrigins) {
  return (req, res, next) => {
    if (!UNSAFE_METHODS.has(req.method)) return next()
    if (isOriginAllowed(req.headers.origin, allowedOrigins, req.headers.host)) return next()
    res.status(403).json({ error: '허용되지 않은 요청입니다', code: 'BAD_ORIGIN' })
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth/middleware.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/auth/middleware.js server/auth/middleware.test.js
git commit -m "feat: add session, role and same-origin middleware"
```

---

### Task 7: `/api/auth` 라우터와 제한 키 변경

**Files:** Create `server/auth/routes.js`, `server/auth/routes.test.js`, `server/auth/testing/startAuthApp.js`; Modify `server/security.js`

- [ ] **Step 1: 제한 키 변경** — `server/security.js`의 `createLimiter` 안 `keyGenerator`를 다음으로 바꾸고, 함수 위 주석의 키 목록도 `'ip'`, `'ip+login'`(본문 `login`), `'user'`(`req.user.id`, 없으면 IP)로 고친다:

```js
    keyGenerator: req => {
      const ip = ipKeyGenerator(req.ip ?? '')
      if (key === 'ip+login') {
        const login = String(req.body?.login ?? '').trim().toLowerCase()
        return `${ip}|${login}`
      }
      if (key === 'user' && req.user?.id != null) return `user:${req.user.id}`
      return ip
    },
```

Run: `git grep -n "'ip+username'\|key: 'admin'" -- server`
Expected: `server/index.js`와 `server/adminAccountRoutes.test.js`에서만 나온다 (둘 다 Task 9에서 바뀌거나 삭제된다).

- [ ] **Step 2: 테스트용 앱 도우미** — `server/auth/testing/startAuthApp.js`

```js
// 라우터 테스트용: 메모리 저장소로 실제 미들웨어·라우터를 띄우고, 쿠키를 다루는 요청 함수를 준다.
import express from 'express'
import { once } from 'node:events'
import { createMemoryAuthDb } from '../memoryDb.js'
import { createUserService } from '../users.js'
import { createSessionStore } from '../sessions.js'
import { createAuthMiddleware, requireSameOrigin } from '../middleware.js'
import { createAuthRouter } from '../routes.js'
import { createUserAdminRouter } from '../userAdminRoutes.js'

const pass = (_req, _res, next) => next()

export async function startAuthApp({ loginLimiters = [], passwordLimiter = pass, accountLimiter = pass } = {}) {
  const db = createMemoryAuthDb()
  const users = createUserService(db)
  const sessions = createSessionStore({ db, users })
  const { loadSession } = createAuthMiddleware({ sessions })

  const app = express()
  app.use(express.json())
  app.use('/api', loadSession)
  app.use('/api', requireSameOrigin(['http://localhost:5173']))
  app.use('/api/auth', createAuthRouter({ users, sessions, secureCookies: false, loginLimiters, passwordLimiter }))
  app.use('/api/admin/users', createUserAdminRouter({ users, sessions, accountLimiter }))

  const server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`

  async function request(method, path, { body, cookie, origin } = {}) {
    const headers = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (cookie) headers.Cookie = cookie
    if (origin) headers.Origin = origin
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    const setCookies = res.headers.getSetCookie()
    return {
      status: res.status,
      body: text.startsWith('{') ? JSON.parse(text) : null,
      setCookies,
      // "mv_session=값" 형태. 쿠키를 지운 응답이면 값이 빈 문자열이다.
      cookie: setCookies.map(c => c.split(';')[0]).find(c => c.startsWith('mv_session=')) ?? null,
    }
  }

  async function loginAs({ role = 'teacher', username, email, password = 'password-1', remember = false } = {}) {
    const name = username ?? (email ? undefined : `${role}-${Math.random().toString(36).slice(2, 8)}`)
    const user = await users.createUser({ username: name, email, password, role })
    const res = await request('POST', '/api/auth/login', { body: { login: name ?? email, password, remember } })
    return { user, cookie: res.cookie }
  }

  return { request, loginAs, users, sessions, db, close: () => server.close() }
}
```

- [ ] **Step 3: 실패하는 테스트** — `server/auth/routes.test.js`

```js
// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'
import { createLimiter } from '../security.js'

let app
afterEach(() => app?.close())

describe('POST /api/auth/login', () => {
  it('아이디로 로그인하면 HttpOnly 쿠키(12시간)와 사용자 정보를 준다', async () => {
    app = await startAuthApp()
    await app.users.createUser({ username: 'kim', displayName: '김선생', password: 'password-1' })
    const res = await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    expect(res.status).toBe(200)
    expect(res.body.user).toEqual({ id: expect.any(String), username: 'kim', email: null, displayName: '김선생', role: 'teacher' })
    const cookie = res.setCookies.find(c => c.startsWith('mv_session='))
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).toMatch(/Max-Age=43200/)
  })

  it('remember=true면 30일 쿠키', async () => {
    app = await startAuthApp()
    await app.users.createUser({ email: 'kim@x.com', password: 'password-1' })
    const res = await app.request('POST', '/api/auth/login', { body: { login: 'KIM@x.com', password: 'password-1', remember: true } })
    expect(res.status).toBe(200)
    expect(res.setCookies.find(c => c.startsWith('mv_session='))).toMatch(/Max-Age=2592000/)
  })

  it('틀리면 401, 문자열이 아니면 400', async () => {
    app = await startAuthApp()
    await app.users.createUser({ username: 'kim', password: 'password-1' })
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'nope' } })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 1, password: 'x' } })).status).toBe(400)
  })

  it('같은 로그인값으로 6번째 실패하면 429', async () => {
    app = await startAuthApp({ loginLimiters: [createLimiter({ key: 'ip+login' })] })
    const statuses = []
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'nope' } })).status)
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
  })

  it('다른 사이트에서 온 로그인 요청은 403', async () => {
    app = await startAuthApp()
    const res = await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'x' }, origin: 'https://evil.com' })
    expect(res.status).toBe(403)
  })
})

describe('GET /api/auth/me, POST /api/auth/logout', () => {
  it('로그인 쿠키로 내 정보를 보고, 로그아웃하면 401', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.username).toBe('kim')
    const out = await app.request('POST', '/api/auth/logout', { cookie })
    expect(out.status).toBe(204)
    expect(out.cookie).toBe('mv_session=')
    expect((await app.request('GET', '/api/auth/me', { cookie })).status).toBe(401)
  })

  it('쿠키 없이 로그아웃해도 204', async () => {
    app = await startAuthApp()
    expect((await app.request('POST', '/api/auth/logout')).status).toBe(204)
  })
})

describe('PUT /api/auth/me/password', () => {
  it('바꾸면 이 세션은 유지되고 다른 세션은 끊긴다', async () => {
    app = await startAuthApp()
    const { cookie: first } = await app.loginAs({ username: 'kim' })
    const second = (await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })).cookie
    const res = await app.request('PUT', '/api/auth/me/password', {
      cookie: first, body: { currentPassword: 'password-1', newPassword: 'password-2' },
    })
    expect(res.status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie: first })).status).toBe(200)
    expect((await app.request('GET', '/api/auth/me', { cookie: second })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-2' } })).status).toBe(200)
  })

  it('현재 비밀번호가 틀리면 400 WRONG_PASSWORD (401 아님)', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/password', { cookie, body: { currentPassword: 'nope', newPassword: 'password-2' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('WRONG_PASSWORD')
  })

  it('새 비밀번호가 8자 미만이면 400, 비로그인이면 401', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/password', { cookie, body: { currentPassword: 'password-1', newPassword: 'short' } })).status).toBe(400)
    expect((await app.request('PUT', '/api/auth/me/password', { body: { currentPassword: 'a', newPassword: 'password-2' } })).status).toBe(401)
  })
})

describe('PUT /api/auth/me/email', () => {
  it('이메일을 등록하면 소문자로 저장하고 /me에 바로 반영된다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('GET', '/api/auth/me', { cookie }) // 캐시를 채운다
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'Kim@X.com' } })
    expect(res.status).toBe(200)
    expect(res.body.user.email).toBe('kim@x.com')
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.email).toBe('kim@x.com')
  })

  it('형식이 틀리면 400, 중복이면 409', async () => {
    app = await startAuthApp()
    await app.users.createUser({ email: 'taken@x.com', password: 'password-1' })
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'bad' } })).status).toBe(400)
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'TAKEN@x.com' } })).status).toBe(409)
  })

  it('아이디가 없는 계정은 이메일을 지울 수 없다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'only@x.com' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })).status).toBe(400)
  })

  it('아이디가 있으면 빈 값으로 이메일을 지운다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })
    expect(res.status).toBe(200)
    expect(res.body.user.email).toBeNull()
  })
})
```

- [ ] **Step 4: 실패 확인**

Run: `npx vitest run server/auth/routes.test.js`
Expected: FAIL — `./routes.js`(및 `./userAdminRoutes.js`) import 실패. `userAdminRoutes.js`는 Task 8에서 만든다 — 이 Task에서는 임시로 아래 최소 파일을 만든다:

```js
// Task 8에서 완성한다.
import express from 'express'
export function createUserAdminRouter() {
  return express.Router()
}
```

- [ ] **Step 5: 구현** — `server/auth/routes.js`

```js
// /api/auth: 로그인·로그아웃·내 정보·내 비밀번호·내 이메일.
import express from 'express'
import { publicUser, isValidEmail, MIN_PASSWORD_LENGTH } from './users.js'
import { requireRole } from './middleware.js'
import { setSessionCookie, clearSessionCookie } from './cookies.js'
import { SHORT_SESSION_MS, LONG_SESSION_MS } from './sessions.js'

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0
}

// 주입 항목:
//   users, sessions   users.js / sessions.js 서비스
//   secureCookies     운영(HTTPS)에서 true
//   loginLimiters     /login에 순서대로 적용할 미들웨어 배열
//   passwordLimiter   /me/password용 (계정 기준)
export function createAuthRouter({ users, sessions, secureCookies, loginLimiters, passwordLimiter }) {
  const router = express.Router()

  router.post('/login', ...loginLimiters, async (req, res) => {
    const { login, password, remember } = req.body ?? {}
    if (!isNonEmptyString(login) || !isNonEmptyString(password)) {
      return res.status(400).json({ error: '아이디(이메일)와 비밀번호를 입력해주세요' })
    }
    const user = await users.verifyLogin(login, password)
    if (!user) return res.status(401).json({ error: '아이디(이메일) 또는 비밀번호가 올바르지 않습니다' })
    const keep = remember === true
    const { token } = await sessions.createSession(user.id, { remember: keep })
    await users.touchLastLogin(user.id)
    // 쿠키 수명은 서버 세션 수명과 같은 상수로 준다 (계산하면 몇 ms 차이로 초 단위가 하나 줄어든다).
    setSessionCookie(res, token, { maxAgeMs: keep ? LONG_SESSION_MS : SHORT_SESSION_MS, secure: secureCookies })
    res.json({ user: publicUser(user) })
  })

  router.post('/logout', async (req, res) => {
    if (req.sessionToken) await sessions.deleteSession(req.sessionToken)
    clearSessionCookie(res, { secure: secureCookies })
    res.status(204).end()
  })

  router.get('/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
    res.json({ user: publicUser(req.user) })
  })

  router.put('/me/password', requireRole('member'), passwordLimiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {}
    if (!isNonEmptyString(currentPassword)) return res.status(400).json({ error: '현재 비밀번호를 입력해주세요' })
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    // 401은 "로그인이 풀렸다"는 뜻으로만 쓴다. 비밀번호가 틀린 것은 400.
    if (!(await users.verifyPassword(req.user.id, currentPassword))) {
      return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' })
    }
    await users.updatePassword(req.user.id, newPassword)
    await sessions.deleteUserSessions(req.user.id, { exceptToken: req.sessionToken })
    await sessions.evictUser(req.user.id)
    res.status(204).end()
  })

  router.put('/me/email', requireRole('member'), async (req, res) => {
    const { email } = req.body ?? {}
    if (email === '') {
      if (!req.user.username) return res.status(400).json({ error: '아이디가 없는 계정은 이메일을 지울 수 없습니다' })
    } else if (!isValidEmail(email)) {
      return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    }
    try {
      const updated = await users.updateEmail(req.user.id, email || null)
      await sessions.evictUser(req.user.id)
      res.json({ user: publicUser(updated) })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 사용 중인 이메일입니다' })
      throw err
    }
  })

  return router
}
```

- [ ] **Step 6: 통과 확인**

Run: `npx vitest run server/auth/routes.test.js server/security.test.js`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add server/auth/routes.js server/auth/routes.test.js server/auth/testing/startAuthApp.js server/auth/userAdminRoutes.js server/security.js
git commit -m "feat: add /api/auth routes with cookie sessions"
```

---

### Task 8: `/api/admin/users` (마스터 회원 관리)

**Files:** Modify `server/auth/userAdminRoutes.js` (Task 7의 임시 파일 교체); Create `server/auth/userAdminRoutes.test.js`

- [ ] **Step 1: 실패하는 테스트** — `server/auth/userAdminRoutes.test.js`

```js
// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'

let app
afterEach(() => app?.close())

describe('접근 권한', () => {
  it('비로그인 401, teacher 403, master 200', async () => {
    app = await startAuthApp()
    const { cookie: teacher } = await app.loginAs({ role: 'teacher' })
    const { cookie: master } = await app.loginAs({ role: 'master' })
    expect((await app.request('GET', '/api/admin/users')).status).toBe(401)
    expect((await app.request('GET', '/api/admin/users', { cookie: teacher })).status).toBe(403)
    const res = await app.request('GET', '/api/admin/users', { cookie: master })
    expect(res.status).toBe(200)
    expect(res.body.users).toHaveLength(2)
    expect(res.body.users[0]).not.toHaveProperty('passwordHash')
    expect(res.body.users[0]).toHaveProperty('lastLoginAt')
  })
})

describe('POST /api/admin/users', () => {
  it('아이디 또는 이메일로 계정을 만든다 (기본 teacher)', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const res = await app.request('POST', '/api/admin/users', { cookie, body: { email: 'New@x.com', displayName: '새선생', password: 'password-1' } })
    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({ email: 'new@x.com', displayName: '새선생', role: 'teacher' })
  })

  it('아이디·이메일이 둘 다 없거나, 이메일 형식이 틀리거나, 비밀번호가 짧거나, 역할이 이상하면 400', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const bad = [
      { password: 'password-1' },
      { email: 'bad', password: 'password-1' },
      { username: 'lee', password: 'short' },
      { username: 'lee', password: 'password-1', role: 'king' },
      { username: 123, password: 'password-1' },
    ]
    for (const body of bad) {
      expect((await app.request('POST', '/api/admin/users', { cookie, body })).status).toBe(400)
    }
  })

  it('중복이면 409', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'boss' })
    expect((await app.request('POST', '/api/admin/users', { cookie, body: { username: 'boss', password: 'password-1' } })).status).toBe(409)
  })
})

describe('PATCH /api/admin/users/:id', () => {
  it('역할을 바꾸면 그 계정 세션이 끊긴다', async () => {
    app = await startAuthApp()
    const { cookie: master } = await app.loginAs({ role: 'master' })
    const { user, cookie: teacher } = await app.loginAs({ role: 'teacher' })
    const res = await app.request('PATCH', `/api/admin/users/${user.id}`, { cookie: master, body: { role: 'member' } })
    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe('member')
    expect((await app.request('GET', '/api/auth/me', { cookie: teacher })).status).toBe(401)
  })

  it('마지막 활성 master는 강등할 수 없다 (409)', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ role: 'master' })
    expect((await app.request('PATCH', `/api/admin/users/${user.id}`, { cookie, body: { role: 'teacher' } })).status).toBe(409)
  })

  it('잘못된 역할 400, 없는 계정 404', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const { user } = await app.loginAs({ role: 'teacher' })
    expect((await app.request('PATCH', `/api/admin/users/${user.id}`, { cookie, body: { role: 'x' } })).status).toBe(400)
    expect((await app.request('PATCH', '/api/admin/users/nope', { cookie, body: { role: 'member' } })).status).toBe(404)
  })
})

describe('DELETE /api/admin/users/:id', () => {
  it('비활성화하면 세션이 끊기고 로그인도 안 된다', async () => {
    app = await startAuthApp()
    const { cookie: master } = await app.loginAs({ role: 'master' })
    const { user, cookie: teacher } = await app.loginAs({ role: 'teacher', username: 'lee' })
    expect((await app.request('DELETE', `/api/admin/users/${user.id}`, { cookie: master })).status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie: teacher })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'lee', password: 'password-1' } })).status).toBe(401)
    const list = (await app.request('GET', '/api/admin/users', { cookie: master })).body.users
    expect(list.find(u => u.id === user.id).deactivatedAt).toEqual(expect.any(String))
  })

  it('자기 자신은 비활성화할 수 없다 (400)', async () => {
    app = await startAuthApp()
    const { user: me, cookie } = await app.loginAs({ role: 'master' })
    expect((await app.request('DELETE', `/api/admin/users/${me.id}`, { cookie })).status).toBe(400)
  })

  it('활성 master가 둘 이상이면 다른 master를 비활성화할 수 있다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const other = await app.users.createUser({ username: 'm2', password: 'password-1', role: 'master' })
    expect((await app.request('DELETE', `/api/admin/users/${other.id}`, { cookie })).status).toBe(204)
  })

  it('없는 계정은 404', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    expect((await app.request('DELETE', '/api/admin/users/nope', { cookie })).status).toBe(404)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run server/auth/userAdminRoutes.test.js`
Expected: FAIL — 임시 라우터라 404 등으로 실패

- [ ] **Step 3: 구현** — `server/auth/userAdminRoutes.js` 전체 교체

```js
// /api/admin/users: 마스터 전용 회원 관리 (목록·생성·역할 변경·비활성화).
import express from 'express'
import { publicUser, isValidEmail, ROLES, MIN_PASSWORD_LENGTH } from './users.js'
import { requireRole } from './middleware.js'

function adminView(user) {
  return {
    ...publicUser(user),
    createdAt: user.createdAt ?? null,
    lastLoginAt: user.lastLoginAt ?? null,
    deactivatedAt: user.deactivatedAt ?? null,
  }
}

function optionalString(v) {
  return v === undefined || v === null || v === '' || typeof v === 'string'
}

async function isLastActiveMaster(users, target) {
  if (target.role !== 'master' || target.deactivatedAt) return false
  return (await users.countActiveMasters()) <= 1
}

export function createUserAdminRouter({ users, sessions, accountLimiter }) {
  const router = express.Router()
  router.use(requireRole('master'))

  router.get('/', async (_req, res) => {
    res.json({ users: (await users.listUsers()).map(adminView) })
  })

  router.post('/', accountLimiter, async (req, res) => {
    const { username, email, displayName, password, role = 'teacher' } = req.body ?? {}
    if (!optionalString(username) || !optionalString(email) || !optionalString(displayName)) {
      return res.status(400).json({ error: '입력 형식이 올바르지 않습니다' })
    }
    if (!username?.trim() && !email?.trim()) return res.status(400).json({ error: '아이디나 이메일 중 하나를 입력해주세요' })
    if (email?.trim() && !isValidEmail(email)) return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    if (!ROLES.includes(role)) return res.status(400).json({ error: '역할이 올바르지 않습니다' })
    try {
      const created = await users.createUser({ username, email: email?.trim() || null, displayName, password, role })
      res.status(201).json({ user: adminView(created) })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 사용 중인 아이디 또는 이메일입니다' })
      throw err
    }
  })

  router.patch('/:id', async (req, res) => {
    const { role } = req.body ?? {}
    if (!ROLES.includes(role)) return res.status(400).json({ error: '역할이 올바르지 않습니다' })
    const target = await users.getUser(req.params.id)
    if (!target) return res.status(404).json({ error: '계정을 찾을 수 없습니다' })
    if (role !== 'master' && (await isLastActiveMaster(users, target))) {
      return res.status(409).json({ error: '마지막 마스터는 강등할 수 없습니다' })
    }
    const updated = await users.updateRole(target.id, role)
    await sessions.deleteUserSessions(target.id)
    res.json({ user: adminView(updated) })
  })

  router.delete('/:id', async (req, res) => {
    if (req.params.id === req.user.id) return res.status(400).json({ error: '자기 계정은 비활성화할 수 없습니다' })
    const target = await users.getUser(req.params.id)
    if (!target) return res.status(404).json({ error: '계정을 찾을 수 없습니다' })
    if (await isLastActiveMaster(users, target)) return res.status(409).json({ error: '마지막 마스터는 비활성화할 수 없습니다' })
    await users.deactivate(target.id)
    await sessions.deleteUserSessions(target.id)
    res.status(204).end()
  })

  return router
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run server/auth`
Expected: PASS (모든 auth 테스트)

- [ ] **Step 5: Commit**

```bash
git add server/auth/userAdminRoutes.js server/auth/userAdminRoutes.test.js
git commit -m "feat: add master user management API"
```

---

### Task 9: 서버 연결과 기존 JWT 코드 제거

**Files:** Modify `server/index.js`, `server/security.js`, `server/security.test.js`, `package.json`, `package-lock.json`; Delete `server/admins.js`, `server/admins.test.js`, `server/adminAuth.js`, `server/adminAuth.test.js`, `server/adminAccountRoutes.js`, `server/adminAccountRoutes.test.js`

- [ ] **Step 1: import 교체** — `server/index.js`에서 다음 세 줄을 삭제:

```js
import { createAdmin, verifyAdminPassword, seedMasterAdmin, updateAdminPassword } from './admins.js'
import { signAdminToken, requireAdmin, optionalAdmin } from './adminAuth.js'
import { createAdminAccountRouter } from './adminAccountRoutes.js'
```

그 자리에 추가:

```js
import { supabase } from './supabase.js'
import { createSupabaseAuthDb } from './auth/supabaseDb.js'
import { createUserService } from './auth/users.js'
import { createSessionStore } from './auth/sessions.js'
import { createAuthMiddleware, requireRole, requireSameOrigin, isStaff } from './auth/middleware.js'
import { createAuthRouter } from './auth/routes.js'
import { createUserAdminRouter } from './auth/userAdminRoutes.js'
```

- [ ] **Step 2: 서비스 생성** — `const PORT = process.env.PORT || 3001` 바로 아래에 추가:

```js
const authDb = createSupabaseAuthDb(supabase)
const users = createUserService(authDb)
const sessions = createSessionStore({ db: authDb, users })
const { loadSession } = createAuthMiddleware({ sessions })
// 기존 관리자 라우트(수업·방·EFTI·클랜·설문)는 이 이름을 그대로 쓴다: 교사 이상 + req.admin 호환.
const requireAdmin = requireRole('teacher')
const secureCookies = process.env.NODE_ENV === 'production'
```

- [ ] **Step 3: 미들웨어** — `app.use(express.json())` 바로 아래에 추가 (정적 파일 요청에는 세션 조회를 하지 않도록 `/api`에만):

```js
app.use('/api', loadSession)
app.use('/api', requireSameOrigin(allowedOrigins))
```

- [ ] **Step 4: 마스킹 판단 교체** — `optionalAdmin(req)` 세 곳(`/api/official-rankings`, `/api/rankings`, `/api/results/:sessionId`)을 모두 `isStaff(req)`로 바꾼다.

Run: `git grep -n "optionalAdmin" -- server/index.js`
Expected: 출력 없음

- [ ] **Step 5: 계정 라우터 교체** — `app.use('/api/admin', createAdminAccountRouter({ ... }))` 블록 전체를 다음으로 바꾼다:

```js
app.use('/api/auth', createAuthRouter({
  users,
  sessions,
  secureCookies,
  // IP당 느슨한 상한(로그인값을 바꿔 가며 시도하는 공격 대비) + IP·로그인값별 5회
  loginLimiters: [
    createLimiter({ key: 'ip', limit: 30, message: LOGIN_TOO_MANY }),
    createLimiter({ key: 'ip+login', message: LOGIN_TOO_MANY }),
  ],
  passwordLimiter: createLimiter({ key: 'user' }),
}))
app.use('/api/admin/users', createUserAdminRouter({ users, sessions, accountLimiter: createLimiter({ key: 'ip' }) }))
```

- [ ] **Step 6: 시작 처리** — 파일 끝의

```js
seedMasterAdmin()
```

를 다음으로 바꾼다 (`.catch`/`.finally` 체인은 그대로 둔다):

```js
const SESSION_PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000
function pruneSessions() {
  sessions.pruneExpired().catch(err => console.error('Failed to prune sessions:', err))
}
pruneSessions()
setInterval(pruneSessions, SESSION_PRUNE_INTERVAL_MS).unref()

users.seedMaster()
```

- [ ] **Step 7: JWT 제거**
  - `server/security.js`에서 `DEV_JWT_SECRET`, `MIN_SECRET_LENGTH`, `resolveJwtSecret`을 삭제한다.
  - `server/security.test.js`에서 `resolveJwtSecret` import와 `describe('resolveJwtSecret', ...)` 블록을 삭제한다.
  - 파일 삭제: `git rm server/admins.js server/admins.test.js server/adminAuth.js server/adminAuth.test.js server/adminAccountRoutes.js server/adminAccountRoutes.test.js`
  - `npm uninstall jsonwebtoken`

Run: `git grep -n "jsonwebtoken\|resolveJwtSecret\|signAdminToken\|from './admins.js'\|from './adminAuth.js'" -- server src`
Expected: 출력 없음

- [ ] **Step 8: 서버 테스트·기동 확인**

Run: `npx vitest run server`
Expected: PASS

Run: `node --check server/index.js`
Expected: 출력 없음

(실제 기동은 운영 DB에 마이그레이션이 적용된 뒤에만 의미가 있으므로 여기서는 하지 않는다. 로컬 DB에 쓰지 않는다.)

- [ ] **Step 9: Commit**

```bash
git add server/index.js server/security.js server/security.test.js package.json package-lock.json
git commit -m "feat: switch server to cookie sessions and remove admin JWT"
```

(`git rm`으로 지운 파일은 이미 스테이징되어 있다.)

---

### Task 10: 프론트 `AuthProvider`

**Files:** Create `src/auth/AuthProvider.jsx`, `src/auth/AuthProvider.test.jsx`; Modify `src/main.jsx`

- [ ] **Step 1: 실패하는 테스트** — `src/auth/AuthProvider.test.jsx`

```jsx
import { render, screen, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthProvider, useAuth, isStaffRole, AUTH_EXPIRED_EVENT } from './AuthProvider'

function Probe() {
  const { user, loading, login, logout } = useAuth()
  return (
    <div>
      <p>{loading ? 'loading' : user ? `user:${user.username}` : 'guest'}</p>
      <button onClick={() => login({ login: 'kim', password: 'pw', remember: true }).then(r => { window.__lastLogin = r })}>login</button>
      <button onClick={() => logout()}>logout</button>
    </div>
  )
}

const KIM = { id: 'u1', username: 'kim', email: null, displayName: null, role: 'teacher' }

beforeEach(() => {
  global.fetch = vi.fn()
  window.__lastLogin = undefined
})

describe('AuthProvider', () => {
  it('시작할 때 /api/auth/me로 로그인 상태를 불러온다', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(screen.getByText('loading')).toBeInTheDocument()
    expect(await screen.findByText('user:kim')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me', { credentials: 'same-origin' })
  })

  it('401이면 비로그인', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401, json: () => Promise.resolve({}) })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('guest')).toBeInTheDocument()
  })

  it('login 성공 시 사용자를 설정하고 remember를 보낸다', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('guest')
    await act(async () => { screen.getByText('login').click() })
    expect(await screen.findByText('user:kim')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/login', expect.objectContaining({
      method: 'POST', credentials: 'same-origin',
      body: JSON.stringify({ login: 'kim', password: 'pw', remember: true }),
    }))
    expect(window.__lastLogin).toEqual({ ok: true, user: KIM })
  })

  it('login 실패 시 서버 문구를, 네트워크 오류 시 연결 문구를 돌려준다', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({ error: '틀렸습니다' }) })
      .mockRejectedValueOnce(new Error('offline'))
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('guest')
    await act(async () => { screen.getByText('login').click() })
    await waitFor(() => expect(window.__lastLogin).toEqual({ ok: false, error: '틀렸습니다' }))
    await act(async () => { screen.getByText('login').click() })
    await waitFor(() => expect(window.__lastLogin).toEqual({ ok: false, error: '서버에 연결하지 못했습니다' }))
  })

  it('logout은 서버에 알리고 비로그인으로 바꾼다', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ user: KIM }) })
      .mockResolvedValueOnce({ ok: true, status: 204 })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('user:kim')
    await act(async () => { screen.getByText('logout').click() })
    expect(await screen.findByText('guest')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
  })

  it('세션 만료 이벤트를 받으면 비로그인으로 바꾼다', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('user:kim')
    act(() => { window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT)) })
    expect(await screen.findByText('guest')).toBeInTheDocument()
  })
})

describe('isStaffRole', () => {
  it('teacher와 master만 true', () => {
    expect(isStaffRole('teacher')).toBe(true)
    expect(isStaffRole('master')).toBe(true)
    expect(isStaffRole('member')).toBe(false)
    expect(isStaffRole(undefined)).toBe(false)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/auth/AuthProvider.test.jsx`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `src/auth/AuthProvider.jsx`

```jsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

// 로그인은 HttpOnly 쿠키(mv_session)로 유지된다. 화면은 /api/auth/me로 상태만 알아 온다.
export const AUTH_EXPIRED_EVENT = 'mv:auth-expired'

const AuthContext = createContext(null)

export function isStaffRole(role) {
  return role === 'teacher' || role === 'master'
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' })
      setUser(res.ok ? (await res.json()).user : null)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  // adminFetch가 401을 받으면 이 이벤트를 보낸다.
  useEffect(() => {
    const handleExpired = () => setUser(null)
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired)
  }, [])

  const login = useCallback(async ({ login: loginValue, password, remember }) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: loginValue, password, remember }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) return { ok: false, error: data?.error ?? '오류가 발생했습니다' }
      setUser(data.user)
      return { ok: true, user: data.user }
    } catch {
      return { ok: false, error: '서버에 연결하지 못했습니다' }
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
    } catch {
      // 서버에 닿지 않아도 화면에서는 로그아웃한다.
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(() => ({ user, loading, refresh, login, logout, setUser }), [user, loading, refresh, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth는 AuthProvider 안에서만 쓸 수 있습니다')
  return ctx
}

// 테스트에서 로그인 상태를 직접 정할 때 쓴다.
export function TestAuthProvider({ user = null, loading = false, children, ...overrides }) {
  const value = {
    user,
    loading,
    refresh: async () => {},
    login: async () => ({ ok: true, user }),
    logout: async () => {},
    setUser: () => {},
    ...overrides,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
```

`src/main.jsx`: `import { AuthProvider } from './auth/AuthProvider'`를 추가하고, `<SocketProvider>`를 `<AuthProvider>`로 감싼다:

```jsx
  <BrowserRouter>
    <AuthProvider>
      <SocketProvider>
        <App />
      </SocketProvider>
    </AuthProvider>
  </BrowserRouter>
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/auth/AuthProvider.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/auth/AuthProvider.jsx src/auth/AuthProvider.test.jsx src/main.jsx
git commit -m "feat: add AuthProvider for cookie-based login state"
```

---

### Task 11: `/login` 페이지

**Files:** Create `src/pages/LoginPage.jsx`, `src/pages/LoginPage.test.jsx`; Rename `src/pages/AdminLogin.module.css` → `src/pages/LoginPage.module.css`; Modify `src/App.jsx`

- [ ] **Step 1: CSS 이름 변경**

Run: `git mv src/pages/AdminLogin.module.css src/pages/LoginPage.module.css`

`src/pages/AdminLogin.jsx`의 `import loginStyles from './AdminLogin.module.css'`를 `'./LoginPage.module.css'`로 바꾼다 (AdminLogin은 Task 12에서 삭제된다). `LoginPage.module.css` 끝에 추가:

```css
.remember {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0 12px;
  font-size: clamp(12px, calc(13px * min(var(--sx), var(--sy))), 13px);
  color: #555;
}
```

- [ ] **Step 2: 실패하는 테스트** — `src/pages/LoginPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import LoginPage, { safeNextPath } from './LoginPage'
import { TestAuthProvider } from '../auth/AuthProvider'

function renderAt(url, login) {
  return render(
    <TestAuthProvider login={login}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<p>관리자 도착</p>} />
          <Route path="/" element={<p>홈 도착</p>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
}

describe('safeNextPath', () => {
  it.each([
    ['/admin', '/admin'],
    ['/result/1?x=2', '/result/1?x=2'],
    [null, '/'],
    ['https://evil.com', '/'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected)
  })
})

describe('LoginPage', () => {
  it('로그인하면 next 경로로 이동한다', async () => {
    const login = vi.fn().mockResolvedValue({ ok: true, user: {} })
    renderAt('/login?next=%2Fadmin', login)
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password-1')
    await userEvent.click(screen.getByLabelText('로그인 상태 유지'))
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(login).toHaveBeenCalledWith({ login: 'kim', password: 'password-1', remember: true })
    expect(await screen.findByText('관리자 도착')).toBeInTheDocument()
  })

  it('외부 next는 무시하고 홈으로 간다', async () => {
    renderAt('/login?next=https%3A%2F%2Fevil.com', vi.fn().mockResolvedValue({ ok: true, user: {} }))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByText('홈 도착')).toBeInTheDocument()
  })

  it('실패하면 문구를 보여 주고 머무른다', async () => {
    renderAt('/login', vi.fn().mockResolvedValue({ ok: false, error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요' }))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'x')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByText('로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요')).toBeInTheDocument()
  })

  it('요청 중에는 버튼을 막는다', async () => {
    let resolve
    renderAt('/login', vi.fn(() => new Promise(r => { resolve = r })))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'x')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(screen.getByRole('button', { name: '로그인하기' })).toBeDisabled()
    resolve({ ok: false, error: 'x' })
  })

  it('계정 안내 문구와 폰 프레임 모드를 쓴다', () => {
    renderAt('/login', vi.fn())
    expect(screen.getByText('계정은 마스터 관리자에게 요청해주세요')).toBeInTheDocument()
    expect(document.body).toHaveClass('onboarding-mode')
  })
})
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: FAIL — import 실패

- [ ] **Step 4: 구현** — `src/pages/LoginPage.jsx`

```jsx
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import BackButton from '../components/BackButton'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from '../auth/AuthProvider'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

// 같은 사이트 경로만 돌아갈 곳으로 받는다 (외부 주소로 보내는 피싱 방지).
export function safeNextPath(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  return next
}

// 팀코드·이름 입력과 같은 폰 프레임(onboarding-mode)을 쓴다.
export default function LoginPage() {
  useBodyClass('onboarding-mode')
  const { login } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const next = safeNextPath(searchParams.get('next'))
  const [loginValue, setLoginValue] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const result = await login({ login: loginValue, password, remember })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    navigate(next, { replace: true })
  }

  return (
    <div className={styles.page}>
      <BackButton />
      <div className={styles.header}>
        <h1 className={styles.title}>로그인</h1>
        <p className={styles.subtitle}>머니빌리지 계정으로 로그인해주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="login-id">아이디 또는 이메일</label>
          <input
            id="login-id"
            className={styles.input}
            placeholder="아이디 또는 이메일"
            autoComplete="username"
            value={loginValue}
            onChange={e => setLoginValue(e.target.value)}
          />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="login-password">비밀번호</label>
          <input
            id="login-password"
            className={styles.input}
            type="password"
            placeholder="비밀번호"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </div>
        <label className={loginStyles.remember}>
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          로그인 상태 유지
        </label>
        {error && <p className={loginStyles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.gradBtn} disabled={busy}>로그인하기</button>
        <p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>
      </form>
    </div>
  )
}
```

`src/App.jsx`: lazy import 목록에 `const LoginPage = lazy(() => import('./pages/LoginPage'))`를 추가하고, `<Route path="/admin" element={<AdminDashboard />} />` 바로 위에 `<Route path="/login" element={<LoginPage />} />`를 추가한다.

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx src/pages/LoginPage.module.css src/pages/AdminLogin.jsx src/App.jsx
git commit -m "feat: add unified /login page"
```

(`git mv`로 옮긴 `AdminLogin.module.css` 삭제는 이미 스테이징되어 있다.)

---

### Task 12: 관리자 화면을 쿠키 로그인으로 전환

**Files:** Modify `src/utils/adminAuth.js`, `src/utils/adminAuth.test.js`, `src/pages/AdminDashboard.jsx`, `src/pages/EconomicReport.jsx`, `src/pages/ParentGuide.jsx`, `src/pages/AdminAllResults.jsx`, `src/components/admin/AdminSpectateModal.jsx` 및 아래 목록의 테스트 파일; Delete `src/pages/AdminLogin.jsx`, `src/pages/AdminLogin.test.jsx`

- [ ] **Step 1: `adminAuth.js` 테스트 교체** — `src/utils/adminAuth.test.js` 전체:

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { adminFetch } from './adminAuth'
import { AUTH_EXPIRED_EVENT } from '../auth/AuthProvider'

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 })
})

describe('adminFetch', () => {
  it('쿠키를 보내도록 credentials를 붙이고 옵션을 그대로 넘긴다', async () => {
    await adminFetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } })
    expect(global.fetch).toHaveBeenCalledWith('/api/x', {
      credentials: 'same-origin', method: 'POST', headers: { 'Content-Type': 'application/json' },
    })
  })

  it('Authorization 헤더는 보내지 않는다', async () => {
    await adminFetch('/api/x')
    expect(global.fetch.mock.calls[0][1].headers).toBeUndefined()
  })

  it('401이면 세션 만료 이벤트를 보낸다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401 })
    const listener = vi.fn()
    window.addEventListener(AUTH_EXPIRED_EVENT, listener)
    const res = await adminFetch('/api/x')
    window.removeEventListener(AUTH_EXPIRED_EVENT, listener)
    expect(res.status).toBe(401)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/utils/adminAuth.test.js`
Expected: FAIL — credentials 없음, Authorization 있음

- [ ] **Step 3: `adminAuth.js` 전체 교체**

```js
import { AUTH_EXPIRED_EVENT } from '../auth/AuthProvider'

// 관리자 API 호출. 로그인은 HttpOnly 쿠키로 유지되므로 쿠키만 보낸다.
// 401(로그인 풀림)이면 AuthProvider가 로그아웃 상태로 바꾸도록 알린다.
export async function adminFetch(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options })
  if (res.status === 401) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
  return res
}
```

- [ ] **Step 4: 0단계 임시 처리 되돌리기** (쿠키는 모든 탭에 자동으로 실리므로 필요 없다)
  - `src/pages/EconomicReport.jsx`, `src/pages/ParentGuide.jsx`: `import { fetchWithAdminIfAvailable } from '../utils/adminAuth'` 삭제, `fetchWithAdminIfAvailable(url)` → `fetch(url)`.
  - `src/pages/AdminAllResults.jsx`: 두 링크의 `rel="opener"` → `rel="noopener noreferrer"`, 그 위 opener 설명 주석 삭제.
  - `src/components/admin/AdminSpectateModal.jsx`: `window.open(reportPath(player.playerUuid), '_blank')` → `window.open(reportPath(player.playerUuid), '_blank', 'noopener')`, opener 설명 주석 삭제.

- [ ] **Step 5: `AdminDashboard.jsx` 로그인 분기 교체**
  - import 교체: `getAdminToken, ...` import 줄과 `import AdminLogin from './AdminLogin'`을 삭제하고 추가:

```jsx
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, isStaffRole } from '../auth/AuthProvider'
```

(`useMemo`는 기존 `react` import 줄에 합친다.)

  - `const [token, setToken] = ...`, `const [profile, setProfile] = ...` 두 줄을 다음으로 바꾼다:

```jsx
  const { user, loading, logout, refresh } = useAuth()
  const navigate = useNavigate()
  // 기존 하위 화면들이 쓰던 profile 모양(username, isSuper)을 유지한다.
  const profile = useMemo(() => (user && isStaffRole(user.role)
    ? {
        id: user.id,
        username: user.username ?? user.email,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        isSuper: user.role === 'master',
      }
    : null), [user])
```

  - `admin-mode` effect의 조건 `Boolean(token && profile)`과 의존성 `[token, profile]`을 `Boolean(profile)`과 `[profile]`로 바꾼다.
  - 그 아래에 추가:

```jsx
  // 로그인이 없거나 풀리면 로그인 화면으로 보낸다.
  useEffect(() => {
    if (!loading && !user) navigate('/login?next=%2Fadmin', { replace: true })
  }, [loading, user, navigate])
```

  - `handleLogin` 함수를 삭제하고 `handleLogout`을 다음으로 바꾼다:

```jsx
  async function handleLogout() {
    setSelectedClass(null)
    setSection('classes')
    await logout()
  }
```

  - `if (!token || !profile) return <AdminLogin onLogin={handleLogin} />`를 다음으로 바꾼다:

```jsx
  if (loading || !user) return null
  if (!profile) {
    return (
      <div className={styles.noPermission}>
        <h1>교사 권한이 필요합니다</h1>
        <p>관리자 화면은 교사 계정만 쓸 수 있어요. 권한이 필요하면 마스터 관리자에게 요청해주세요.</p>
        <div className={styles.noPermissionActions}>
          <button type="button" onClick={() => navigate('/')}>홈으로</button>
          <button type="button" onClick={handleLogout}>로그아웃</button>
        </div>
      </div>
    )
  }
```

  - `<AdminSettings profile={profile} onLogout={handleLogout} />`를 `<AdminSettings profile={profile} onLogout={handleLogout} onAccountChanged={refresh} />`로 바꾼다.
  - `src/pages/AdminDashboard.module.css` 끝에 추가:

```css
.noPermission {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 64px 24px;
  text-align: center;
}

.noPermission h1 {
  font-size: 20px;
  font-weight: 700;
}

.noPermission p {
  font-size: 14px;
  color: #666;
}

.noPermissionActions {
  display: flex;
  gap: 8px;
}

.noPermissionActions button {
  height: 40px;
  padding: 0 16px;
  border-radius: 8px;
  border: 1px solid #ddd;
  background: #fff;
  font-weight: 700;
}
```

- [ ] **Step 6: AdminLogin 삭제**

Run: `git rm src/pages/AdminLogin.jsx src/pages/AdminLogin.test.jsx`

- [ ] **Step 7: 테스트 파일 이관** — 아래 파일에 같은 규칙을 적용한다.

대상: `src/components/admin/AdminAddPlayerModal.test.jsx`, `AdminGridCard.test.jsx`, `AdminSpectateModal.test.jsx`, `ClanTab.test.jsx`, `src/features/eftiRecord/api.test.js`, `src/pages/AdminAllResults.test.jsx`, `AdminClassDashboard.mobile.test.jsx`, `AdminClassDashboard.test.jsx`, `AdminClassList.test.jsx`, `AdminDashboard.mobile.test.jsx`, `AdminDashboard.test.jsx`, `AdminRankingView.test.jsx`, `AdminSettings.test.jsx`, `EconomicReport.test.jsx`, `ParentGuide.test.jsx`

규칙:
1. `setAdminSession`, `clearAdminSession`, `getAdminToken` import와 호출을 삭제한다 (쿠키는 브라우저가 처리하므로 테스트에서 설정할 것이 없다).
2. `Authorization` 헤더를 기대하는 단언(`headers: expect.objectContaining({ Authorization: ... })`, `options.headers.Authorization).toBe('Bearer ...')` 등)은 `expect.objectContaining({ credentials: 'same-origin' })` 또는 `expect(options.credentials).toBe('same-origin')`로 바꾼다.
3. `EconomicReport.test.jsx`, `ParentGuide.test.jsx`에서 0단계에 추가한 "관리자 세션이면 Authorization을 보낸다" 테스트를 삭제하고, `toHaveBeenCalledWith('/api/results/session-1', {})`는 `toHaveBeenCalledWith('/api/results/session-1')`로 되돌린다.
4. `AdminAllResults.test.jsx`의 `rel="opener"` 단언은 `rel="noopener noreferrer"`로, `AdminSpectateModal.test.jsx`의 `window.open` 단언은 세 번째 인자 `'noopener'`를 기대하도록 바꾼다.
5. `AdminDashboard.test.jsx`, `AdminDashboard.mobile.test.jsx`: 로그인 화면을 거쳐 들어가던 부분(`/api/admin/login` 응답 모킹, 아이디·비밀번호 입력)을 삭제하고, 렌더를 다음처럼 감싼다:

```jsx
import { MemoryRouter } from 'react-router-dom'
import { TestAuthProvider } from '../auth/AuthProvider'

const MASTER = { id: 'm1', username: 'admin', email: null, displayName: null, role: 'master' }
const TEACHER = { id: 't1', username: 'kim', email: null, displayName: null, role: 'teacher' }

function renderDashboard(user = MASTER, extra = {}) {
  return render(
    <TestAuthProvider user={user} {...extra}>
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboard />
      </MemoryRouter>
    </TestAuthProvider>
  )
}
```

   기존 테스트가 `isSuper: true` 프로필을 쓰면 `MASTER`, `false`면 `TEACHER`를 쓴다. 로그아웃 테스트는 `const logout = vi.fn()`을 `extra`로 넘기고 호출 여부를 확인한다.
6. `AdminDashboard.test.jsx`에 다음 세 테스트를 추가한다:

```jsx
import { Routes, Route } from 'react-router-dom'

it('비로그인이면 /login?next=/admin으로 보낸다', async () => {
  render(
    <TestAuthProvider user={null}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/login" element={<p>로그인 화면</p>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
  expect(await screen.findByText('로그인 화면')).toBeInTheDocument()
})

it('member는 교사 권한 안내를 본다', () => {
  renderDashboard({ id: 'p1', username: 'parent', email: null, displayName: null, role: 'member' })
  expect(screen.getByText('교사 권한이 필요합니다')).toBeInTheDocument()
})

it('로딩 중에는 아무것도 그리지 않는다', () => {
  const { container } = renderDashboard(null, { loading: true })
  expect(container).toBeEmptyDOMElement()
})
```

Run: `git grep -n "setAdminSession\|clearAdminSession\|getAdminToken\|fetchWithAdminIfAvailable\|Bearer\|AdminLogin" -- src`
Expected: 출력 없음

- [ ] **Step 8: 전체 프론트 테스트**

Run: `npx vitest run src`
Expected: PASS. 실패하면 위 규칙이 빠진 곳이다. 동작을 바꾸지 말고 규칙대로 테스트만 고친다.

- [ ] **Step 9: Commit**

```bash
git add src/utils/adminAuth.js src/utils/adminAuth.test.js src/pages/AdminDashboard.jsx src/pages/AdminDashboard.module.css src/pages/EconomicReport.jsx src/pages/ParentGuide.jsx src/pages/AdminAllResults.jsx src/components/admin/AdminSpectateModal.jsx src/components/admin/AdminAddPlayerModal.test.jsx src/components/admin/AdminGridCard.test.jsx src/components/admin/AdminSpectateModal.test.jsx src/components/admin/ClanTab.test.jsx src/features/eftiRecord/api.test.js src/pages/AdminAllResults.test.jsx src/pages/AdminClassDashboard.mobile.test.jsx src/pages/AdminClassDashboard.test.jsx src/pages/AdminClassList.test.jsx src/pages/AdminDashboard.mobile.test.jsx src/pages/AdminDashboard.test.jsx src/pages/AdminRankingView.test.jsx src/pages/AdminSettings.test.jsx src/pages/EconomicReport.test.jsx src/pages/ParentGuide.test.jsx
git commit -m "feat: move admin screens to cookie login and /login redirect"
```

---

### Task 13: 관리자 설정 — 이메일 등록과 마스터 회원 관리

**Files:** Modify `src/pages/AdminSettings.jsx`, `src/pages/AdminSettings.module.css`, `src/pages/AdminSettings.test.jsx`; Create `src/components/admin/UserManagement.jsx`, `src/components/admin/UserManagement.module.css`, `src/components/admin/UserManagement.test.jsx`

- [ ] **Step 1: 실패하는 테스트 — 회원 관리** — `src/components/admin/UserManagement.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import UserManagement from './UserManagement'

const USERS = [
  { id: 'm1', username: 'admin', email: null, displayName: '원장', role: 'master', createdAt: '2026-07-27T00:00:00Z', lastLoginAt: '2026-12-10T01:00:00Z', deactivatedAt: null },
  { id: 't1', username: 'kim', email: 'kim@x.com', displayName: null, role: 'teacher', createdAt: '2026-08-01T00:00:00Z', lastLoginAt: null, deactivatedAt: null },
  { id: 't2', username: 'old', email: null, displayName: null, role: 'teacher', createdAt: '2026-08-02T00:00:00Z', lastLoginAt: null, deactivatedAt: '2026-11-01T00:00:00Z' },
]

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn((url, options = {}) => {
    if (url === '/api/admin/users' && !options.method) return json({ users: USERS })
    return json({}, 500)
  })
})

describe('UserManagement', () => {
  it('계정 목록을 보여 주고 비활성 계정을 표시한다', async () => {
    render(<UserManagement currentUserId="m1" />)
    expect(await screen.findByText('kim@x.com')).toBeInTheDocument()
    const oldRow = screen.getByText('old').closest('tr')
    expect(within(oldRow).getByText('비활성')).toBeInTheDocument()
  })

  it('역할을 바꾸면 PATCH를 보내고 목록을 다시 불러온다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => {
      if (options.method === 'PATCH') return json({ user: { ...USERS[1], role: 'member' } })
      return json({ users: USERS })
    })
    await userEvent.selectOptions(screen.getByLabelText('kim 역할'), 'member')
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users/t1', expect.objectContaining({
      method: 'PATCH', credentials: 'same-origin', body: JSON.stringify({ role: 'member' }),
    }))
  })

  it('비활성화는 확인을 받은 뒤 DELETE를 보낸다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'DELETE' ? Promise.resolve({ ok: true, status: 204 }) : json({ users: USERS })))
    await userEvent.click(screen.getByRole('button', { name: 'kim 비활성화' }))
    expect(global.fetch).not.toHaveBeenCalledWith('/api/admin/users/t1', expect.objectContaining({ method: 'DELETE' }))
    await userEvent.click(screen.getByRole('button', { name: '비활성화' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users/t1', expect.objectContaining({ method: 'DELETE' }))
  })

  it('자기 자신과 비활성 계정에는 비활성화 버튼이 없다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    expect(screen.queryByRole('button', { name: 'admin 비활성화' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'old 비활성화' })).not.toBeInTheDocument()
  })

  it('서버 오류 문구를 보여 준다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'PATCH'
      ? json({ error: '마지막 마스터는 강등할 수 없습니다' }, 409)
      : json({ users: USERS })))
    await userEvent.selectOptions(screen.getByLabelText('admin 역할'), 'teacher')
    expect(await screen.findByText('마지막 마스터는 강등할 수 없습니다')).toBeInTheDocument()
  })

  it('계정을 만들면 POST 후 목록을 다시 불러온다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'POST'
      ? json({ user: { id: 'n1', username: 'lee', role: 'teacher' } }, 201)
      : json({ users: USERS })))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'lee')
    await userEvent.type(screen.getByLabelText('표시 이름'), '이선생')
    await userEvent.type(screen.getByLabelText('초기 비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '계정 만들기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'lee', displayName: '이선생', password: 'password-1', role: 'teacher' }),
    }))
    expect(await screen.findByText('lee 계정을 만들었습니다')).toBeInTheDocument()
  })

  it('@가 있으면 이메일로 보낸다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'POST' ? json({ user: {} }, 201) : json({ users: USERS })))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'lee@x.com')
    await userEvent.type(screen.getByLabelText('초기 비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '계정 만들기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', expect.objectContaining({
      body: JSON.stringify({ email: 'lee@x.com', displayName: '', password: 'password-1', role: 'teacher' }),
    }))
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/components/admin/UserManagement.test.jsx`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `src/components/admin/UserManagement.jsx`

```jsx
import { useCallback, useEffect, useState } from 'react'
import { adminFetch } from '../../utils/adminAuth'
import ConfirmDialog from './ConfirmDialog'
import styles from './UserManagement.module.css'

const ROLE_LABELS = { member: '일반 회원', teacher: '교사', master: '마스터' }

function loginLabel(user) {
  return user.username ?? user.email
}

function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('ko-KR') : '-'
}

async function readError(res) {
  const data = await res.json().catch(() => null)
  return data?.error ?? '오류가 발생했습니다'
}

function CreateUserForm({ onCreated }) {
  const [loginValue, setLoginValue] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('teacher')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    const value = loginValue.trim()
    const idField = value.includes('@') ? { email: value } : { username: value }
    setBusy(true)
    setMessage(null)
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...idField, displayName, password, role }),
      })
      if (!res.ok) {
        setMessage({ kind: 'error', text: await readError(res) })
        return
      }
      setMessage({ kind: 'ok', text: `${value} 계정을 만들었습니다` })
      setLoginValue('')
      setDisplayName('')
      setPassword('')
      onCreated()
    } catch {
      setMessage({ kind: 'error', text: '서버에 연결하지 못했습니다' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={styles.createForm} onSubmit={handleSubmit}>
      <label className={styles.field}>
        <span>아이디 또는 이메일</span>
        <input value={loginValue} autoComplete="off" onChange={e => setLoginValue(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>표시 이름</span>
        <input value={displayName} autoComplete="off" onChange={e => setDisplayName(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>초기 비밀번호</span>
        <input type="password" placeholder="8자 이상" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>역할</span>
        <select value={role} onChange={e => setRole(e.target.value)}>
          {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {message && <p role="status" className={message.kind === 'ok' ? styles.ok : styles.error}>{message.text}</p>}
      <button type="submit" className={styles.primaryBtn} disabled={busy}>계정 만들기</button>
    </form>
  )
}

export default function UserManagement({ currentUserId }) {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState('')
  const [confirmTarget, setConfirmTarget] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/users')
      if (!res.ok) {
        setError(await readError(res))
        return
      }
      setUsers((await res.json()).users)
    } catch {
      setError('서버에 연결하지 못했습니다')
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function changeRole(user, role) {
    setError('')
    const res = await adminFetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    })
    if (!res.ok) setError(await readError(res))
    await load()
  }

  async function deactivate(user) {
    setConfirmTarget(null)
    setError('')
    const res = await adminFetch(`/api/admin/users/${user.id}`, { method: 'DELETE' })
    if (!res.ok) setError(await readError(res))
    await load()
  }

  return (
    <section className={styles.card} aria-labelledby="user-management-title">
      <h2 id="user-management-title" className={styles.title}>회원 관리</h2>
      <CreateUserForm onCreated={load} />
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {users && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>아이디</th>
                <th>이메일</th>
                <th>이름</th>
                <th>역할</th>
                <th>가입일</th>
                <th>마지막 로그인</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {users.map(user => {
                const inactive = Boolean(user.deactivatedAt)
                const label = loginLabel(user)
                return (
                  <tr key={user.id} className={inactive ? styles.inactive : undefined}>
                    <td>{user.username ?? '-'}</td>
                    <td>{user.email ?? '-'}</td>
                    <td>{user.displayName ?? '-'}</td>
                    <td>
                      <select
                        aria-label={`${label} 역할`}
                        value={user.role}
                        disabled={inactive}
                        onChange={e => changeRole(user, e.target.value)}
                      >
                        {Object.entries(ROLE_LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                      </select>
                    </td>
                    <td>{formatDate(user.createdAt)}</td>
                    <td>{formatDate(user.lastLoginAt)}</td>
                    <td>
                      {inactive ? '비활성' : user.id === currentUserId ? '나' : (
                        <button type="button" className={styles.dangerBtn} aria-label={`${label} 비활성화`} onClick={() => setConfirmTarget(user)}>
                          비활성화
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {confirmTarget && (
        <ConfirmDialog
          title={`${loginLabel(confirmTarget)} 계정을 비활성화할까요?`}
          description="이 계정은 바로 로그아웃되고 다시 로그인할 수 없어요."
          cancelLabel="취소"
          confirmLabel="비활성화"
          onCancel={() => setConfirmTarget(null)}
          onConfirm={() => deactivate(confirmTarget)}
        />
      )}
    </section>
  )
}
```

`src/components/admin/UserManagement.module.css`:

```css
.card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 16px;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border);
  border-radius: var(--admin-r-lg);
  padding: 18px 20px;
}

.title {
  font-size: 14px;
  font-weight: 700;
  color: var(--admin-text);
}

.createForm {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
  align-items: end;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  color: var(--admin-text-3);
}

.field input,
.field select,
.table select {
  height: 36px;
  padding: 0 10px;
  border-radius: var(--admin-r-sm);
  border: 1px solid var(--admin-border);
  background: var(--admin-bg);
  font-size: 13px;
  color: var(--admin-text);
}

.primaryBtn {
  height: 36px;
  border-radius: var(--admin-r-sm);
  border: none;
  background: var(--admin-text);
  color: var(--admin-surface);
  font-size: 13px;
  font-weight: 700;
}

.primaryBtn:disabled { opacity: 0.5; }

.tableWrap { overflow-x: auto; }

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  color: var(--admin-text);
}

.table th,
.table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--admin-border);
  text-align: left;
  white-space: nowrap;
}

.table th {
  font-size: 11px;
  font-weight: 500;
  color: var(--admin-text-3);
}

.inactive td { color: var(--admin-text-3); }

.dangerBtn {
  height: 30px;
  padding: 0 10px;
  border-radius: var(--admin-r-sm);
  border: 1px solid #d1242f;
  background: transparent;
  color: #d1242f;
  font-size: 12px;
  font-weight: 700;
}

.ok { grid-column: 1 / -1; font-size: 12px; color: #1a7f37; }

.error { grid-column: 1 / -1; font-size: 12px; color: #d1242f; }
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/components/admin/UserManagement.test.jsx`
Expected: PASS

- [ ] **Step 5: 실패하는 테스트 — 설정 화면** — `src/pages/AdminSettings.test.jsx` 전체 교체:

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdminSettings from './AdminSettings'

const TEACHER = { id: 't1', username: 'kim', email: null, role: 'teacher', isSuper: false }
const MASTER = { id: 'm1', username: 'admin', email: null, role: 'master', isSuper: true }

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn(() => json({ users: [] }))
})

describe('AdminSettings', () => {
  it('교사에게는 회원 관리가 보이지 않는다', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '이메일' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '회원 관리' })).not.toBeInTheDocument()
  })

  it('마스터에게는 회원 관리가 보인다', async () => {
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(await screen.findByRole('heading', { name: '회원 관리' })).toBeInTheDocument()
  })

  it('비밀번호 변경은 /api/auth/me/password로 보낸다', async () => {
    global.fetch.mockImplementation(() => Promise.resolve({ ok: true, status: 204, json: () => Promise.resolve(null) }))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'old-password')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/password', expect.objectContaining({
      method: 'PUT', credentials: 'same-origin',
      body: JSON.stringify({ currentPassword: 'old-password', newPassword: 'new-password-1' }),
    }))
    expect(await screen.findByText('비밀번호를 바꿨습니다')).toBeInTheDocument()
  })

  it('현재 비밀번호가 틀리면 서버 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' }, 400))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'wrong')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })

  it('이메일을 등록하면 /api/auth/me/email로 보내고 계정 정보를 새로 고친다', async () => {
    const onAccountChanged = vi.fn()
    global.fetch.mockImplementation(() => json({ user: { ...TEACHER, email: 'kim@x.com' } }))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={onAccountChanged} />)
    await userEvent.type(screen.getByLabelText('이메일 주소'), 'kim@x.com')
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/email', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ email: 'kim@x.com' }),
    }))
    expect(await screen.findByText('이메일을 저장했습니다')).toBeInTheDocument()
    expect(onAccountChanged).toHaveBeenCalled()
  })

  it('이메일 칸은 현재 이메일로 채워져 있다', () => {
    render(<AdminSettings profile={{ ...TEACHER, email: 'kim@x.com' }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByLabelText('이메일 주소')).toHaveValue('kim@x.com')
  })

  it('네트워크 오류 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => Promise.reject(new Error('offline')))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'a')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('서버에 연결하지 못했습니다')).toBeInTheDocument()
  })
})
```

- [ ] **Step 6: 실패 확인**

Run: `npx vitest run src/pages/AdminSettings.test.jsx`
Expected: FAIL — '이메일' heading 없음, 엔드포인트 다름

- [ ] **Step 7: 구현** — `src/pages/AdminSettings.jsx`
  - 기존 `useSubmit`, `FormMessage`, `jsonRequest`는 그대로 둔다.
  - `PasswordChangeForm`의 요청 경로 `'/api/admin/me/password'`를 `'/api/auth/me/password'`로 바꾼다.
  - `AccountCreateForm` 함수 전체를 삭제한다.
  - `PasswordChangeForm` 아래에 추가:

```jsx
function EmailForm({ initialEmail, onSaved }) {
  const [email, setEmail] = useState(initialEmail ?? '')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const ok = await run(jsonRequest('/api/auth/me/email', 'PUT', { email: email.trim() }), '이메일을 저장했습니다')
    if (ok) onSaved()
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>이메일</h2>
      <p className={styles.formHint}>비밀번호를 잊었을 때 재설정 메일을 받을 주소예요. 이메일로도 로그인할 수 있어요.</p>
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

  - 파일 상단 import에 `import UserManagement from '../components/admin/UserManagement'` 추가.
  - `export default function AdminSettings({ profile, onLogout })`를 `({ profile, onLogout, onAccountChanged })`로 바꾸고, 본문의 `<PasswordChangeForm />` 아래 두 줄을 다음으로 바꾼다:

```jsx
        <PasswordChangeForm />
        <EmailForm initialEmail={profile.email} onSaved={onAccountChanged} />
        {profile.isSuper && <UserManagement currentUserId={profile.id} />}
```

  - `src/pages/AdminSettings.module.css`의 `@media` 블록 위에 추가:

```css
.formHint {
  font-size: 12px;
  color: var(--admin-text-3);
}
```

- [ ] **Step 8: 통과 확인**

Run: `npx vitest run src/pages/AdminSettings.test.jsx src/components/admin/UserManagement.test.jsx src/pages/AdminDashboard.test.jsx`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/pages/AdminSettings.jsx src/pages/AdminSettings.module.css src/pages/AdminSettings.test.jsx src/components/admin/UserManagement.jsx src/components/admin/UserManagement.module.css src/components/admin/UserManagement.test.jsx
git commit -m "feat: add email settings and master user management screen"
```

---

### Task 14: 홈페이지 헤더 로그인 메뉴

**Files:** Create `src/features/homepage/components/HeaderAuth.jsx`, `HeaderAuth.module.css`, `HeaderAuth.test.jsx`; Modify `src/features/homepage/components/HomeHeader.jsx` 및 HomeHeader·HomeLayout 테스트

- [ ] **Step 1: 실패하는 테스트** — `src/features/homepage/components/HeaderAuth.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import HeaderAuth from './HeaderAuth'
import { TestAuthProvider } from '../../../auth/AuthProvider'

function renderAt(path, { user = null, loading = false, logout = vi.fn() } = {}) {
  render(
    <TestAuthProvider user={user} loading={loading} logout={logout}>
      <MemoryRouter initialEntries={[path]}>
        <HeaderAuth />
      </MemoryRouter>
    </TestAuthProvider>
  )
  return { logout }
}

describe('HeaderAuth', () => {
  it('비로그인이면 현재 경로로 돌아오는 로그인 링크', () => {
    renderAt('/about')
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login?next=%2Fabout')
  })

  it('로딩 중에는 아무것도 보이지 않는다', () => {
    renderAt('/', { loading: true })
    expect(screen.queryByRole('link', { name: '로그인' })).not.toBeInTheDocument()
  })

  it('교사는 이름 메뉴에서 관리자 화면과 로그아웃을 본다', async () => {
    const { logout } = renderAt('/', { user: { id: 't1', username: 'kim', email: null, displayName: '김선생', role: 'teacher' } })
    await userEvent.click(screen.getByRole('button', { name: '김선생' }))
    expect(screen.getByRole('link', { name: '관리자 화면' })).toHaveAttribute('href', '/admin')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(logout).toHaveBeenCalled()
  })

  it('일반 회원에게는 관리자 화면 링크가 없고, 표시 이름이 없으면 아이디·이메일을 쓴다', async () => {
    renderAt('/', { user: { id: 'p1', username: null, email: 'mom@x.com', displayName: null, role: 'member' } })
    await userEvent.click(screen.getByRole('button', { name: 'mom@x.com' }))
    expect(screen.queryByRole('link', { name: '관리자 화면' })).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/components/HeaderAuth.test.jsx`
Expected: FAIL — import 실패

- [ ] **Step 3: 구현** — `src/features/homepage/components/HeaderAuth.jsx`

```jsx
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth, isStaffRole } from '../../../auth/AuthProvider'
import styles from './HeaderAuth.module.css'

// 홈페이지 헤더 오른쪽: 비로그인 "로그인", 로그인 시 이름 메뉴(관리자 화면·로그아웃).
// 회원가입 버튼은 2단계(동의 절차)에서 추가한다.
export default function HeaderAuth({ onNavigate }) {
  const { user, loading, logout } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  if (loading) return null

  if (!user) {
    return (
      <Link to={`/login?next=${encodeURIComponent(pathname)}`} className={styles.loginLink} onClick={onNavigate}>
        로그인
      </Link>
    )
  }

  const name = user.displayName || user.username || user.email
  return (
    <div className={styles.account}>
      <button type="button" className={styles.nameBtn} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {name}
      </button>
      {open && (
        <ul className={styles.menu}>
          {isStaffRole(user.role) && (
            <li><Link to="/admin" className={styles.menuItem} onClick={onNavigate}>관리자 화면</Link></li>
          )}
          <li>
            <button
              type="button"
              className={styles.menuItem}
              onClick={async () => { setOpen(false); await logout(); onNavigate?.() }}
            >
              로그아웃
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
```

`src/features/homepage/components/HeaderAuth.module.css` — 같은 폴더의 `HomeHeader.module.css`에서 `.navLink`와 `.ctaBtn`의 글꼴 크기·색을 확인하고 그 값에 맞춘다. 기본값:

```css
.loginLink,
.nameBtn {
  display: inline-flex;
  align-items: center;
  height: 40px;
  padding: 0 12px;
  border: none;
  background: transparent;
  font: inherit;
  font-weight: 600;
  color: inherit;
  text-decoration: none;
  cursor: pointer;
}

.account { position: relative; }

.menu {
  position: absolute;
  right: 0;
  top: 100%;
  z-index: 20;
  min-width: 140px;
  margin: 4px 0 0;
  padding: 6px;
  list-style: none;
  background: #fff;
  border: 1px solid #e5e5e5;
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
}

.menuItem {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: none;
  background: transparent;
  font: inherit;
  text-align: left;
  color: inherit;
  text-decoration: none;
  border-radius: 6px;
  cursor: pointer;
}

.menuItem:hover { background: #f5f5f5; }

@media (max-width: 767px) {
  .menu { position: static; box-shadow: none; border: none; padding: 0; }
}
```

- [ ] **Step 4: 헤더에 넣기** — `src/features/homepage/components/HomeHeader.jsx`: `import HeaderAuth from './HeaderAuth'`를 추가하고, CTA 링크(`<Link to={cta.to} className={styles.ctaBtn} ...>`) 바로 앞에 `<HeaderAuth onNavigate={closeMenu} />`를 넣는다.

- [ ] **Step 5: 기존 테스트 감싸기** — `HomeHeader`나 `HomeLayout`을 렌더하는 테스트 파일을 찾는다:

Run: `git grep -ln "HomeHeader\|HomeLayout" -- "src/**/*.test.jsx"`

찾은 파일의 `render(...)` 안 최상단을 `<TestAuthProvider>...</TestAuthProvider>`로 감싼다 (import: 파일 위치에 맞는 상대 경로로 `import { TestAuthProvider } from '<...>/auth/AuthProvider'`). `App` 전체를 렌더하는 테스트가 있으면 같은 방식으로 감싼다:

Run: `git grep -ln "<App" -- "src/**/*.test.jsx"`

- [ ] **Step 6: 통과 확인**

Run: `npx vitest run src/features/homepage`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/features/homepage/components/HeaderAuth.jsx src/features/homepage/components/HeaderAuth.module.css src/features/homepage/components/HeaderAuth.test.jsx src/features/homepage/components/HomeHeader.jsx
git add $(git grep -ln "TestAuthProvider" -- "src/**/*.test.jsx")
git commit -m "feat: add login/account menu to homepage header"
```

---

### Task 15: 전체 검증과 문서

**Files:** Modify `docs/superpowers/specs/2026-12-10-auth-foundation-1a-design.md`

- [ ] **Step 1: 전체 테스트·빌드**

Run: `npx vitest run`
Expected: 모두 PASS

Run: `npm run build`
Expected: 성공

- [ ] **Step 2: 남은 참조 확인**

Run: `git grep -n "admin_token\|Bearer \|/api/admin/login\|/api/admin/accounts\|/api/admin/me/password\|is_super\|isSuper: admin" -- server src`
Expected: `is_super`는 없다. `isSuper`는 `server/auth/middleware.js`의 `toAdminContext`와 기존 수업 코드(`server/classes.js`의 `admin.isSuper`)·프론트 profile에만 남는다.

- [ ] **Step 3: spec에 조정 사항 반영** — spec 문서 끝에 다음 절을 추가한다:

```markdown
## 11. 구현 중 조정

- `user_sessions.last_seen_at`은 쓰는 곳이 없어 만들지 않았다.
- `PUT /api/auth/me/password`에서 현재 비밀번호가 틀리면 400 `WRONG_PASSWORD`. 401은 "로그인이 풀렸다"는 뜻으로만 쓴다.
- 요청 제한 키: `'ip+login'`(본문 `login`), `'user'`(`req.user.id`).
- 세션 만료: `adminFetch`가 401을 받으면 `mv:auth-expired` 이벤트 → `AuthProvider`가 로그아웃 상태로 → `/admin`이 `/login?next=/admin`으로 이동.

## 12. 배포 체크리스트

1. Supabase SQL 편집기에서 `supabase/migrations/2026-12-10-users-and-sessions.sql`을 실행하고, 파일 끝 주석의 검증 SQL로 역할 수를 확인한다.
2. 그다음 서버를 배포한다 (순서가 바뀌면 로그인이 실패한다).
3. 기존 관리자는 한 번 다시 로그인한다. 아이디·비밀번호는 그대로다.
4. `/login`에서 로그인 → `/admin` 이동, 홈페이지 헤더의 이름 메뉴, 설정의 이메일 저장, 회원 관리(목록·역할 변경·비활성화)를 확인한다.
5. Railway의 `ADMIN_JWT_SECRET`은 더 쓰지 않는다. 지워도 되고 남겨 둬도 된다.
```

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-10-auth-foundation-1a-design.md
git commit -m "docs: record 1-A implementation adjustments and deploy checklist"
```
