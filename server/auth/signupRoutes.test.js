// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'
import { isSignupOpen } from './signupRoutes.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

let app
afterEach(() => app?.close())

const BODY = {
  email: 'Kim@X.com', password: 'password-1', displayName: ' 김 ', signupRole: 'parent', affiliation: '',
  consents: { age14: true, terms: true, privacy: true, marketing: false },
  versions: { ...LEGAL_VERSIONS },
  website: '',
}

const signup = (body = BODY) => app.request('POST', '/api/auth/signup', { body })
const waitMail = count => vi.waitFor(() => expect(app.mailer.sent).toHaveLength(count))

describe('isSignupOpen', () => {
  it('SIGNUP_READY와 SIGNUP_ENABLED=true가 모두 있어야 연다', () => {
    expect(isSignupOpen({ SIGNUP_ENABLED: 'true' }, true)).toBe(true)
    expect(isSignupOpen({ SIGNUP_ENABLED: 'true' }, false)).toBe(false)
    expect(isSignupOpen({}, true)).toBe(false)
  })
})

describe('GET /api/auth/config', () => {
  it('가입 열림 여부를 알려 준다', async () => {
    app = await startAuthApp({ signupOpen: () => false })
    expect((await app.request('GET', '/api/auth/config')).body).toEqual({ signupEnabled: false })
  })
})

describe('POST /api/auth/signup', () => {
  it('새 주소: 202, 가입 회원 생성, 동의 기록, 인증 메일, 접속 기록', async () => {
    app = await startAuthApp()
    const res = await signup()
    expect(res.status).toBe(202)
    expect(res.body).toEqual({ message: '메일함을 확인해 주세요' })
    await waitMail(1)
    expect(app.mailer.sent[0]).toMatchObject({ to: 'kim@x.com', subject: '[머니빌리지] 이메일 인증' })
    const user = await app.users.findByEmail('kim@x.com')
    expect(user).toMatchObject({
      role: 'member', selfSignup: true, username: null, displayName: '김', signupRole: 'parent', affiliation: null,
      termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, marketingAgreedAt: null,
    })
    expect(app.db._consents.map(c => c.kind)).toEqual(['age_14', 'terms', 'privacy'])
    expect(app.db._authEvents.map(e => e.type)).toContain('signup')
  })

  it('마케팅에 동의하면 기록과 사본이 남는다', async () => {
    app = await startAuthApp()
    await signup({ ...BODY, consents: { ...BODY.consents, marketing: true } })
    await waitMail(1)
    expect((await app.users.findByEmail('kim@x.com')).marketingAgreedAt).not.toBeNull()
    expect(app.db._consents.map(c => c.kind)).toContain('marketing')
  })

  it('이미 쓰는 주소: 같은 202, 계정은 그대로, "이미 가입된" 메일', async () => {
    app = await startAuthApp()
    const existing = await app.users.createUser({ username: 'kim', email: 'kim@x.com', displayName: '원래', password: 'old-password' })
    const res = await signup()
    expect(res.status).toBe(202)
    expect(res.body).toEqual({ message: '메일함을 확인해 주세요' })
    await waitMail(1)
    expect(app.mailer.sent[0].subject).toBe('[머니빌리지] 이미 가입된 이메일')
    expect(app.mailer.sent[0].text).toContain('http://localhost:5173/forgot-password')
    expect(await app.users.getUser(existing.id)).toMatchObject({ displayName: '원래', selfSignup: false })
    expect(await app.users.verifyLogin('kim', 'old-password')).not.toBeNull()
  })

  it('미인증 가입 계정의 주소: 새 입력으로 덮어쓰고 인증 메일을 다시 보낸다', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    await signup({ ...BODY, password: 'password-2', displayName: '이' })
    await waitMail(2)
    expect(app.mailer.sent[1].subject).toBe('[머니빌리지] 이메일 인증')
    expect(await app.users.verifyLogin('kim@x.com', 'password-2')).toMatchObject({ displayName: '이' })
  })

  it('덮어쓰기 전에 만든 세션은 무효가 된다 (남의 주소로 가입해 둔 세션 탈취 방지)', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    const cookieA = login.cookie
    expect((await app.request('GET', '/api/auth/me', { cookie: cookieA })).status).toBe(200)
    await signup({ ...BODY, password: 'password-2' })
    await waitMail(2)
    expect((await app.request('GET', '/api/auth/me', { cookie: cookieA })).status).toBe(401)
    // 덮어쓰기 전에 나간 인증 링크도 쓸 수 없다
    const oldToken = new URL(app.mailer.sent[0].text.match(/https?:\/\/\S+/)[0]).searchParams.get('token')
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token: oldToken } })).status).toBe(400)
  })

  it('처음 인증하면 그 계정의 기존 세션이 끊긴다', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    const cookie = (await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })).cookie
    expect((await app.request('GET', '/api/auth/me', { cookie })).status).toBe(200)
    const token = new URL(app.mailer.sent[0].text.match(/https?:\/\/\S+/)[0]).searchParams.get('token')
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token } })).status).toBe(200)
    expect((await app.request('GET', '/api/auth/me', { cookie })).status).toBe(401)
  })

  it('중지된 가입 계정의 주소는 덮어쓰지 않고 "이미 가입된" 메일을 보낸다', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    const existing = await app.users.findByEmail('kim@x.com')
    await app.users.deactivate(existing.id)
    await signup({ ...BODY, password: 'password-2' })
    await waitMail(2)
    expect(app.mailer.sent[1].subject).toBe('[머니빌리지] 이미 가입된 이메일')
    expect(await app.users.verifyLogin('kim@x.com', 'password-1')).toBeNull()
    expect((await app.db.getUserById(existing.id)).passwordHash).toBe(existing.passwordHash)
  })

  it('숨은 칸에 값이 있으면 같은 202, 아무것도 만들지 않는다', async () => {
    app = await startAuthApp()
    const res = await signup({ ...BODY, website: 'http://spam' })
    expect(res.status).toBe(202)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(app.mailer.sent).toHaveLength(0)
    expect(await app.users.findByEmail('kim@x.com')).toBeNull()
  })

  it('응답은 메일 발송을 기다리지 않는다', async () => {
    const hanging = { sent: [], send: () => new Promise(() => {}) }
    app = await startAuthApp({ mailerOverride: hanging })
    expect((await signup()).status).toBe(202)
  })

  it('가입이 닫혀 있으면 404 SIGNUP_CLOSED', async () => {
    app = await startAuthApp({ signupOpen: () => false })
    const res = await signup()
    expect(res.status).toBe(404)
    expect(res.body.code).toBe('SIGNUP_CLOSED')
  })

  it.each([
    [{ consents: { ...BODY.consents, age14: false } }, 'consents'],
    [{ consents: { ...BODY.consents, terms: false } }, 'consents'],
    [{ consents: { ...BODY.consents, privacy: undefined } }, 'consents'],
    [{ email: 'bad' }, 'email'],
    [{ password: 'short' }, 'password'],
    [{ displayName: '   ' }, 'displayName'],
    [{ signupRole: 'master' }, 'signupRole'],
    [{ affiliation: 'a'.repeat(41) }, 'affiliation'],
  ])('입력 오류 %j → 400 field=%s', async (patch, field) => {
    app = await startAuthApp()
    const res = await signup({ ...BODY, ...patch })
    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ code: 'INVALID_INPUT', field })
  })

  it('화면이 보여 준 약관 버전이 다르면 400 CONSENT_OUTDATED', async () => {
    app = await startAuthApp()
    const res = await signup({ ...BODY, versions: { ...LEGAL_VERSIONS, terms: 'old' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('CONSENT_OUTDATED')
    const marketing = await signup({
      ...BODY, consents: { ...BODY.consents, marketing: true }, versions: { ...LEGAL_VERSIONS, marketing: 'old' },
    })
    expect(marketing.body.code).toBe('CONSENT_OUTDATED')
  })

  it('가입 후 인증하면 needsVerification이 풀린다', async () => {
    app = await startAuthApp()
    await signup()
    await waitMail(1)
    const token = new URL(app.mailer.sent[0].text.match(/https?:\/\/\S+/)[0]).searchParams.get('token')
    expect((await app.request('POST', '/api/auth/email/verify', { body: { token } })).status).toBe(200)
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    expect(login.body.user).toMatchObject({ needsVerification: false, needsConsent: false, emailVerified: true })
  })
})
