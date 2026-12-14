// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { startAuthApp } from './testing/startAuthApp.js'

let app
afterEach(() => app?.close())

describe('접근 권한', () => {
  it('비로그인 401, teacher 403, master 200', async () => {
    app = await startAuthApp()
    const { cookie: teacher } = await app.loginAs({ role: 'teacher' })
    const { cookie: master } = await app.loginAs({ role: 'master' })
    expect((await app.request('GET', '/api/admin/users')).status).toBe(401)
    expect((await app.request('GET', '/api/admin/users', { cookie: teacher })).status).toBe(403)
    const res = await app.request('GET', '/api/admin/users', { cookie: master })
    expect(res.status).toBe(200)
    expect(res.body.users).toHaveLength(2)
    expect(res.body.users[0]).not.toHaveProperty('passwordHash')
    expect(res.body.users[0]).toHaveProperty('lastLoginAt')
  })
})

describe('POST /api/admin/users', () => {
  it('아이디 또는 이메일로 계정을 만든다 (기본 teacher)', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const res = await app.request('POST', '/api/admin/users', { cookie, body: { email: 'New@x.com', displayName: '새선생', password: 'password-1' } })
    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({ email: 'new@x.com', displayName: '새선생', role: 'teacher' })
  })

  it('아이디·이메일이 둘 다 없거나, 이메일 형식이 틀리거나, 비밀번호가 짧거나, 역할이 이상하면 400', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const bad = [
      { password: 'password-1' },
      { email: 'bad', password: 'password-1' },
      { username: 'lee', password: 'short' },
      { username: 'lee', password: 'password-1', role: 'king' },
      { username: 123, password: 'password-1' },
    ]
    for (const body of bad) {
      expect((await app.request('POST', '/api/admin/users', { cookie, body })).status).toBe(400)
    }
  })

  it('중복이면 409', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'boss' })
    expect((await app.request('POST', '/api/admin/users', { cookie, body: { username: 'boss', password: 'password-1' } })).status).toBe(409)
  })
})

describe('PATCH /api/admin/users/:id', () => {
  it('역할을 바꾸면 그 계정 세션이 끊긴다', async () => {
    app = await startAuthApp()
    const { cookie: master } = await app.loginAs({ role: 'master' })
    const { user, cookie: teacher } = await app.loginAs({ role: 'teacher' })
    const res = await app.request('PATCH', `/api/admin/users/${user.id}`, { cookie: master, body: { role: 'member' } })
    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe('member')
    expect((await app.request('GET', '/api/auth/me', { cookie: teacher })).status).toBe(401)
  })

  it('다른 master는 강등할 수 있다 (자기 자신 강등은 위 테스트처럼 400)', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const other = await app.users.createUser({ username: 'm2', password: 'password-1', role: 'master' })
    expect((await app.request('PATCH', `/api/admin/users/${other.id}`, { cookie, body: { role: 'teacher' } })).status).toBe(200)
  })

  it('자기 역할은 바꿀 수 없다 (400)', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ role: 'master' })
    await app.users.createUser({ username: 'm2', password: 'password-1', role: 'master' })
    expect((await app.request('PATCH', `/api/admin/users/${user.id}`, { cookie, body: { role: 'teacher' } })).status).toBe(400)
  })

  it('잘못된 역할 400, 없는 계정 404', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const { user } = await app.loginAs({ role: 'teacher' })
    expect((await app.request('PATCH', `/api/admin/users/${user.id}`, { cookie, body: { role: 'x' } })).status).toBe(400)
    expect((await app.request('PATCH', '/api/admin/users/nope', { cookie, body: { role: 'member' } })).status).toBe(404)
  })
})

describe('DELETE /api/admin/users/:id', () => {
  it('비활성화하면 세션이 끊기고 로그인도 안 된다', async () => {
    app = await startAuthApp()
    const { cookie: master } = await app.loginAs({ role: 'master' })
    const { user, cookie: teacher } = await app.loginAs({ role: 'teacher', username: 'lee' })
    expect((await app.request('DELETE', `/api/admin/users/${user.id}`, { cookie: master })).status).toBe(204)
    expect((await app.request('GET', '/api/auth/me', { cookie: teacher })).status).toBe(401)
    expect((await app.request('POST', '/api/auth/login', { body: { login: 'lee', password: 'password-1' } })).status).toBe(401)
    const list = (await app.request('GET', '/api/admin/users', { cookie: master })).body.users
    expect(list.find(u => u.id === user.id).deactivatedAt).toEqual(expect.any(String))
  })

  it('자기 자신은 비활성화할 수 없다 (400)', async () => {
    app = await startAuthApp()
    const { user: me, cookie } = await app.loginAs({ role: 'master' })
    expect((await app.request('DELETE', `/api/admin/users/${me.id}`, { cookie })).status).toBe(400)
  })

  it('대문자로 쓴 자기 id도 자기 자신으로 본다 (400)', async () => {
    app = await startAuthApp()
    const { user, cookie } = await app.loginAs({ role: 'master' })
    expect((await app.request('DELETE', `/api/admin/users/${user.id.toUpperCase()}`, { cookie })).status).toBe(400)
  })

  it('활성 master가 둘 이상이면 다른 master를 비활성화할 수 있다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    const other = await app.users.createUser({ username: 'm2', password: 'password-1', role: 'master' })
    expect((await app.request('DELETE', `/api/admin/users/${other.id}`, { cookie })).status).toBe(204)
  })

  it('없는 계정은 404', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master' })
    expect((await app.request('DELETE', '/api/admin/users/nope', { cookie })).status).toBe(404)
  })
})

describe('회원 관리와 가입 회원', () => {
  it('목록에 가입 회원 필드가 있다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    await app.users.createSignupUser({ email: 'p@x.com', password: 'password-1', displayName: '부모', signupRole: 'teacher' })
    const res = await app.request('GET', '/api/admin/users', { cookie })
    expect(res.body.users.find(u => u.email === 'p@x.com')).toMatchObject({
      selfSignup: true, signupRole: 'teacher', emailVerified: false, withdrawnAt: null,
    })
  })

  it('탈퇴한 계정은 역할 변경·비활성화가 409 WITHDRAWN', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    const target = await app.users.createUser({ username: 'gone', password: 'password-1' })
    await app.users.withdraw(target.id)
    const patch = await app.request('PATCH', `/api/admin/users/${target.id}`, { cookie, body: { role: 'teacher' } })
    expect(patch.status).toBe(409)
    expect(patch.body.code).toBe('WITHDRAWN')
    expect((await app.request('DELETE', `/api/admin/users/${target.id}`, { cookie })).status).toBe(409)
  })

  it('역할 변경·비활성화를 접속 기록에 남긴다', async () => {
    app = await startAuthApp()
    const { cookie } = await app.loginAs({ role: 'master', username: 'admin' })
    const target = await app.users.createUser({ username: 't', password: 'password-1', role: 'member' })
    await app.request('PATCH', `/api/admin/users/${target.id}`, { cookie, body: { role: 'teacher' } })
    await app.request('DELETE', `/api/admin/users/${target.id}`, { cookie })
    await new Promise(resolve => setImmediate(resolve))
    expect(app.db._authEvents.map(e => e.type)).toEqual(expect.arrayContaining(['role_change', 'deactivate']))
  })
})
