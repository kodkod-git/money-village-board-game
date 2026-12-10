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
