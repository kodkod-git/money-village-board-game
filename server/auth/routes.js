// /api/auth: 로그인·로그아웃·내 정보·내 비밀번호·내 이메일·이메일 인증·비밀번호 재설정. 가입은 signupRoutes.js, 내 정보 수정·탈퇴는 accountRoutes.js.
import express from 'express'
import { publicUser, isValidEmail, normalizeEmail, MIN_PASSWORD_LENGTH } from './users.js'
import { requireRole } from './middleware.js'
import { noopAuthEvents } from './authEvents.js'
import { setSessionCookie, clearSessionCookie } from './cookies.js'
import { SHORT_SESSION_MS, LONG_SESSION_MS } from './sessions.js'
import {
  buildEmailLink, verifyEmailMail, changeEmailMail, emailChangeNoticeMail, resetPasswordMail,
} from '../mail/templates.js'

const pass = (_req, _res, next) => next()
const MAIL_FAILED = { error: '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요', code: 'MAIL_FAILED' }
const INVALID_TOKEN = { error: '링크가 만료되었거나 올바르지 않아요', code: 'INVALID_TOKEN' }
const ALREADY_VERIFIED = { error: '이미 인증된 이메일입니다', code: 'ALREADY_VERIFIED' }
const RESET_REQUESTED = { message: '가입된 인증 이메일이면 재설정 메일을 보냈어요' }

function mailErrorDetail(err) {
  return err?.status ?? err?.message ?? err
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0
}

// 주입 항목:
//   users, sessions        users.js / sessions.js 서비스
//   secureCookies          운영(HTTPS)에서 true
//   loginLimiters          /login에 순서대로 적용할 미들웨어 배열
//   passwordLimiter        /me/password용 (계정 기준)
//   mailer                 server/mail/mailer.js (항상 mailer.send로 부른다)
//   appOrigin              메일 링크의 기준 주소 (요청 Host를 쓰지 않는다)
//   emailTokens            emailTokens.js 서비스
//   emailSendLimiter       인증 메일 보내기·이메일 변경용 (계정 기준)
//   resetRequestLimiters   재설정 요청용 미들웨어 배열
//   tokenLimiter           토큰을 받는 경로용 (IP 기준)
//   authEvents             authEvents.js 서비스 (접속 기록)
export function createAuthRouter({
  users, sessions, secureCookies, loginLimiters, passwordLimiter,
  mailer, appOrigin, emailTokens, emailSendLimiter = pass, resetRequestLimiters = [], tokenLimiter = pass, authEvents = noopAuthEvents,
}) {
  const router = express.Router()

  // 인증 토큰을 만들고 메일을 보낸다. 보내지 못하면 503을 응답하고 false.
  async function sendVerifyMail(res, user, email, template) {
    const token = await emailTokens.issue(user.id, 'verify_email', email)
    const link = buildEmailLink(appOrigin, '/verify-email', token)
    try {
      await mailer.send({ to: email, ...template({ link }) })
      return true
    } catch (err) {
      console.error('verify mail send failed:', mailErrorDetail(err))
      res.status(503).json(MAIL_FAILED)
      return false
    }
  }

  router.post('/login', ...loginLimiters, async (req, res) => {
    const { login, password, remember } = req.body ?? {}
    if (!isNonEmptyString(login) || !isNonEmptyString(password)) {
      return res.status(400).json({ error: '아이디(이메일)와 비밀번호를 입력해주세요' })
    }
    const user = await users.verifyLogin(login, password)
    if (!user) {
      authEvents.record('login_fail', { ip: req.ip })
      return res.status(401).json({ error: '아이디(이메일) 또는 비밀번호가 올바르지 않습니다' })
    }
    const keep = remember === true
    const { token } = await sessions.createSession(user.id, { remember: keep })
    await users.touchLastLogin(user.id).catch(err => console.error('touchLastLogin failed:', err))
    // 쿠키 수명은 서버 세션 수명과 같은 상수로 준다 (계산하면 몇 ms 차이로 초 단위가 하나 줄어든다).
    setSessionCookie(res, token, { maxAgeMs: keep ? LONG_SESSION_MS : SHORT_SESSION_MS, secure: secureCookies })
    authEvents.record('login_ok', { userId: user.id, ip: req.ip })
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
    authEvents.record('password_change', { userId: req.user.id, ip: req.ip })
    await emailTokens.revokeAll(req.user.id)
    await sessions.deleteUserSessions(req.user.id, { exceptToken: req.sessionToken })
    await sessions.evictUser(req.user.id)
    res.status(204).end()
  })

  // 새 주소는 바로 바꾸지 않고 인증 메일을 보낸다. 인증 링크를 누를 때 바뀐다.
  // 가입 여부를 떠보지 못하게 다른 계정의 주소인지 미리 알려 주지 않는다 (인증할 때 409).
  router.put('/me/email', requireRole('member', { allowPending: true }), emailSendLimiter, async (req, res) => {
    const { email } = req.body ?? {}
    if (email === '') {
      if (!req.user.username) return res.status(400).json({ error: '아이디가 없는 계정은 이메일을 지울 수 없습니다' })
      const updated = await users.updateEmail(req.user.id, null)
      await emailTokens.revokeAll(req.user.id)
      await sessions.evictUser(req.user.id)
      return res.json({ user: publicUser(updated) })
    }
    if (!isValidEmail(email)) return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    const nextEmail = normalizeEmail(email)
    const currentEmail = req.user.email ?? null
    if (nextEmail === currentEmail) {
      if (req.user.emailVerifiedAt) return res.status(400).json(ALREADY_VERIFIED)
      if (!(await sendVerifyMail(res, req.user, nextEmail, verifyEmailMail))) return
      return res.status(202).json({ pendingEmail: nextEmail })
    }
    // 미인증 가입 회원은 아직 메일함을 증명하지 못한 상태라 주소를 바로잡을 때 비밀번호를 묻지 않는다(로그인 때 확인했다).
    // 그 밖에는 이메일이 비밀번호 재설정 수단이므로, 세션만 가진 사람이 주소를 바꾸지 못하게 현재 비밀번호를 확인한다.
    const unprovenSignup = Boolean(req.user.selfSignup && !req.user.emailVerifiedAt)
    if (!unprovenSignup) {
      const { currentPassword } = req.body
      if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
        return res.status(400).json({ error: '현재 비밀번호를 입력해주세요', code: 'PASSWORD_REQUIRED' })
      }
      if (!(await users.verifyPassword(req.user.id, currentPassword))) {
        return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' })
      }
    }
    if (!(await sendVerifyMail(res, req.user, nextEmail, changeEmailMail))) return
    // 이전 주소가 인증된 주소일 때만 알린다.
    if (currentEmail && req.user.emailVerifiedAt) {
      try {
        await mailer.send({ to: currentEmail, ...emailChangeNoticeMail({ newEmail: nextEmail }) })
      } catch (err) {
        console.error('email change notice failed:', mailErrorDetail(err))
      }
    }
    res.status(202).json({ pendingEmail: nextEmail })
  })

  router.post('/email/verify/send', requireRole('member', { allowPending: true }), emailSendLimiter, async (req, res) => {
    const { email, emailVerifiedAt } = req.user
    if (!email) return res.status(400).json({ error: '등록된 이메일이 없습니다', code: 'NO_EMAIL' })
    if (emailVerifiedAt) return res.status(400).json(ALREADY_VERIFIED)
    // 가입 회원이 주소를 바로잡았다면 바로잡은 주소(아직 인증 전인 가장 최근 링크의 주소)로 보낸다.
    const target = req.user.selfSignup
      ? ((await emailTokens.pendingEmail(req.user.id, 'verify_email')) ?? email)
      : email
    if (!(await sendVerifyMail(res, req.user, target, verifyEmailMail))) return
    res.status(202).json({ pendingEmail: target, email: target })
  })

  // 로그인 없이 쓸 수 있다 (메일을 다른 기기에서 열 수 있으므로). 토큰은 본문으로만 받는다.
  router.post('/email/verify', tokenLimiter, async (req, res) => {
    const found = await emailTokens.consume(req.body?.token, 'verify_email')
    if (!found) return res.status(400).json(INVALID_TOKEN)
    const user = await users.getUser(found.userId)
    if (!user || user.deactivatedAt) return res.status(400).json(INVALID_TOKEN)
    try {
      const firstVerification = Boolean(user.selfSignup && !user.emailVerifiedAt)
      const updated = await users.confirmEmail(user.id, found.email)
      // 가입 계정의 첫 인증: 인증 전에 만들어진 세션은 모두 끊는다 (다시 로그인해야 한다).
      if (firstVerification) await sessions.deleteUserSessions(user.id)
      await sessions.evictUser(user.id)
      authEvents.record('email_verified', { userId: user.id, ip: req.ip })
      res.json(firstVerification ? { email: updated.email, signupCompleted: true } : { email: updated.email })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 다른 계정이 쓰는 이메일이에요', code: 'EMAIL_TAKEN' })
      throw err
    }
  })

  // 활성 계정이고 인증된 이메일일 때만 실제로 보낸다.
  async function sendResetMail(email) {
    const user = await users.findActiveByEmail(email)
    if (!user || !user.emailVerifiedAt) return
    const token = await emailTokens.issue(user.id, 'reset_password', user.email)
    const link = buildEmailLink(appOrigin, '/reset-password', token)
    await mailer.send({ to: user.email, ...resetPasswordMail({ link }) })
  }

  // 가입 여부와 관계없이 같은 202. 응답을 먼저 보내고 발송은 기다리지 않는다 (응답 시간으로 가입 여부를 알 수 없게).
  router.post('/password-reset/request', ...resetRequestLimiters, (req, res) => {
    const { email } = req.body ?? {}
    if (!isValidEmail(email)) return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    res.status(202).json(RESET_REQUESTED)
    sendResetMail(email).catch(err => console.error('password reset mail failed:', mailErrorDetail(err)))
  })

  router.post('/password-reset/confirm', tokenLimiter, async (req, res) => {
    const { token, newPassword } = req.body ?? {}
    // 토큰을 쓰기 전에 확인해, 비밀번호를 잘못 입력해도 링크가 소모되지 않게 한다.
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    const found = await emailTokens.consume(token, 'reset_password')
    if (!found) return res.status(400).json(INVALID_TOKEN)
    const user = await users.getUser(found.userId)
    if (!user || user.deactivatedAt) return res.status(400).json(INVALID_TOKEN)
    // 토큰이 나간 뒤 주소가 바뀌었거나 인증이 풀렸으면 그 링크는 더 이상 이 계정을 열 수 없다.
    if (!user.emailVerifiedAt || normalizeEmail(user.email ?? '') !== found.email) return res.status(400).json(INVALID_TOKEN)
    await users.updatePassword(user.id, newPassword)
    authEvents.record('password_reset', { userId: user.id, ip: req.ip })
    await emailTokens.revokeAll(user.id)
    await sessions.deleteUserSessions(user.id)
    await sessions.evictUser(user.id)
    res.status(204).end()
  })

  return router
}
