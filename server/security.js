import { rateLimit, ipKeyGenerator } from 'express-rate-limit'

// 보안 관련 순수 함수 모음 (docs/superpowers/specs/2026-12-10-security-gate-phase0-design.md)

// 이름 가운데를 *로 가린다. 2자: 김*, 3자 이상: 첫 글자 + * + 끝 글자.
export function maskName(name) {
  if (typeof name !== 'string') return name
  const chars = [...name.trim()]
  if (chars.length <= 1) return chars.join('')
  if (chars.length === 2) return `${chars[0]}*`
  return chars[0] + '*'.repeat(chars.length - 2) + chars[chars.length - 1]
}

export function maskRows(rows, field) {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => ({ ...row, [field]: maskName(row[field]) }))
}

const DEV_ORIGINS = ['http://localhost:5173', 'http://localhost:3001']

export function parseAllowedOrigins(env) {
  const list = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(s => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean)
  return list.length ? list : DEV_ORIGINS
}

// Origin이 없거나, 허용 목록에 있거나, 요청 Host와 같은 도메인이면 허용한다.
export function isOriginAllowed(origin, allowed, host) {
  if (!origin) return true
  const normalized = origin.toLowerCase()
  if (allowed.includes(normalized)) return true
  if (!host) return false
  try {
    return new URL(normalized).host === host.toLowerCase()
  } catch {
    return false
  }
}

const LIMIT_WINDOW_MS = 10 * 60 * 1000
const DEFAULT_LIMIT = 5
const TOO_MANY = '시도가 너무 많습니다. 잠시 후 다시 시도해주세요'
export const LOGIN_TOO_MANY = '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요'

// 기본 10분 창(windowMs로 바꿀 수 있다)에 실패 `limit`회까지. 성공 응답(<400)은 세지 않는다. 메모리 저장(서버 1대 전제).
// skipSuccessful: false면 성공 요청도 센다(조회 남용 방지용)
// key: 무엇별로 셀지.
//   'ip'          IP별
//   'ip+login'    IP + 소문자 로그인값별 (본문의 login)
//   'user'        로그인한 계정별 (req.user.id, 세션 로드 뒤에 둘 것. 없으면 IP)
export function createLimiter({ key = 'ip', limit = DEFAULT_LIMIT, message = TOO_MANY, skipSuccessful = true, windowMs = LIMIT_WINDOW_MS } = {}) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests: skipSuccessful,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: message },
    keyGenerator: req => {
      const ip = ipKeyGenerator(req.ip ?? '')
      if (key === 'ip+login') {
        const login = String(req.body?.login ?? '').trim().toLowerCase()
        return `${ip}|${login}`
      }
      if (key === 'ip+email') {
        const email = String(req.body?.email ?? '').trim().toLowerCase()
        return `${ip}|email:${email}`
      }
      if (key === 'user' && req.user?.id != null) return `user:${req.user.id}`
      return ip
    },
  })
}
