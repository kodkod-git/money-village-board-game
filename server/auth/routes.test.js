// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'
import { createLimiter } from '../security.js'

let app
afterEach(() => app?.close())

// 메일 본문의 링크에서 토큰을 꺼낸다.
function tokenFrom(mail) {
  const link = mail.text.match(/https?:\/\/\S+/)[0]
  return new URL(link).searchParams.get('token')
}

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
  it('새 주소는 바로 바뀌지 않고 202, 새 주소로 인증 메일을 보낸다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'Kim@X.com' } })
    expect(res.status).toBe(202)
    expect(res.body).toEqual({ pendingEmail: 'kim@x.com' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.email).toBeNull()
    expect(app.mailer.sent.map(m => m.to)).toEqual(['kim@x.com'])
    expect(app.mailer.sent[0].subject).toContain('새 이메일 주소 인증')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/verify-email?token=')
  })

  it('인증 링크를 누르면 주소가 바뀌고 인증된다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('GET', '/api/auth/me', { cookie }) // 캐시를 채운다
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    const me = (await app.request('GET', '/api/auth/me', { cookie })).body.user
    expect(me.email).toBe('kim@x.com')
    expect(me.emailVerified).toBe(true)
  })

  it('지금 주소가 있으면 그 주소로 변경 알림도 보낸다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'old@x.com' })
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com' } })
    expect(app.mailer.sent.map(m => m.to)).toEqual(['new@x.com', 'old@x.com'])
    expect(app.mailer.sent[1].text).toContain('new@x.com')
  })

  it('변경 알림 발송이 실패해도 202', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'old@x.com' })
    const realSend = app.mailer.send
    vi.spyOn(app.mailer, 'send').mockImplementation(mail => (mail.to === 'old@x.com' ? Promise.reject(new Error('down')) : realSend(mail)))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com' } })
    spy.mockRestore()
    expect(res.status).toBe(202)
  })

  it('지금과 같은 주소이고 미인증이면 인증 메일을 다시 보낸다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'KIM@x.com' } })
    expect(res.status).toBe(202)
    expect(app.mailer.sent).toHaveLength(1)
    expect(app.mailer.sent[0].subject).toContain('이메일 인증')
  })

  it('지금과 같은 주소이고 인증됐으면 400 ALREADY_VERIFIED', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ email: 'kim@x.com' })
    await app.users.confirmEmail(user.id, 'kim@x.com')
    await app.sessions.evictUser(user.id)
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('ALREADY_VERIFIED')
  })

  it('형식이 틀리면 400. 다른 계정의 주소도 202이고, 인증할 때 409 EMAIL_TAKEN', async () => {
    app = await startAuthApp()
    await app.users.createUser({ email: 'taken@x.com', password: 'password-1' })
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'bad' } })).status).toBe(400)
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'TAKEN@x.com' } })).status).toBe(202)
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent.at(-1)) } })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('EMAIL_TAKEN')
  })

  it('새 주소 인증 메일 발송이 실패하면 503 MAIL_FAILED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    spy.mockRestore()
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('MAIL_FAILED')
  })

  it('아이디가 없는 계정은 이메일을 지울 수 없다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'only@x.com' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })).status).toBe(400)
  })

  it('아이디가 있으면 빈 값으로 이메일과 인증 상태를 바로 지운다', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ username: 'kim' })
    await app.users.confirmEmail(user.id, 'kim@x.com')
    await app.sessions.evictUser(user.id)
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })
    expect(res.status).toBe(200)
    expect(res.body.user.email).toBeNull()
    expect(res.body.user.emailVerified).toBe(false)
    expect(app.mailer.sent).toHaveLength(0)
  })
})

describe('POST /api/auth/email/verify/send', () => {
  it('로그인하지 않으면 401', async () => {
    app = await startAuthApp()
    expect((await app.request('POST', '/api/auth/email/verify/send')).status).toBe(401)
  })

  it('이메일이 없으면 400 NO_EMAIL', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('NO_EMAIL')
  })

  it('미인증 이메일이면 202와 인증 메일 1통', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(res.status).toBe(202)
    expect(app.mailer.sent).toHaveLength(1)
    expect(app.mailer.sent[0].to).toBe('kim@x.com')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/verify-email?token=')
  })

  it('발송이 실패하면 503 MAIL_FAILED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    spy.mockRestore()
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('MAIL_FAILED')
  })

  it('계정당 제한을 넘으면 429', async () => {
    app = await startAuthApp({ emailSendLimiter: createLimiter({ key: 'user', limit: 1, skipSuccessful: false }) })
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    expect((await app.request('POST', '/api/auth/email/verify/send', { cookie })).status).toBe(202)
    expect((await app.request('POST', '/api/auth/email/verify/send', { cookie })).status).toBe(429)
  })
})

describe('POST /api/auth/email/verify', () => {
  it('토큰으로 인증하면 200이고, 같은 토큰은 다시 못 쓰고, 다시 보내기는 ALREADY_VERIFIED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('GET', '/api/auth/me', { cookie }) // 캐시를 채운다
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const token = tokenFrom(app.mailer.sent[0])
    const ok = await app.request('POST', '/api/auth/email/verify', { body: { token } })
    expect(ok.status).toBe(200)
    expect(ok.body).toEqual({ email: 'kim@x.com' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.emailVerified).toBe(true)
    const again = await app.request('POST', '/api/auth/email/verify', { body: { token } })
    expect(again.status).toBe(400)
    expect(again.body.code).toBe('INVALID_TOKEN')
    const resend = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(resend.body.code).toBe('ALREADY_VERIFIED')
  })

  it('로그인 없이도 인증할 수 있다', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    expect(res.status).toBe(200)
    expect((await app.users.getUser(user.id)).emailVerifiedAt).toEqual(expect.any(String))
  })

  it('틀린 토큰과 토큰 없음은 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    for (const body of [{ token: 'a'.repeat(43) }, {}]) {
      const res = await app.request('POST', '/api/auth/email/verify', { body })
      expect(res.status).toBe(400)
      expect(res.body.code).toBe('INVALID_TOKEN')
    }
  })

  it('비활성 계정의 토큰은 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    const { cookie, user } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    await app.users.deactivate(user.id)
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_TOKEN')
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
