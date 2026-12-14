// 요청 인증 미들웨어. loadSession은 /api 전체에 붙이고, 역할 검사는 라우트마다 붙인다.
import { readSessionToken } from './cookies.js'
import { roleAtLeast, ROLES, pendingReason } from './users.js'
import { isOriginAllowed } from '../security.js'

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// 기존 관리자 라우트(수업·방·EFTI·클랜)가 쓰던 req.admin 모양
export function toAdminContext(user) {
  return { adminId: user.id, username: user.username ?? user.email, isSuper: user.role === 'master' }
}

export function isStaff(req) {
  return Boolean(req.user && roleAtLeast(req.user.role, 'teacher') && !pendingReason(req.user))
}

export function createAuthMiddleware({ sessions }) {
  async function loadSession(req, _res, next) {
    req.sessionToken = readSessionToken(req)
    req.user = null
    if (req.sessionToken) {
      try {
        req.user = await sessions.getSessionUser(req.sessionToken)
      } catch (err) {
        console.error('session lookup error:', err)
      }
    }
    next()
  }
  return { loadSession }
}

const PENDING_BODIES = {
  verify: { error: '이메일 인증이 필요해요', code: 'EMAIL_UNVERIFIED' },
  consent: { error: '바뀐 약관에 동의해 주세요', code: 'CONSENT_REQUIRED' },
}

// allowPending: 미인증·재동의가 필요한 가입 회원도 통과시킨다 (내 정보, 로그아웃, 인증 메일, 주소 바로잡기, 재동의).
export function requireRole(minRole, { allowPending = false } = {}) {
  if (!ROLES.includes(minRole)) throw new Error(`unknown role: ${minRole}`)
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
    if (!roleAtLeast(req.user.role, minRole)) return res.status(403).json({ error: '권한이 없습니다', code: 'FORBIDDEN' })
    const pending = pendingReason(req.user)
    if (pending && !allowPending) return res.status(403).json(PENDING_BODIES[pending])
    if (roleAtLeast(req.user.role, 'teacher')) req.admin = toAdminContext(req.user)
    next()
  }
}

// 쿠키 로그인을 다른 사이트가 이용하지 못하게(CSRF), 상태를 바꾸는 요청은 우리 화면에서 온 것만 받는다.
export function requireSameOrigin(allowedOrigins) {
  return (req, res, next) => {
    if (!UNSAFE_METHODS.has(req.method)) return next()
    if (isOriginAllowed(req.headers.origin, allowedOrigins, req.headers.host)) return next()
    res.status(403).json({ error: '허용되지 않은 요청입니다', code: 'BAD_ORIGIN' })
  }
}
