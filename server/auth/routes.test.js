// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'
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
    expect(res.body.user).toEqual({ id: expect.any(String), username: 'kim', email: null, displayName: '김선생', role: 'teacher', emailVerified: false })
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

describe('오류 처리', () => {
  it('핸들러가 던지면 JSON 500', async () => {
    app = await startAuthApp()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(app.users, 'verifyLogin').mockRejectedValue(new Error('db'))
    const res = await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    spy.mockRestore()
    expect(res.status).toBe(500)
    expect(res.body.error).toEqual(expect.any(String))
  })
})
