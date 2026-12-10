// /api/auth: 로그인·로그아웃·내 정보·내 비밀번호·내 이메일.
import express from 'express'
import { publicUser, isValidEmail, MIN_PASSWORD_LENGTH } from './users.js'
import { requireRole } from './middleware.js'
import { setSessionCookie, clearSessionCookie } from './cookies.js'
import { SHORT_SESSION_MS, LONG_SESSION_MS } from './sessions.js'

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0
}

// 주입 항목:
//   users, sessions   users.js / sessions.js 서비스
//   secureCookies     운영(HTTPS)에서 true
//   loginLimiters     /login에 순서대로 적용할 미들웨어 배열
//   passwordLimiter   /me/password용 (계정 기준)
export function createAuthRouter({ users, sessions, secureCookies, loginLimiters, passwordLimiter }) {
  const router = express.Router()

  router.post('/login', ...loginLimiters, async (req, res) => {
    const { login, password, remember } = req.body ?? {}
    if (!isNonEmptyString(login) || !isNonEmptyString(password)) {
      return res.status(400).json({ error: '아이디(이메일)와 비밀번호를 입력해주세요' })
    }
    const user = await users.verifyLogin(login, password)
    if (!user) return res.status(401).json({ error: '아이디(이메일) 또는 비밀번호가 올바르지 않습니다' })
    const keep = remember === true
    const { token } = await sessions.createSession(user.id, { remember: keep })
    await users.touchLastLogin(user.id).catch(err => console.error('touchLastLogin failed:', err))
    // 쿠키 수명은 서버 세션 수명과 같은 상수로 준다 (계산하면 몇 ms 차이로 초 단위가 하나 줄어든다).
    setSessionCookie(res, token, { maxAgeMs: keep ? LONG_SESSION_MS : SHORT_SESSION_MS, secure: secureCookies })
    res.json({ user: publicUser(user) })
  })

  router.post('/logout', async (req, res) => {
    try {
      if (req.sessionToken) await sessions.deleteSession(req.sessionToken)
    } catch (err) {
      console.error('logout deleteSession failed:', err)
    } finally {
      clearSessionCookie(res, { secure: secureCookies })
      res.status(204).end()
    }
  })

  router.get('/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
    res.json({ user: publicUser(req.user) })
  })

  router.put('/me/password', requireRole('member'), passwordLimiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {}
    if (!isNonEmptyString(currentPassword)) return res.status(400).json({ error: '현재 비밀번호를 입력해주세요' })
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    // 401은 "로그인이 풀렸다"는 뜻으로만 쓴다. 비밀번호가 틀린 것은 400.
    if (!(await users.verifyPassword(req.user.id, currentPassword))) {
      return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' })
    }
    await users.updatePassword(req.user.id, newPassword)
    await sessions.deleteUserSessions(req.user.id, { exceptToken: req.sessionToken })
    await sessions.evictUser(req.user.id)
    res.status(204).end()
  })

  router.put('/me/email', requireRole('member'), async (req, res) => {
    const { email } = req.body ?? {}
    if (email === '') {
      if (!req.user.username) return res.status(400).json({ error: '아이디가 없는 계정은 이메일을 지울 수 없습니다' })
    } else if (!isValidEmail(email)) {
      return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    }
    try {
      const updated = await users.updateEmail(req.user.id, email || null)
      await sessions.evictUser(req.user.id)
      res.json({ user: publicUser(updated) })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 사용 중인 이메일입니다' })
      throw err
    }
  })

  return router
}
