// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import express from 'express'
import { once } from 'node:events'
import { createAdminAccountRouter } from './adminAccountRoutes.js'
import { createLimiter } from './security.js'

const MASTER = { adminId: 'm1', username: 'admin', isSuper: true }
const TEACHER = { adminId: 't1', username: 'kim', isSuper: false }

function fakeAdmins(overrides = {}) {
  return {
    verifyAdminPassword: vi.fn(async (u, p) => (p === 'right-password' ? { id: 'x1', username: u, isSuper: false } : null)),
    createAdmin: vi.fn(async u => ({ id: 'n1', username: u, isSuper: false })),
    updateAdminPassword: vi.fn(async () => {}),
    ...overrides,
  }
}

// 요청이 throw 해도 서버가 남지 않도록 afterEach에서 모두 닫는다.
const started = []
afterEach(() => {
  while (started.length) started.pop().close()
})

const pass = (_req, _res, next) => next()

// adminFromHeader: true면 x-admin 헤더('master' | 'teacher')로 로그인한 관리자를 고른다.
async function startApp({ admins = fakeAdmins(), admin = TEACHER, adminFromHeader = false, limiters } = {}) {
  const app = express()
  app.use(express.json())
  const requireAdmin = (req, res, next) => {
    const who = adminFromHeader ? { master: MASTER, teacher: TEACHER }[req.get('x-admin')] : admin
    if (!who) return res.status(401).json({ error: 'Missing token' })
    req.admin = who
    next()
  }
  app.use('/api/admin', createAdminAccountRouter({
    admins,
    requireAdmin,
    signToken: a => `token-${a.username}`,
    loginLimiters: limiters?.login ?? [pass],
    accountLimiter: limiters?.account ?? pass,
    passwordLimiter: limiters?.password ?? pass,
  }))
  const server = app.listen(0)
  started.push(server)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/admin`
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : null }
  }
  return { call }
}

describe('POST /login', () => {
  it('맞는 비밀번호면 토큰과 프로필을 준다', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: 'right-password' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ token: 'token-kim', username: 'kim', isSuper: false })
  })

  it('틀린 비밀번호면 401', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: 'nope' })
    expect(res.status).toBe(401)
  })

  it('아이디가 문자열이 아니면 400', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 1, password: 'x' })
    expect(res.status).toBe(400)
  })

  it('비밀번호가 문자열이 아니면 400', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: { a: 1 } })
    expect(res.status).toBe(400)
  })

  it('같은 아이디로 6번째 실패하면 429', async () => {
    const app = await startApp({ limiters: { login: [createLimiter({ key: 'ip', limit: 30 }), createLimiter({ key: 'ip+username' })] } })
    const statuses = []
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.call('POST', '/login', { username: 'kim', password: 'nope' })).status)
    }
    const other = await app.call('POST', '/login', { username: 'lee', password: 'right-password' })
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
    expect(other.status).toBe(200)
  })

  it('아이디를 바꿔 가며 실패해도 IP 기준으로 막힌다', async () => {
    const app = await startApp({ limiters: { login: [createLimiter({ key: 'ip', limit: 3 })] } })
    const statuses = []
    for (const u of ['a', 'b', 'c', 'd']) {
      statuses.push((await app.call('POST', '/login', { username: u, password: 'nope' })).status)
    }
    expect(statuses).toEqual([401, 401, 401, 429])
  })
})

describe('POST /signup', () => {
  it('없어졌다 (404)', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/signup', { username: 'x', password: 'y' })
    expect(res.status).toBe(404)
  })
})

describe('POST /accounts', () => {
  it('마스터가 아니면 403', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: TEACHER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    expect(res.status).toBe(403)
    expect(admins.createAdmin).not.toHaveBeenCalled()
  })

  it('마스터면 201과 계정 정보를 주고 토큰은 주지 않는다', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: ' lee ', password: 'password-123' })
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ id: 'n1', username: 'lee' })
    expect(admins.createAdmin).toHaveBeenCalledWith('lee', 'password-123')
  })

  it('비밀번호가 8자 미만이면 400', async () => {
    const app = await startApp({ admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'short' })
    expect(res.status).toBe(400)
  })

  it('아이디가 비었으면 400', async () => {
    const app = await startApp({ admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: '  ', password: 'password-123' })
    expect(res.status).toBe(400)
  })

  it('아이디가 문자열이 아니면 400', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: {}, password: 'password-123' })
    expect(res.status).toBe(400)
    expect(admins.createAdmin).not.toHaveBeenCalled()
  })

  it('중복 아이디면 409', async () => {
    const admins = fakeAdmins({ createAdmin: vi.fn(async () => { throw Object.assign(new Error('dup'), { code: '23505' }) }) })
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    expect(res.status).toBe(409)
  })

  it('로그인하지 않았으면 401', async () => {
    const app = await startApp({ admin: null })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    expect(res.status).toBe(401)
  })
})

describe('PUT /me/password', () => {
  it('현재 비밀번호가 맞으면 내 id로 비밀번호를 바꾼다', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: TEACHER })
    const res = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'new-password-1' })
    expect(res.status).toBe(204)
    expect(admins.verifyAdminPassword).toHaveBeenCalledWith('kim', 'right-password')
    expect(admins.updateAdminPassword).toHaveBeenCalledWith('t1', 'new-password-1')
  })

  it('현재 비밀번호가 틀리면 401', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins })
    const res = await app.call('PUT', '/me/password', { currentPassword: 'nope', newPassword: 'new-password-1' })
    expect(res.status).toBe(401)
    expect(admins.updateAdminPassword).not.toHaveBeenCalled()
  })

  it('새 비밀번호가 8자 미만이면 400', async () => {
    const app = await startApp()
    const res = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'short' })
    expect(res.status).toBe(400)
  })

  it('현재 비밀번호가 문자열이 아니면 400', async () => {
    const app = await startApp()
    const res = await app.call('PUT', '/me/password', { currentPassword: 123, newPassword: 'new-password-1' })
    expect(res.status).toBe(400)
  })

  it('관리자 계정별로 제한한다: 선생님이 막혀도 마스터는 통과', async () => {
    const passwordLimiter = createLimiter({ key: 'admin' })
    const app = await startApp({ adminFromHeader: true, limiters: { password: passwordLimiter } })
    const statuses = []
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.call('PUT', '/me/password', { currentPassword: 'nope', newPassword: 'new-password-1' }, { 'x-admin': 'teacher' })).status)
    }
    const master = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'new-password-1' }, { 'x-admin': 'master' })
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
    expect(master.status).toBe(204)
  })
})
