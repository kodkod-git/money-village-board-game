// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
import { WITHDRAWN_NAME } from './users.js'

let app
afterEach(() => app?.close())

const flush = () => new Promise(resolve => setImmediate(resolve))

describe('PUT /api/auth/me/profile', () => {
  it('이름·역할·소속을 고친다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/profile', { cookie, body: { displayName: ' 김 ', signupRole: 'teacher', affiliation: '학원' } })
    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({ displayName: '김', signupRole: 'teacher', affiliation: '학원' })
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.displayName).toBe('김')
  })

  it('이름이 비면 400 field=displayName', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    const res = await app.request('PUT', '/api/auth/me/profile', { cookie, body: { displayName: '' } })
    expect(res.status).toBe(400)
    expect(res.body.field).toBe('displayName')
  })
})

describe('PUT /api/auth/me/marketing', () => {
  it('동의하고 철회할 수 있다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/marketing', { cookie, body: { agreed: true } })).body.user.marketingAgreed).toBe(true)
    expect((await app.request('PUT', '/api/auth/me/marketing', { cookie, body: { agreed: false } })).body.user.marketingAgreed).toBe(false)
    expect(app.db._consents[0].withdrawnAt).not.toBeNull()
  })

  it('불리언이 아니면 400', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('PUT', '/api/auth/me/marketing', { cookie, body: { agreed: 'yes' } })).status).toBe(400)
  })
})

describe('POST /api/auth/consents', () => {
  async function staleSignup() {
    const user = await app.users.createSignupUser({ email: 'kim@x.com', password: 'password-1', displayName: '김' })
    await app.users.confirmEmail(user.id, 'kim@x.com')
    await app.db.updateUser(user.id, { termsVersion: 'old', privacyVersion: 'old' })
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    return login.cookie
  }

  it('재동의가 필요한 회원이 현재 버전에 동의하면 풀린다', async () => {
    app = await startAuthApp()
    const cookie = await staleSignup()
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.needsConsent).toBe(true)
    const res = await app.request('POST', '/api/auth/consents', { cookie, body: { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy } })
    expect(res.status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie })).body.user.needsConsent).toBe(false)
  })

  it('버전이 다르면 400 CONSENT_OUTDATED', async () => {
    app = await startAuthApp()
    const cookie = await staleSignup()
    const res = await app.request('POST', '/api/auth/consents', { cookie, body: { terms: 'old', privacy: LEGAL_VERSIONS.privacy } })
    expect(res.body.code).toBe('CONSENT_OUTDATED')
  })
})

describe('POST /api/auth/me/withdraw', () => {
  it('비밀번호가 없으면 PASSWORD_REQUIRED, 틀리면 WRONG_PASSWORD', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ username: 'kim' })
    expect((await app.request('POST', '/api/auth/me/withdraw', { cookie, body: {} })).body.code).toBe('PASSWORD_REQUIRED')
    expect((await app.request('POST', '/api/auth/me/withdraw', { cookie, body: { currentPassword: 'nope' } })).body.code).toBe('WRONG_PASSWORD')
  })

  it('탈퇴하면 식별 정보가 지워지고 세션·토큰이 사라지며 다시 로그인할 수 없다', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ username: 'kim', email: 'kim@x.com' })
    await app.emailTokens.issue(user.id, 'verify_email', 'kim@x.com')
    const res = await app.request('POST', '/api/auth/me/withdraw', { cookie, body: { currentPassword: 'password-1' } })
    expect(res.status).toBe(204)
    expect(res.cookie).toBe('mv_session=')
    expect(await app.users.getUser(user.id)).toMatchObject({ username: null, email: null, displayName: WITHDRAWN_NAME })
    expect((await app.request('GET', '/api/auth/me', { cookie })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'kim', password: 'password-1' } })).status).toBe(401)
    expect(app.db._emailTokens.size).toBe(0)
    await flush()
    expect(app.db._authEvents.map(e => e.type)).toContain('withdraw')
  })

  it('마지막 활성 마스터는 409 LAST_MASTER', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    const res = await app.request('POST', '/api/auth/me/withdraw', { cookie, body: { currentPassword: 'password-1' } })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('LAST_MASTER')
  })

  it('미인증 가입 회원은 탈퇴 대신 인증 안내를 받는다 (403)', async () => {
    app = await startAuthApp()
    await app.users.createSignupUser({ email: 'kim@x.com', password: 'password-1', displayName: '김' })
    const login = await app.request('POST', '/api/auth/login', { body: { login: 'kim@x.com', password: 'password-1' } })
    const res = await app.request('POST', '/api/auth/me/withdraw', { cookie: login.cookie, body: { currentPassword: 'password-1' } })
    expect(res.status).toBe(403)
  })
})
