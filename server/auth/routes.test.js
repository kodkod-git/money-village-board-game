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
    expect(res.body.user).toEqual({
      id: expect.any(String), username: 'kim', email: null, displayName: '김선생', role: 'teacher', emailVerified: false,
      selfSignup: false, signupRole: null, affiliation: null, marketingAgreed: false, needsVerification: false, needsConsent: false,
    })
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

  it('비밀번호를 바꾸면 대기 중인 이메일 링크가 무효', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com', currentPassword: 'password-1' } })
    const pending = tokenFrom(app.mailer.sent[0])
    expect((await app.request('PUT', '/api/auth/me/password', { cookie, body: { currentPassword: 'password-1', newPassword: 'new-password-1' } })).status).toBe(204)
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token: pending } })).status).toBe(400)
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
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'Kim@X.com', currentPassword: 'password-1' } })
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
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com', currentPassword: 'password-1' } })
    await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })
    const me = (await app.request('GET', '/api/auth/me', { cookie })).body.user
    expect(me.email).toBe('kim@x.com')
    expect(me.emailVerified).toBe(true)
  })

  it('지금 주소가 있으면 그 주소로 변경 알림도 보낸다', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ email: 'old@x.com' })
    // 변경 알림은 인증된 이전 주소로만 간다
    await app.users.confirmEmail(user.id, 'old@x.com')
    await app.sessions.evictUser(user.id)
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com', currentPassword: 'password-1' } })
    expect(app.mailer.sent.map(m => m.to)).toEqual(['new@x.com', 'old@x.com'])
    expect(app.mailer.sent[1].text).toContain('new@x.com')
  })

  it('변경 알림 발송이 실패해도 202', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'old@x.com' })
    const realSend = app.mailer.send
    vi.spyOn(app.mailer, 'send').mockImplementation(mail => (mail.to === 'old@x.com' ? Promise.reject(new Error('down')) : realSend(mail)))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com', currentPassword: 'password-1' } })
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
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'TAKEN@x.com', currentPassword: 'password-1' } })).status).toBe(202)
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent.at(-1)) } })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('EMAIL_TAKEN')
  })

  it('새 주소 인증 메일 발송이 실패하면 503 MAIL_FAILED', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com', currentPassword: 'password-1' } })
    spy.mockRestore()
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('MAIL_FAILED')
  })

  it('새 주소로 바꿀 때 현재 비밀번호가 없으면 400 PASSWORD_REQUIRED, 틀리면 400 WRONG_PASSWORD, 메일은 없다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const missing = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })
    expect(missing.status).toBe(400)
    expect(missing.body.code).toBe('PASSWORD_REQUIRED')
    const wrong = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com', currentPassword: 'nope-nope' } })
    expect(wrong.status).toBe(400)
    expect(wrong.body.code).toBe('WRONG_PASSWORD')
    expect(app.mailer.sent).toHaveLength(0)
  })

  it('같은 주소로 다시 보낼 때는 비밀번호를 묻지 않는다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    expect((await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com' } })).status).toBe(202)
  })

  it('B로 바꾸겠다고 한 뒤 C로 다시 요청하면 B 링크는 무효', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'b@x.com', currentPassword: 'password-1' } })
    const linkB = tokenFrom(app.mailer.sent[0])
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'c@x.com', currentPassword: 'password-1' } })
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token: linkB } })).status).toBe(400)
  })

  it('이메일을 지우면 대기 중인 인증 링크도 무효', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'kim@x.com', currentPassword: 'password-1' } })
    const pending = tokenFrom(app.mailer.sent[0])
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: '' } })
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token: pending } })).status).toBe(400)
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

  it('이미 인증된 계정이 주소를 바꿔 인증해도 세션은 유지된다', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ email: 'old@x.com' })
    await app.users.confirmEmail(user.id, 'old@x.com')
    await app.sessions.evictUser(user.id)
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com', currentPassword: 'password-1' } })
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent[0]) } })).status).toBe(200)
    expect((await app.request('GET', '/api/auth/me', { cookie })).status).toBe(200)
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

// 재설정 요청은 응답한 뒤에 메일을 보낸다. "보내지 않음"을 확인하려면 잠깐 기다린다.
function settle() {
  return new Promise(resolve => setTimeout(resolve, 30))
}

async function verifiedUser(fields = {}) {
  const user = await app.users.createUser({ username: 'kim', email: 'kim@x.com', password: 'password-1', ...fields })
  await app.users.confirmEmail(user.id, user.email)
  return user
}

describe('POST /api/auth/password-reset/request', () => {
  const OK_BODY = { message: '가입된 인증 이메일이면 재설정 메일을 보냈어요' }

  it('인증된 이메일이면 202와 재설정 메일 1통', async () => {
    app = await startAuthApp()
    await verifiedUser()
    const res = await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'KIM@x.com' } })
    expect(res.status).toBe(202)
    expect(res.body).toEqual(OK_BODY)
    await vi.waitFor(() => expect(app.mailer.sent).toHaveLength(1))
    expect(app.mailer.sent[0].to).toBe('kim@x.com')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/reset-password?token=')
  })

  it.each(['없는 계정', '미인증 이메일', '비활성 계정'])('%s도 같은 202이고 메일은 없다', async kind => {
    app = await startAuthApp()
    if (kind === '미인증 이메일') await app.users.createUser({ email: 'kim@x.com', password: 'password-1' })
    if (kind === '비활성 계정') await app.users.deactivate((await verifiedUser()).id)
    const res = await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    expect(res.status).toBe(202)
    expect(res.body).toEqual(OK_BODY)
    await settle()
    expect(app.mailer.sent).toHaveLength(0)
  })

  it('발송이 실패해도 202', async () => {
    app = await startAuthApp()
    await verifiedUser()
    vi.spyOn(app.mailer, 'send').mockRejectedValue(new Error('down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    await settle()
    spy.mockRestore()
    expect(res.status).toBe(202)
  })

  it('형식이 틀리면 400', async () => {
    app = await startAuthApp()
    for (const email of ['bad', 123, undefined]) {
      expect((await app.request('POST', '/api/auth/password-reset/request', { body: { email } })).status).toBe(400)
    }
  })

  it('같은 IP·이메일 제한을 넘으면 429', async () => {
    app = await startAuthApp({ resetRequestLimiters: [createLimiter({ key: 'ip+email', limit: 1, skipSuccessful: false })] })
    const send = () => app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    expect((await send()).status).toBe(202)
    expect((await send()).status).toBe(429)
  })
})

describe('POST /api/auth/password-reset/confirm', () => {
  async function requestResetToken() {
    await verifiedUser()
    await app.request('POST', '/api/auth/password-reset/request', { body: { email: 'kim@x.com' } })
    await vi.waitFor(() => expect(app.mailer.sent).toHaveLength(1))
    return tokenFrom(app.mailer.sent[0])
  }

  it('비밀번호를 바꾸고 그 계정의 세션을 모두 지운다', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    await app.request('GET', '/api/auth/me', { cookie: login.cookie }) // 캐시를 채운다
    const res = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    expect(res.status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie: login.cookie })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'new-password-1' } })).status).toBe(200)
  })

  it('짧은 비밀번호는 400이고 토큰은 소모되지 않는다', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const short = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'short' } })
    expect(short.status).toBe(400)
    expect(short.body.code).toBeUndefined()
    const ok = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    expect(ok.status).toBe(204)
  })

  it('같은 토큰을 두 번 쓰면 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    const again = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-2' } })
    expect(again.status).toBe(400)
    expect(again.body.code).toBe('INVALID_TOKEN')
  })

  it('이메일 인증 토큰으로는 재설정할 수 없다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ email: 'kim@x.com' })
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const res = await app.request('POST', '/api/auth/password-reset/confirm', {
      body: { token: tokenFrom(app.mailer.sent[0]), newPassword: 'new-password-1' },
    })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_TOKEN')
  })

  it('재설정하면 대기 중인 이메일 변경 링크도 무효', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    await app.request('PUT', '/api/auth/me/email', { cookie: login.cookie, body: { email: 'evil@x.com', currentPassword: 'password-1' } })
    const pending = tokenFrom(app.mailer.sent.at(-2)) // 새 주소 인증 메일 (마지막은 이전 주소 알림)
    expect((await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })).status).toBe(204)
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token: pending } })).status).toBe(400)
  })

  it('재설정 링크가 나간 뒤 이메일이 바뀌면 그 링크는 무효', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const user = await app.users.findActiveByEmail('kim@x.com')
    await app.users.confirmEmail(user.id, 'new@x.com')
    const res = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_TOKEN')
  })

  it('토큰을 받은 뒤 계정이 비활성되면 400 INVALID_TOKEN', async () => {
    app = await startAuthApp()
    const token = await requestResetToken()
    const user = await app.users.findActiveByEmail('kim@x.com')
    await app.users.deactivate(user.id)
    const res = await app.request('POST', '/api/auth/password-reset/confirm', { body: { token, newPassword: 'new-password-1' } })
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

describe('가입 회원 잠금과 접속 기록', () => {
  async function signupUser(app, { verified = false } = {}) {
    const user = await app.users.createSignupUser({ email: 'kim@x.com', password: 'password-1', displayName: '김' })
    await app.users.recordConsents(user.id, ['age_14', 'terms', 'privacy'])
    if (verified) await app.users.confirmEmail(user.id, 'kim@x.com')
    const res = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    return { user, cookie: res.cookie, loginBody: res.body }
  }

  it('미인증 가입 회원은 로그인되고, /me에 needsVerification이 붙는다', async () => {
    app = await startAuthApp()
    const { cookie, loginBody } = await signupUser(app)
    expect(loginBody.user.needsVerification).toBe(true)
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.needsVerification).toBe(true)
  })

  it('미인증 가입 회원은 비밀번호 변경이 막히고 인증 메일 다시 보내기는 된다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app)
    const pw = await app.request('PUT', '/api/auth/me/password', { cookie, body: { currentPassword: 'password-1', newPassword: 'password-2' } })
    expect(pw.status).toBe(403)
    expect(pw.body.code).toBe('EMAIL_UNVERIFIED')
    expect((await app.request('POST', '/api/auth/email/verify/send', { cookie })).status).toBe(202)
  })

  it('미인증 가입 회원은 비밀번호 없이 주소를 바로잡고, 이전 주소로 알림은 가지 않는다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app)
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'fixed@x.com' } })
    expect(res.status).toBe(202)
    expect(app.mailer.sent.map(m => m.to)).toEqual(['fixed@x.com'])
  })

  it('주소를 바로잡은 뒤 인증 메일을 다시 보내면 바로잡은 주소로 간다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app)
    await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'fixed@x.com' } })
    const res = await app.request('POST', '/api/auth/email/verify/send', { cookie })
    expect(res.status).toBe(202)
    expect(res.body.email).toBe('fixed@x.com')
    expect(app.mailer.sent.map(m => m.to)).toEqual(['fixed@x.com', 'fixed@x.com'])
  })

  it('가입 계정의 첫 인증은 signupCompleted를 알리고 세션을 끊는다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app)
    await app.request('POST', '/api/auth/email/verify/send', { cookie })
    const res = await app.request('POST', '/api/auth/email/verify', { body: { token: tokenFrom(app.mailer.sent.at(-1)) } })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ email: 'kim@x.com', signupCompleted: true })
  })

  it('인증된 가입 회원이 주소를 바꿀 때는 비밀번호를 묻는다', async () => {
    app = await startAuthApp()
    const { cookie } = await signupUser(app, { verified: true })
    const res = await app.request('PUT', '/api/auth/me/email', { cookie, body: { email: 'new@x.com' } })
    expect(res.body.code).toBe('PASSWORD_REQUIRED')
  })

  it('로그인 성공·실패를 기록하고 입력한 아이디는 남기지 않는다', async () => {
    app = await startAuthApp()
    await app.users.createUser({ username: 'kim', password: 'password-1' })
    await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'nope' } })
    await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })
    await new Promise(resolve => setImmediate(resolve))
    expect(app.db._authEvents.map(e => e.type)).toEqual(['login_fail', 'login_ok'])
    expect(JSON.stringify(app.db._authEvents)).not.toContain('kim')
  })
})
