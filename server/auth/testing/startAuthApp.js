// 라우터 테스트용: 메모리 저장소로 실제 미들웨어·라우터를 띄우고, 쿠키를 다루는 요청 함수를 준다.
import express from 'express'
import { once } from 'node:events'
import { createMemoryAuthDb } from '../memoryDb.js'
import { createUserService } from '../users.js'
import { createSessionStore } from '../sessions.js'
import { createAuthMiddleware, requireSameOrigin } from '../middleware.js'
import { createAuthRouter } from '../routes.js'
import { createUserAdminRouter } from '../userAdminRoutes.js'
import { createEmailTokenService } from '../emailTokens.js'
import { createSignupRouter } from '../signupRoutes.js'
import { createAccountRouter } from '../accountRoutes.js'
import { createAuthEvents } from '../authEvents.js'
import { createMailer } from '../../mail/mailer.js'

const pass = (_req, _res, next) => next()

export async function startAuthApp({
  loginLimiters = [], passwordLimiter = pass, accountLimiter = pass,
  emailSendLimiter = pass, resetRequestLimiters = [], tokenLimiter = pass,
  signupOpen = () => true, signupLimiters = [], mailerOverride = null, withdrawLimiter = pass,
} = {}) {
  const db = createMemoryAuthDb()
  const users = createUserService(db)
  const sessions = createSessionStore({ db, users })
  const emailTokens = createEmailTokenService({ db })
  const authEvents = createAuthEvents({ db })
  const mailer = mailerOverride ?? createMailer({ config: { mode: 'memory' }, log: () => {} })
  const { loadSession } = createAuthMiddleware({ sessions })

  const app = express()
  app.use(express.json())
  app.use('/api', loadSession)
  app.use('/api', requireSameOrigin(['http://localhost:5173']))
  app.use('/api/auth', createAuthRouter({
    users, sessions, secureCookies: false, loginLimiters, passwordLimiter,
    mailer, appOrigin: 'http://localhost:5173', emailTokens, emailSendLimiter, resetRequestLimiters, tokenLimiter, authEvents,
  }))
  app.use('/api/auth', createSignupRouter({
    users, emailTokens, sessions, mailer, appOrigin: 'http://localhost:5173', authEvents, signupOpen, signupLimiters,
  }))
  app.use('/api/auth', createAccountRouter({ users, sessions, emailTokens, authEvents, secureCookies: false, withdrawLimiter }))
  app.use('/api/admin/users', createUserAdminRouter({ users, sessions, accountLimiter, authEvents }))

app.use((err, _req, res, _next) => {
  console.error(err)
  if (res.headersSent) return
  res.status(500).json({ error: '서버 오류가 발생했습니다' })
})

  const server = app.listen(0)
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`

  async function request(method, path, { body, cookie, origin } = {}) {
    const headers = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (cookie) headers.Cookie = cookie
    if (origin) headers.Origin = origin
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    const setCookies = res.headers.getSetCookie()
    return {
      status: res.status,
      body: text.startsWith('{') ? JSON.parse(text) : null,
      setCookies,
      // "mv_session=값" 형태. 쿠키를 지운 응답이면 값이 빈 문자열이다.
      cookie: setCookies.map(c => c.split(';')[0]).find(c => c.startsWith('mv_session=')) ?? null,
    }
  }

  async function loginAs({ role = 'teacher', username, email, password = 'password-1', remember = false } = {}) {
    const name = username ?? (email ? undefined : `${role}-${Math.random().toString(36).slice(2, 8)}`)
    const user = await users.createUser({ username: name, email, password, role })
    const res = await request('POST', '/api/auth/login', { body: { login: name ?? email, password, remember } })
    return { user, cookie: res.cookie }
  }

  return { request, loginAs, users, sessions, db, mailer, emailTokens, authEvents, close: () => server.close() }
}
