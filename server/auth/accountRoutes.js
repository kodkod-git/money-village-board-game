// /api/auth 아래 내 정보 수정·소식 수신 동의·재동의·탈퇴.
import express from 'express'
import { publicUser, normalizeProfile, PROFILE_ERRORS } from './users.js'
import { requireRole } from './middleware.js'
import { clearSessionCookie } from './cookies.js'
import { noopAuthEvents } from './authEvents.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

const pass = (_req, _res, next) => next()

// 주입 항목: users, sessions, emailTokens, authEvents, secureCookies, withdrawLimiter(계정 기준)
export function createAccountRouter({ users, sessions, emailTokens, authEvents = noopAuthEvents, secureCookies, withdrawLimiter = pass }) {
  const router = express.Router()

  router.put('/me/profile', requireRole('member'), async (req, res) => {
    const profile = normalizeProfile(req.body ?? {})
    if (profile.field) {
      return res.status(400).json({ error: PROFILE_ERRORS[profile.field], code: 'INVALID_INPUT', field: profile.field })
    }
    const updated = await users.updateProfile(req.user.id, profile.value)
    await sessions.evictUser(req.user.id)
    res.json({ user: publicUser(updated) })
  })

  router.put('/me/marketing', requireRole('member'), async (req, res) => {
    const { agreed } = req.body ?? {}
    if (typeof agreed !== 'boolean') return res.status(400).json({ error: '동의 여부가 올바르지 않습니다' })
    const updated = agreed ? await users.recordConsents(req.user.id, ['marketing']) : await users.withdrawMarketing(req.user.id)
    await sessions.evictUser(req.user.id)
    res.json({ user: publicUser(updated) })
  })

  // 약관이 바뀐 뒤 다음 로그인 때 받는 재동의. 화면이 보여 준 버전이 현재 버전과 같아야 한다.
  router.post('/consents', requireRole('member', { allowPending: true }), async (req, res) => {
    const { terms, privacy } = req.body ?? {}
    if (terms !== LEGAL_VERSIONS.terms || privacy !== LEGAL_VERSIONS.privacy) {
      return res.status(400).json({ error: '약관이 바뀌었어요. 새로고침해 주세요', code: 'CONSENT_OUTDATED' })
    }
    await users.recordConsents(req.user.id, ['terms', 'privacy'])
    await sessions.evictUser(req.user.id)
    res.status(204).end()
  })

  router.post('/me/withdraw', requireRole('member'), withdrawLimiter, async (req, res) => {
    const { currentPassword } = req.body ?? {}
    if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
      return res.status(400).json({ error: '현재 비밀번호를 입력해주세요', code: 'PASSWORD_REQUIRED' })
    }
    if (!(await users.verifyPassword(req.user.id, currentPassword))) {
      return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' })
    }
    const target = await users.getUser(req.user.id)
    if (await users.isLastActiveMaster(target)) {
      return res.status(409).json({ error: '마지막 마스터는 탈퇴할 수 없습니다', code: 'LAST_MASTER' })
    }
    await users.withdraw(req.user.id)
    await emailTokens.revokeAll(req.user.id)
    await sessions.deleteUserSessions(req.user.id)
    await sessions.evictUser(req.user.id)
    authEvents.record('withdraw', { userId: req.user.id, ip: req.ip })
    clearSessionCookie(res, { secure: secureCookies })
    res.status(204).end()
  })

  return router
}
