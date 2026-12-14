# 가입 전 권한 정리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 게임 API·소켓·화면을 "로그인한 회원이면 통과"에서 "교사 이상 또는 그 수업의 입장권"으로 좁혀, 2단계에서 가입을 열어도 일반 회원(member)이 게임 기능을 쓰지 못하게 한다.

**Architecture:** 서버 정책 표의 `classOrMember` 등급을 `classOrTeacher`로 바꾸고, 라우트·소켓이 쓰는 `canUseClass`도 교사 이상만 무조건 통과시키게 바꾼다(규칙이 같아지는 `canWatchClass`는 합친다). 화면은 `RouteGate`에 `classOrTeacher` 등급과 회원용 안내(`MemberGameNotice`)를 추가하고, `/game`·`/ranking/official`은 `classOrMember`로 둔다.

**Tech Stack:** Node.js 20, Express, Socket.io, React 18, react-router-dom, Vitest, Testing Library

**설계 문서:** `docs/superpowers/specs/2026-12-14-access-cleanup-before-signup-design.md`

**주의:** 작업 트리에 이 작업과 무관한 수정 파일(`src/components/*`, `src/constants/gameData.js`, `.omc/*` 등)이 있다. 커밋할 때는 이 계획의 파일만 경로를 지정해 `git add`한다. `git add -A`·`git commit -a`를 쓰지 않는다.

---

## 파일 구조

| 파일 | 변경 | 책임 |
| --- | --- | --- |
| `server/auth/accessPolicy.js` | 수정 | 정책 표 등급 `classOrTeacher`, 게이트 처리, `canUseClass` 교사 기준, `canWatchClass` 삭제 |
| `server/auth/accessPolicy.test.js` | 수정 | 전체 라우트 기대 등급 표, 게이트·`canUseClass` 새 규칙 |
| `server/index.js` | 수정 (24, 960행) | `canWatchClass` import 제거, `watch-class-rooms`가 `canUseClass` 사용 |
| `src/auth/RouteGate.jsx` | 수정 | `classOrTeacher` 등급, `MemberGameNotice`, `JoinGate` 판단 변경 |
| `src/auth/RouteGate.test.jsx` | 수정 | 등급별 회원·교사·입장권·비로그인 조합 |
| `src/App.jsx` | 수정 (45~50행) | 게임 진행 화면 5개를 `classOrTeacher`로 |
| `src/App.test.jsx` | 수정 | 회원의 `/join-code`·`/game`, 교사의 `/join-code` |

---

### Task 1: 서버 정책과 `canUseClass`

**Files:**
- Modify: `server/auth/accessPolicy.js`
- Modify: `server/index.js:24`, `server/index.js:960`
- Test: `server/auth/accessPolicy.test.js`

- [ ] **Step 1: 테스트 import와 상수 수정**

`server/auth/accessPolicy.test.js` 맨 위 import에서 `canWatchClass`를 빼고, `MASTER` 상수를 추가한다.

```js
import {
  accessLevelFor, createAccessGate, createClassPassLoader, canUseClass,
} from './accessPolicy.js'
import { signClassPass } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
const NOW = Date.UTC(2026, 11, 10, 0, 0, 0)
const PASS = { classId: 'c1', expiresAt: new Date(NOW + 60_000) }
const MEMBER = { id: 'p1', role: 'member' }
const TEACHER = { id: 't1', role: 'teacher' }
const MASTER = { id: 'm1', role: 'master' }
```

- [ ] **Step 2: `accessLevelFor` 테스트를 전체 라우트 표로 바꾸기**

기존 `describe('accessLevelFor', ...)` 블록 전체를 아래로 바꾼다. 2026-12-14 기준 `server/index.js`, `server/auth/routes.js`, `server/auth/classPassRoutes.js`, `server/auth/userAdminRoutes.js`, `server/eftiRecord/routes.js`의 모든 라우트다.

```js
// 2026-12-14 기준 모든 /api 라우트의 기대 등급. 새 라우트를 만들면 여기에도 넣는다.
// 표에 없는 라우트는 기본값 member로 떨어지므로, 의도한 등급인지 이 표에서 드러난다.
const ALL_ROUTES = [
  // 공개
  ['POST', '/api/auth/login', 'public'],
  ['POST', '/api/auth/logout', 'public'],
  ['GET', '/api/auth/me', 'public'],
  ['PUT', '/api/auth/me/password', 'public'], // 라우터 안에서 requireRole('member')
  ['PUT', '/api/auth/me/email', 'public'], // 라우터 안에서 requireRole('member')
  ['POST', '/api/class-pass', 'public'],
  ['GET', '/api/class-pass/me', 'public'],
  ['GET', '/api/rooms/health', 'public'],
  ['POST', '/api/quiz/results', 'public'],
  ['GET', '/api/quiz/results/abc', 'public'],
  ['POST', '/api/synergy/results', 'public'],
  ['GET', '/api/synergy/thumbnail/FTSN/FASE.jpg', 'public'],
  ['GET', '/api/synergy/results/abc', 'public'],
  ['POST', '/api/survey/events', 'public'],
  ['GET', '/api/results/s1', 'public'],
  ['GET', '/api/rankings', 'public'],
  ['GET', '/api/official-rankings', 'public'],
  // 교사 이상 또는 그 수업의 입장권
  ['POST', '/api/rooms', 'classOrTeacher'],
  ['GET', '/api/rooms', 'classOrTeacher'],
  ['GET', '/api/rooms/AB12CD', 'classOrTeacher'],
  ['GET', '/api/rooms/AB12CD/kind', 'classOrTeacher'],
  ['POST', '/api/rooms/AB12CD/submit', 'classOrTeacher'],
  ['GET', '/api/rooms/AB12CD/join-link', 'classOrTeacher'],
  ['GET', '/api/classes/c1/kind', 'classOrTeacher'],
  ['POST', '/api/contests/c1/players/resolve', 'classOrTeacher'],
  // 교사
  ['GET', '/api/admin/classes/c1/join-link', 'teacher'],
  ['GET', '/api/admin/classes', 'teacher'],
  ['POST', '/api/admin/classes', 'teacher'],
  ['PATCH', '/api/admin/classes/c1', 'teacher'],
  ['DELETE', '/api/admin/classes/c1', 'teacher'],
  ['POST', '/api/admin/classes/c1/submit-pending', 'teacher'],
  ['GET', '/api/admin/classes/c1/clans', 'teacher'],
  ['GET', '/api/admin/classes/c1/clans/recap', 'teacher'],
  ['POST', '/api/admin/classes/c1/clans', 'teacher'],
  ['PATCH', '/api/admin/classes/c1/clans/k1', 'teacher'],
  ['DELETE', '/api/admin/classes/c1/clans/k1', 'teacher'],
  ['POST', '/api/admin/classes/c1/clans/assign', 'teacher'],
  ['GET', '/api/admin/rooms', 'teacher'],
  ['POST', '/api/admin/rooms', 'teacher'],
  ['PATCH', '/api/admin/rooms/AB12CD', 'teacher'],
  ['PATCH', '/api/admin/rooms/AB12CD/prices', 'teacher'],
  ['DELETE', '/api/admin/rooms/AB12CD', 'teacher'],
  ['DELETE', '/api/admin/rooms/AB12CD/players/u1', 'teacher'],
  ['POST', '/api/admin/rooms/AB12CD/players', 'teacher'],
  ['PATCH', '/api/admin/rooms/AB12CD/players/u1', 'teacher'],
  ['GET', '/api/admin/users', 'teacher'],
  ['POST', '/api/admin/users', 'teacher'],
  ['PATCH', '/api/admin/users/u1', 'teacher'],
  ['DELETE', '/api/admin/users/u1', 'teacher'],
  ['GET', '/api/admin/efti-record/questions', 'teacher'],
  ['GET', '/api/admin/efti-record/sheets', 'teacher'],
  ['GET', '/api/admin/efti-record/sheet', 'teacher'],
  ['PUT', '/api/admin/efti-record/sheet', 'teacher'],
  ['DELETE', '/api/admin/efti-record/sheet', 'teacher'],
  ['POST', '/api/admin/efti-record/upload', 'teacher'],
  ['GET', '/api/admin/efti-record/template.xlsx', 'teacher'],
  ['GET', '/api/admin/efti-record/results', 'teacher'],
]

describe('accessLevelFor', () => {
  it.each(ALL_ROUTES)('%s %s → %s', (method, path, level) => {
    expect(accessLevelFor(method, path)).toBe(level)
  })

  it('지금 있는 라우트 가운데 기본값 member로 떨어지는 것은 없다', () => {
    expect(ALL_ROUTES.filter(([, , level]) => level === 'member')).toEqual([])
  })

  it.each([
    ['GET', '/api/something-new'],
    ['DELETE', '/api/rooms/AB12CD'],
    ['GET', '/api/results/s1/extra'],
  ])('표에 없는 %s %s → member (기본값)', (method, path) => {
    expect(accessLevelFor(method, path)).toBe('member')
  })
})
```

- [ ] **Step 3: 게이트 테스트 수정**

`describe('createAccessGate', ...)` 안의 `it('classOrMember: ...')` 하나를 아래 두 개로 바꾼다. 나머지 `it`은 그대로 둔다.

```js
  it('classOrTeacher: 교사 이상이면 입장권 없이도 통과', () => {
    expect(run(gate, { path: '/api/rooms/AB12CD', user: TEACHER }).next).toHaveBeenCalled()
    expect(run(gate, { path: '/api/rooms/AB12CD', user: MASTER }).next).toHaveBeenCalled()
  })

  it('classOrTeacher: 입장권이 있으면 통과, 회원만이면 403, 아무것도 없으면 401', () => {
    expect(run(gate, { path: '/api/rooms/AB12CD', classPass: PASS }).next).toHaveBeenCalled()
    expect(run(gate, { path: '/api/rooms/AB12CD', user: MEMBER, classPass: PASS }).next).toHaveBeenCalled()
    const memberOnly = run(gate, { method: 'POST', path: '/api/rooms', user: MEMBER })
    expect(memberOnly.next).not.toHaveBeenCalled()
    expect(memberOnly.res.statusCode).toBe(403)
    expect(memberOnly.res.body.code).toBe('FORBIDDEN')
    const nobody = run(gate, { path: '/api/rooms/AB12CD' })
    expect(nobody.res.statusCode).toBe(401)
    expect(nobody.res.body.code).toBe('AUTH_REQUIRED')
  })
```

- [ ] **Step 4: `canUseClass` 테스트 수정, `canWatchClass` 테스트 삭제**

파일 끝의 `describe('canUseClass', ...)`와 `describe('canWatchClass', ...)` 두 블록을 아래 하나로 바꾼다.

```js
describe('canUseClass', () => {
  it('교사·마스터는 어떤 수업이든 true, 수업 없는 방(null)도 true', () => {
    expect(canUseClass({ user: TEACHER }, 'c9', NOW)).toBe(true)
    expect(canUseClass({ user: MASTER }, 'c9', NOW)).toBe(true)
    expect(canUseClass({ user: TEACHER }, null, NOW)).toBe(true)
  })

  it('회원은 입장권 없이는 false, 수업 없는 방도 false', () => {
    expect(canUseClass({ user: MEMBER }, 'c1', NOW)).toBe(false)
    expect(canUseClass({ user: MEMBER }, null, NOW)).toBe(false)
  })

  it('회원도 그 수업의 입장권이 있으면 그 수업만 true', () => {
    expect(canUseClass({ user: MEMBER, classPass: PASS }, 'c1', NOW)).toBe(true)
    expect(canUseClass({ user: MEMBER, classPass: PASS }, 'c2', NOW)).toBe(false)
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
```

- [ ] **Step 5: 테스트가 실패하는지 확인**

Run: `npx vitest run server/auth/accessPolicy.test.js`
Expected: FAIL. `classOrTeacher` 기대값 줄들(`received "classOrMember"`), 게이트의 "회원만이면 403", `canUseClass`의 "회원은 입장권 없이는 false"가 실패한다.

- [ ] **Step 6: `accessPolicy.js` 구현**

`server/auth/accessPolicy.js`에서 세 곳을 바꾼다.

(1) 정책 표의 `// 학생(입장권) 또는 회원` 묶음을 아래로 바꾼다.

```js
  // 교사 이상 또는 학생(입장권). 어느 수업의 입장권인지는 라우트·소켓이 canUseClass로 확인한다
  ['POST', /^\/api\/rooms$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms\/[^/]+$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms\/[^/]+\/kind$/, 'classOrTeacher'],
  ['POST', /^\/api\/rooms\/[^/]+\/submit$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms\/[^/]+\/join-link$/, 'classOrTeacher'],
  ['GET', /^\/api\/classes\/[^/]+\/kind$/, 'classOrTeacher'],
  ['POST', /^\/api\/contests\/[^/]+\/players\/resolve$/, 'classOrTeacher'],
```

(2) `createAccessGate`를 아래로 바꾼다.

```js
function isTeacher(user) {
  return Boolean(user && roleAtLeast(user.role, 'teacher'))
}

export function createAccessGate() {
  return (req, res, next) => {
    const level = accessLevelFor(req.method, `${req.baseUrl}${req.path}`)
    if (level === 'public') return next()
    if (level === 'classOrTeacher') {
      if (isTeacher(req.user) || req.classPass) return next()
      return req.user ? forbidden(res) : unauthorized(res)
    }
    if (!req.user) return unauthorized(res)
    if (level === 'teacher' && !isTeacher(req.user)) return forbidden(res)
    next()
  }
}
```

(3) 파일 끝의 `canUseClass`와 `canWatchClass`를 아래 하나로 바꾼다.

```js
// identity: req 또는 socket.data ({ user, classPass })
// 교사 이상은 모든 수업과 수업 없는 방을 쓴다. 그 밖(회원·학생)은 그 수업의 유효한 입장권이 있어야 한다.
export function canUseClass(identity, classId, now = Date.now()) {
  if (isTeacher(identity?.user)) return true
  return passCovers(identity?.classPass, classId, now)
}
```

- [ ] **Step 7: `server/index.js`에서 `canWatchClass` 바꾸기**

24행:

```js
import { createAccessGate, createClassPassLoader, canUseClass } from './auth/accessPolicy.js'
```

960행 (`watch-class-rooms` 핸들러 안):

```js
    if (classId && canUseClass(socket.data, classId)) socket.join(`class:${classId}`)
```

`server/auth/socketAuth.js` 2행 주석의 `canUseClass/canWatchClass`를 `canUseClass`로 바꾼다.

```js
// (퀴즈처럼 비로그인 화면도 앱 전체에서 소켓을 연다). 실제 차단은 이벤트마다 canUseClass로 한다.
```

- [ ] **Step 8: 남은 참조가 없는지 확인**

Run: `git grep -n "canWatchClass\|classOrMember" -- server`
Expected: 출력 없음

- [ ] **Step 9: 테스트 통과 확인**

Run: `npx vitest run server`
Expected: PASS (서버 테스트 전부)

- [ ] **Step 10: 커밋**

```bash
git add server/auth/accessPolicy.js server/auth/accessPolicy.test.js server/auth/socketAuth.js server/index.js
git commit -m "feat: limit game api and sockets to teachers or class pass holders

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `RouteGate`의 `classOrTeacher` 등급과 회원 안내

**Files:**
- Modify: `src/auth/RouteGate.jsx`
- Test: `src/auth/RouteGate.test.jsx`

- [ ] **Step 1: 테스트 상수 추가**

`src/auth/RouteGate.test.jsx`의 `MEMBER` 아래에 추가한다.

```js
const TEACHER = { id: 't1', username: 't', email: null, displayName: null, role: 'teacher' }
```

`renderGate`는 바꾸지 않는다. 안내 화면의 링크는 `href`만 확인한다.

- [ ] **Step 2: `classOrTeacher` 테스트 추가**

`describe('RouteGate classOrMember', ...)` 블록 바로 아래에 추가한다.

```js
describe('RouteGate classOrTeacher', () => {
  const gate = <RouteGate level="classOrTeacher"><p>로비</p></RouteGate>

  it('교사면 입장권 없이도 보여 준다', () => {
    renderGate('/lobby', gate, { user: TEACHER })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('입장권만 있어도 보여 준다', () => {
    renderGate('/lobby', gate, { classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('회원이라도 입장권이 있으면 보여 준다', () => {
    renderGate('/lobby', gate, { user: MEMBER, classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('회원이고 입장권이 없으면 수업 안내와 랭킹·홈 링크, 로그인 링크는 없다', () => {
    renderGate('/lobby', gate, { user: MEMBER })
    expect(screen.queryByText('로비')).toBeNull()
    expect(screen.getByRole('heading', { name: '게임은 수업에서 참여해요' })).toBeInTheDocument()
    expect(screen.getByText('선생님이 보여 주는 QR을 찍으면 게임에 들어갈 수 있어요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '랭킹 보기' })).toHaveAttribute('href', '/ranking')
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('link', { name: '선생님이신가요? 로그인' })).toBeNull()
  })

  it('아무것도 없으면 QR 안내와 교사 로그인 링크', () => {
    renderGate('/lobby', gate)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '선생님이신가요? 로그인' })).toHaveAttribute('href', '/login?next=%2Flobby')
  })

  it('입장권 확인 중에는 아무것도 그리지 않는다', () => {
    const { container } = renderGate('/lobby', gate, { user: MEMBER, passLoading: true })
    expect(container).toBeEmptyDOMElement()
  })
})
```

- [ ] **Step 3: `JoinGate` 테스트 수정·추가**

`describe('JoinGate', ...)` 안에서:

(1) `it('t가 없으면 classOrMember와 같다', ...)`의 이름을 `'t가 없으면 classOrTeacher와 같다'`로 바꾼다 (본문은 그대로).

(2) `it('로그인한 교사는 교환에 실패해도 통과한다', ...)`의 `user: MEMBER`를 `user: TEACHER`로 바꾼다.

(3) 그 아래에 두 개를 추가한다.

```js
  it('회원은 교환에 실패하면 만료 안내를 본다', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: false, error: 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요' })
    renderGate('/join?classId=c1&t=old', <JoinGate><p>이름 입력</p></JoinGate>, { redeem, user: MEMBER })
    expect(await screen.findByText('QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요')).toBeInTheDocument()
    expect(screen.queryByText('이름 입력')).toBeNull()
  })

  it('t가 없고 입장권 없는 회원이면 수업 안내', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>, { user: MEMBER })
    expect(screen.getByRole('heading', { name: '게임은 수업에서 참여해요' })).toBeInTheDocument()
  })
```

- [ ] **Step 4: 테스트가 실패하는지 확인**

Run: `npx vitest run src/auth/RouteGate.test.jsx`
Expected: FAIL. `classOrTeacher`의 "회원이고 입장권이 없으면…"(지금은 등급을 몰라 회원이면 그냥 보여 줌), JoinGate의 "회원은 교환에 실패하면…", "t가 없고 입장권 없는 회원이면…"이 실패한다.

- [ ] **Step 5: `RouteGate.jsx` 구현**

(1) import에 `isStaffRole`을 추가한다.

```js
import { useAuth, isStaffRole } from './AuthProvider'
```

(2) 위쪽 주석을 바꾼다.

```js
// 화면 이동 처리용 잠금. 실제 차단은 서버(정책 미들웨어·수업 범위 확인)가 한다.
//   member          로그인 필요 → 아니면 /login?next=
//   classOrMember   로그인 또는 학생 입장권 → 아니면 QR 안내 (게임 첫 화면, 공식 랭킹)
//   classOrTeacher  교사 이상 또는 학생 입장권 → 회원이면 수업 안내, 비로그인이면 QR 안내 (게임 진행 화면)
```

(3) `JoinRequired` 아래에 `MemberGameNotice`를 추가한다.

```jsx
// 로그인한 일반 회원이 입장권 없이 게임 진행 화면에 왔을 때. 이미 로그인했으므로 로그인 링크는 없다.
export function MemberGameNotice() {
  useBodyClass('onboarding-mode')
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>게임은 수업에서 참여해요</h1>
        <p className={styles.subtitle}>선생님이 보여 주는 QR을 찍으면 게임에 들어갈 수 있어요</p>
      </div>
      <div className={styles.card}>
        <Link className={gateStyles.loginLink} to="/ranking">랭킹 보기</Link>
        <Link className={gateStyles.loginLink} to="/">홈으로</Link>
      </div>
    </div>
  )
}
```

(4) `RouteGate` 본문을 바꾼다.

```jsx
export default function RouteGate({ level, children }) {
  const { user, loading } = useAuth()
  const { classPass, loading: passLoading } = useClassPass()
  const location = useLocation()
  const acceptsPass = level === 'classOrMember' || level === 'classOrTeacher'

  if (loading || (acceptsPass && passLoading)) return null
  if (level === 'classOrTeacher') {
    if (isStaffRole(user?.role) || classPass) return children
    return user ? <MemberGameNotice /> : <JoinRequired />
  }
  if (user) return children
  if (level === 'classOrMember' && classPass) return children
  if (level === 'member') {
    return <Navigate to={`/login?next=${encodeURIComponent(currentPath(location))}`} replace />
  }
  return <JoinRequired />
}
```

(5) `JoinGate` 끝의 두 줄을 바꾼다.

```jsx
  if (error && !isStaffRole(user?.role)) return <JoinRequired message={error} />
  if (token && !error) return null
  return <RouteGate level="classOrTeacher">{children}</RouteGate>
```

- [ ] **Step 6: 두 링크 사이 간격 확인**

`.loginLink`는 `display: block`이라 두 링크가 세로로 붙는다. `src/auth/RouteGate.module.css` 끝에 추가한다.

```css
.loginLink + .loginLink {
  margin-top: 12px;
}
```

- [ ] **Step 7: 테스트 통과 확인**

Run: `npx vitest run src/auth`
Expected: PASS

- [ ] **Step 8: 커밋**

```bash
git add src/auth/RouteGate.jsx src/auth/RouteGate.test.jsx src/auth/RouteGate.module.css
git commit -m "feat: add teacher-or-pass route gate with member notice

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: 게임 진행 화면에 `classOrTeacher` 적용

**Files:**
- Modify: `src/App.jsx:45-50`
- Test: `src/App.test.jsx`

- [ ] **Step 1: 테스트 추가**

`src/App.test.jsx`의 `MEMBER` 아래에 추가한다.

```js
const TEACHER = { id: 't1', username: 't', email: null, displayName: null, role: 'teacher' }
```

`it('입장권 없이 /lobby에 오면 QR 안내를 보여 준다', ...)` 아래에 추가한다.

```js
  it('입장권 없는 회원이 /join-code에 오면 수업 안내를 보여 준다', async () => {
    renderAt('/join-code', { user: MEMBER })
    expect(await screen.findByRole('heading', { name: '게임은 수업에서 참여해요' })).toBeInTheDocument()
  })

  it('입장권 없는 회원도 /game 첫 화면은 열린다', async () => {
    renderAt('/game', { user: MEMBER })
    expect(await screen.findByRole('button', { name: '시작하기' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '랭킹 보기' })).toBeInTheDocument()
  })

  it('교사는 입장권 없이 /join-code를 연다', async () => {
    renderAt('/join-code', { user: TEACHER })
    expect(await screen.findByRole('heading', { name: '팀 참여' })).toBeInTheDocument()
  })
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `npx vitest run src/App.test.jsx`
Expected: FAIL. "입장권 없는 회원이 /join-code에 오면 수업 안내…"만 실패한다 (지금은 `classOrMember`라 회원에게 팀 참여 화면이 열림).

- [ ] **Step 3: `App.jsx` 수정**

45~50행을 아래로 바꾼다. `/game`(44행)과 `/ranking/official`(52행)은 `classOrMember` 그대로 둔다.

```jsx
          <Route path="/join-code" element={<RouteGate level="classOrTeacher"><TeamCodeInput /></RouteGate>} />
          <Route path="/join" element={<JoinGate><NameInput /></JoinGate>} />
          <Route path="/select" element={<RouteGate level="classOrTeacher"><CharacterSelect /></RouteGate>} />
          <Route path="/lobby" element={<RouteGate level="classOrTeacher"><Lobby /></RouteGate>} />
          <Route path="/team/:code" element={<RouteGate level="classOrTeacher"><Team /></RouteGate>} />
          <Route path="/team/:code/individual" element={<RouteGate level="classOrTeacher"><IndividualPage /></RouteGate>} />
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/App.test.jsx`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/App.jsx src/App.test.jsx
git commit -m "feat: gate game play screens to teachers or class pass holders

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: 전체 확인

**Files:** 없음 (확인만)

- [ ] **Step 1: 전체 테스트**

Run: `npx vitest run`
Expected: PASS. 실패가 있으면 이번 변경과 관련 있는지 확인한다. 작업 트리의 무관한 수정 파일(`src/components/*` 등) 때문에 실패하는 테스트는 이번 작업에서 고치지 않고 보고한다.

- [ ] **Step 2: 남은 참조 확인**

Run: `git grep -n "canWatchClass" -- server src`
Expected: 출력 없음

Run: `git grep -n "classOrMember" -- server`
Expected: 출력 없음 (화면 쪽 `src`에는 `/game`, `/ranking/official`, `RouteGate`에 남아 있는 것이 정상)

- [ ] **Step 3: 빌드**

Run: `npm run build`
Expected: 오류 없이 끝남

- [ ] **Step 4: 배포 후 확인 목록 전달**

사용자에게 설계 문서 5장의 배포 후 확인 4가지를 알린다.
1. 교사 로그인 → 방 만들기 → 게임 한 판 → 결과 제출
2. 학생 QR(수업·팀)로 입장 → 게임 진행
3. 교사 화면의 수업 방 목록 실시간 갱신(`watch-class-rooms`)
4. 대회 수업에서 학생 실명 입력(`players/resolve`)
