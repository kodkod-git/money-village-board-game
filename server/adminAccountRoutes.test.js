// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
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

async function startApp({ admins = fakeAdmins(), admin = TEACHER, limiters } = {}) {
  const app = express()
  app.use(express.json())
  const requireAdmin = (req, res, next) => {
    if (!admin) return res.status(401).json({ error: 'Missing token' })
    req.admin = admin
    next()
  }
  app.use('/api/admin', createAdminAccountRouter({
    admins,
    requireAdmin,
    signToken: a => `token-${a.username}`,
    loginLimiter: limiters?.login ?? ((_req, _res, next) => next()),
    accountLimiter: limiters?.account ?? ((_req, _res, next) => next()),
  }))
  const server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/admin`
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : null }
  }
  return { call, close: () => server.close() }
}

describe('POST /login', () => {
  it('맞는 비밀번호면 토큰과 프로필을 준다', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: 'right-password' })
    app.close()
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ token: 'token-kim', username: 'kim', isSuper: false })
  })

  it('틀린 비밀번호면 401', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/login', { username: 'kim', password: 'nope' })
    app.close()
    expect(res.status).toBe(401)
  })

  it('같은 아이디로 6번째 실패하면 429', async () => {
    const app = await startApp({ limiters: { login: createLimiter({ byUsername: true }) } })
    const statuses = []
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.call('POST', '/login', { username: 'kim', password: 'nope' })).status)
    }
    const other = await app.call('POST', '/login', { username: 'lee', password: 'right-password' })
    app.close()
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
    expect(other.status).toBe(200)
  })
})

describe('POST /signup', () => {
  it('없어졌다 (404)', async () => {
    const app = await startApp()
    const res = await app.call('POST', '/signup', { username: 'x', password: 'y' })
    app.close()
    expect(res.status).toBe(404)
  })
})

describe('POST /accounts', () => {
  it('마스터가 아니면 403', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: TEACHER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    app.close()
    expect(res.status).toBe(403)
    expect(admins.createAdmin).not.toHaveBeenCalled()
  })

  it('마스터면 201과 계정 정보를 주고 토큰은 주지 않는다', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: ' lee ', password: 'password-123' })
    app.close()
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ id: 'n1', username: 'lee' })
    expect(admins.createAdmin).toHaveBeenCalledWith('lee', 'password-123')
  })

  it('비밀번호가 8자 미만이면 400', async () => {
    const app = await startApp({ admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'short' })
    app.close()
    expect(res.status).toBe(400)
  })

  it('아이디가 비었으면 400', async () => {
    const app = await startApp({ admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: '  ', password: 'password-123' })
    app.close()
    expect(res.status).toBe(400)
  })

  it('중복 아이디면 409', async () => {
    const admins = fakeAdmins({ createAdmin: vi.fn(async () => { throw Object.assign(new Error('dup'), { code: '23505' }) }) })
    const app = await startApp({ admins, admin: MASTER })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    app.close()
    expect(res.status).toBe(409)
  })

  it('로그인하지 않았으면 401', async () => {
    const app = await startApp({ admin: null })
    const res = await app.call('POST', '/accounts', { username: 'lee', password: 'password-123' })
    app.close()
    expect(res.status).toBe(401)
  })
})

describe('PUT /me/password', () => {
  it('현재 비밀번호가 맞으면 내 id로 비밀번호를 바꾼다', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins, admin: TEACHER })
    const res = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'new-password-1' })
    app.close()
    expect(res.status).toBe(204)
    expect(admins.verifyAdminPassword).toHaveBeenCalledWith('kim', 'right-password')
    expect(admins.updateAdminPassword).toHaveBeenCalledWith('t1', 'new-password-1')
  })

  it('현재 비밀번호가 틀리면 401', async () => {
    const admins = fakeAdmins()
    const app = await startApp({ admins })
    const res = await app.call('PUT', '/me/password', { currentPassword: 'nope', newPassword: 'new-password-1' })
    app.close()
    expect(res.status).toBe(401)
    expect(admins.updateAdminPassword).not.toHaveBeenCalled()
  })

  it('새 비밀번호가 8자 미만이면 400', async () => {
    const app = await startApp()
    const res = await app.call('PUT', '/me/password', { currentPassword: 'right-password', newPassword: 'short' })
    app.close()
    expect(res.status).toBe(400)
  })
})
