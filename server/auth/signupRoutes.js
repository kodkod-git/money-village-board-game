// /api/auth/config, /api/auth/signup: 만 14세 이상 회원가입.
// 가입 여부를 화면·응답 시간으로 알 수 없게, 검사를 통과한 요청은 언제나 같은 202를 먼저 보내고 나머지는 뒤에서 처리한다.
import express from 'express'
import { isValidEmail, normalizeEmail, normalizeProfile, PROFILE_ERRORS, MIN_PASSWORD_LENGTH } from './users.js'
import { noopAuthEvents } from './authEvents.js'
import { LEGAL_VERSIONS, SIGNUP_READY } from '../../shared/legalVersions.js'
import { buildEmailLink, verifyEmailMail, signupExistingMail } from '../mail/templates.js'

const SIGNUP_ACCEPTED = { message: '메일함을 확인해 주세요' }
const REQUIRED_CONSENTS = ['age14', 'terms', 'privacy']

// 약관 빈칸을 채운 코드(SIGNUP_READY)와 운영 스위치(SIGNUP_ENABLED)가 모두 켜져야 연다.
export function isSignupOpen(env = process.env, ready = SIGNUP_READY) {
  return ready === true && env.SIGNUP_ENABLED === 'true'
}

function invalid(res, field, error) {
  return res.status(400).json({ error, code: 'INVALID_INPUT', field })
}

// 주입 항목:
//   users, emailTokens, sessions, mailer, appOrigin   routes.js와 같다 (sessions는 필수)
//   authEvents        접속 기록
//   signupOpen        () => boolean (테스트에서 바꾼다)
//   signupLimiters    /signup에 순서대로 적용할 미들웨어 배열
export function createSignupRouter({
  users, emailTokens, sessions, mailer, appOrigin, authEvents = noopAuthEvents,
  signupOpen = () => isSignupOpen(), signupLimiters = [],
}) {
  const router = express.Router()

  router.get('/config', (_req, res) => {
    res.json({ signupEnabled: signupOpen() })
  })

  async function sendVerify(user) {
    const token = await emailTokens.issue(user.id, 'verify_email', user.email)
    const link = buildEmailLink(appOrigin, '/verify-email', token)
    await mailer.send({ to: user.email, ...verifyEmailMail({ link }) })
  }

  async function processSignup(input, ip, retried = false) {
    const kinds = ['age_14', 'terms', 'privacy', ...(input.marketing ? ['marketing'] : [])]
    const existing = await users.findByEmail(input.email)
    if (!existing) {
      let created
      try {
        created = await users.createSignupUser(input)
      } catch (err) {
        // 같은 주소로 동시에 가입하면 한쪽은 23505. 이미 쓰는 주소로 다시 처리한다.
        if (err?.code === '23505' && !retried) return processSignup(input, ip, true)
        throw err
      }
      await users.recordConsents(created.id, kinds)
      authEvents.record('signup', { userId: created.id, ip })
      return sendVerify(created)
    }
    if (existing.selfSignup && !existing.emailVerifiedAt && !existing.withdrawnAt && !existing.deactivatedAt) {
      const updated = await users.overwriteSignup(existing.id, input)
      // 이전 입력자(남의 주소로 먼저 가입해 둔 사람)의 세션과 인증 링크를 모두 끊는다.
      await sessions.deleteUserSessions(existing.id)
      await sessions.evictUser(existing.id)
      await emailTokens.revokeAll(existing.id)
      if (!input.marketing && existing.marketingAgreedAt) await users.withdrawMarketing(existing.id)
      await users.recordConsents(existing.id, kinds)
      return sendVerify(updated)
    }
    await mailer.send({ to: existing.email, ...signupExistingMail({ link: `${appOrigin}/forgot-password` }) })
  }

  router.post('/signup', ...signupLimiters, (req, res) => {
    if (!signupOpen()) return res.status(404).json({ error: '지금은 회원가입을 받지 않아요', code: 'SIGNUP_CLOSED' })
    const body = req.body ?? {}
    // 숨은 칸을 채우는 것은 자동 가입 프로그램뿐이다. 같은 응답만 주고 아무것도 하지 않는다.
    if (typeof body.website === 'string' && body.website.trim() !== '') return res.status(202).json(SIGNUP_ACCEPTED)
    const consents = body.consents ?? {}
    if (!REQUIRED_CONSENTS.every(key => consents[key] === true)) return invalid(res, 'consents', '필수 항목에 동의해 주세요')
    if (!isValidEmail(body.email)) return invalid(res, 'email', '이메일 형식이 올바르지 않습니다')
    if (typeof body.password !== 'string' || body.password.length < MIN_PASSWORD_LENGTH) {
      return invalid(res, 'password', `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다`)
    }
    const profile = normalizeProfile(body)
    if (profile.field) return invalid(res, profile.field, PROFILE_ERRORS[profile.field])
    const marketing = consents.marketing === true
    const versions = body.versions ?? {}
    const outdated = versions.terms !== LEGAL_VERSIONS.terms || versions.privacy !== LEGAL_VERSIONS.privacy
      || (marketing && versions.marketing !== LEGAL_VERSIONS.marketing)
    if (outdated) return res.status(400).json({ error: '약관이 바뀌었어요. 새로고침해 주세요', code: 'CONSENT_OUTDATED' })

    res.status(202).json(SIGNUP_ACCEPTED)
    const input = { email: normalizeEmail(body.email), password: body.password, ...profile.value, marketing }
    processSignup(input, req.ip).catch(err => console.error('signup failed:', err?.message ?? err))
  })

  return router
}
