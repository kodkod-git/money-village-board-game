// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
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
  it('모르는 역할이면 만들 때 오류', () => {
    expect(() => requireRole('admin')).toThrow()
  })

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

function runMw(mw, user) {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) }
  const next = vi.fn()
  mw({ user }, res, next)
  return { res, next }
}

const SIGNED = { id: 'u', role: 'member', selfSignup: true, emailVerifiedAt: 't', termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy }

describe('requireRole과 가입 회원 상태', () => {
  it('미인증 가입 회원은 403 EMAIL_UNVERIFIED, allowPending이면 통과', () => {
    const user = { ...SIGNED, emailVerifiedAt: null }
    const blocked = runMw(requireRole('member'), user)
    expect(blocked.res.status).toHaveBeenCalledWith(403)
    expect(blocked.res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'EMAIL_UNVERIFIED' }))
    expect(runMw(requireRole('member', { allowPending: true }), user).next).toHaveBeenCalled()
  })

  it('재동의가 필요하면 403 CONSENT_REQUIRED', () => {
    const { res } = runMw(requireRole('member'), { ...SIGNED, termsVersion: 'old' })
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CONSENT_REQUIRED' }))
  })

  it('마스터가 만든 미인증 교사는 영향이 없다', () => {
    expect(runMw(requireRole('teacher'), { id: 't', role: 'teacher', selfSignup: false, emailVerifiedAt: null }).next).toHaveBeenCalled()
  })

  it('상태가 정상인 가입 회원은 통과', () => {
    expect(runMw(requireRole('member'), SIGNED).next).toHaveBeenCalled()
  })
})
