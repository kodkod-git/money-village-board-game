// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import express from 'express'
import { once } from 'node:events'
import { createClassPassRouter, buildJoinUrl } from './classPassRoutes.js'
import { createClassPassLoader } from './accessPolicy.js'
import { signClassPass } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
let server

afterEach(() => server?.close())

async function start() {
  const app = express()
  app.use(express.json())
  app.use('/api', createClassPassLoader({ secret: SECRET }))
  app.use('/api/class-pass', createClassPassRouter({ secret: SECRET, secureCookies: false }))
  server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  return async (method, path, { body, cookie } = {}) => {
    const headers = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (cookie) headers.Cookie = cookie
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    const setCookie = res.headers.getSetCookie().find(c => c.startsWith('mv_class_pass=')) ?? null
    return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : null, setCookie }
  }
}

describe('POST /api/class-pass', () => {
  it('유효한 토큰이면 HttpOnly 쿠키를 걸고 수업 id를 돌려준다', async () => {
    const request = await start()
    const { token } = signClassPass({ classId: 'c1', secret: SECRET })
    const res = await request('POST', '/api/class-pass', { body: { token } })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ classId: 'c1', expiresAt: expect.any(String) })
    expect(res.setCookie).toMatch(/HttpOnly/i)
    expect(res.setCookie).toMatch(/SameSite=Lax/i)
  })

  it('무효 토큰이면 400 INVALID_PASS, 쿠키 없음', async () => {
    const request = await start()
    const res = await request('POST', '/api/class-pass', { body: { token: 'c1.1.bad' } })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('INVALID_PASS')
    expect(res.setCookie).toBeNull()
  })
})

describe('GET /api/class-pass/me', () => {
  it('쿠키가 있으면 수업 id, 없으면 401', async () => {
    const request = await start()
    const { token } = signClassPass({ classId: 'c1', secret: SECRET })
    expect((await request('GET', '/api/class-pass/me', { cookie: `mv_class_pass=${token}` })).body.classId).toBe('c1')
    expect((await request('GET', '/api/class-pass/me')).status).toBe(401)
  })
})

describe('buildJoinUrl', () => {
  it('요청 프로토콜·호스트로 /join 주소를 만든다', () => {
    const req = { protocol: 'https', get: name => (name === 'host' ? 'mv.example.com' : undefined) }
    expect(buildJoinUrl(req, { classId: 'c1', t: 'a.b.c' })).toBe('https://mv.example.com/join?classId=c1&t=a.b.c')
  })
})
