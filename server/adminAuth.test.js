// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import { signAdminToken, requireAdmin, optionalAdmin } from './adminAuth.js'

const TEST_SECRET = process.env.ADMIN_JWT_SECRET || 'dev-secret-change-me'
function hs512Token() {
  return jwt.sign({ adminId: 'a1', username: 'admin', isSuper: true }, TEST_SECRET, { algorithm: 'HS512' })
}

function mockReqRes(headerValue) {
  const req = { get: () => headerValue }
  const res = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
  return { req, res }
}

describe('signAdminToken / requireAdmin', () => {
  it('유효한 토큰이면 req.admin에 payload를 담고 next를 호출한다', () => {
    const token = signAdminToken({ id: 'a1', username: 'admin', isSuper: true })
    const { req, res } = mockReqRes(`Bearer ${token}`)
    const next = vi.fn()

    requireAdmin(req, res, next)

    expect(next).toHaveBeenCalled()
    expect(req.admin).toMatchObject({ adminId: 'a1', username: 'admin', isSuper: true })
  })

  it('토큰이 없으면 401을 반환한다', () => {
    const { req, res } = mockReqRes('')
    const next = vi.fn()

    requireAdmin(req, res, next)

    expect(res.statusCode).toBe(401)
    expect(res.body).toEqual({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
    expect(next).not.toHaveBeenCalled()
  })

  it('토큰이 위조되었으면 401을 반환한다', () => {
    const { req, res } = mockReqRes('Bearer not-a-real-token')
    const next = vi.fn()

    requireAdmin(req, res, next)

    expect(res.statusCode).toBe(401)
    expect(res.body).toEqual({ error: '로그인이 만료되었습니다. 다시 로그인해주세요', code: 'TOKEN_EXPIRED' })
    expect(next).not.toHaveBeenCalled()
  })
})

describe('JWT 알고리즘 고정', () => {
  it('같은 비밀키라도 HS512 토큰은 requireAdmin이 401로 거부한다', () => {
    const { req, res } = mockReqRes(`Bearer ${hs512Token()}`)
    const next = vi.fn()

    requireAdmin(req, res, next)

    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('HS512 토큰은 optionalAdmin이 null로 처리한다', () => {
    expect(optionalAdmin({ get: () => `Bearer ${hs512Token()}` })).toBeNull()
  })
})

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
