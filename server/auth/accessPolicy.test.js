// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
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

// 2026-12-14 기준 모든 /api 라우트의 기대 등급. 새 라우트를 만들면 여기에도 넣는다.
// 표에 없는 라우트는 기본값 member로 떨어지므로, 의도한 등급인지 이 표에서 드러난다.
const ALL_ROUTES = [
  // 공개
  ['POST', '/api/auth/login', 'public'],
  ['GET', '/api/auth/config', 'public'],
  ['POST', '/api/auth/signup', 'public'],
  ['PUT', '/api/auth/me/profile', 'public'], // 라우터 안에서 requireRole('member')
  ['PUT', '/api/auth/me/marketing', 'public'], // 라우터 안에서 requireRole('member')
  ['POST', '/api/auth/consents', 'public'], // 라우터 안에서 requireRole('member', allowPending)
  ['POST', '/api/auth/me/withdraw', 'public'], // 라우터 안에서 requireRole('member')
  ['POST', '/api/csp-report', 'public'],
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

describe('createAccessGate', () => {
  const gate = createAccessGate()

  it('공개 경로는 누구나 통과', () => {
    expect(run(gate, { path: '/api/rankings' }).next).toHaveBeenCalled()
  })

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

describe('가입 회원 상태와 교사 판단', () => {
  it('교사로 승격된 미인증 가입 회원은 교사로 보지 않는다', () => {
    const pendingTeacher = { id: 'x', role: 'teacher', selfSignup: true, emailVerifiedAt: null }
    expect(canUseClass({ user: pendingTeacher, classPass: null }, 'c1')).toBe(false)
    expect(canUseClass({ user: { id: 't', role: 'teacher' }, classPass: null }, 'c1')).toBe(true)
  })
})
