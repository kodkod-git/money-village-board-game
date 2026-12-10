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
