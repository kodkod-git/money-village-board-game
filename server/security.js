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
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return list.length ? list : DEV_ORIGINS
}

// Origin이 없거나, 허용 목록에 있거나, 요청 Host와 같은 도메인이면 허용한다.
export function isOriginAllowed(origin, allowed, host) {
  if (!origin) return true
  if (allowed.includes(origin)) return true
  if (!host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

const DEV_JWT_SECRET = 'dev-secret-change-me'
const MIN_SECRET_LENGTH = 32

// 운영 환경에서는 충분히 긴 비밀키가 없으면 서버가 시작하지 않게 한다.
export function resolveJwtSecret(env) {
  const secret = env.ADMIN_JWT_SECRET
  if (env.NODE_ENV === 'production') {
    if (!secret) throw new Error('ADMIN_JWT_SECRET 환경변수가 없습니다')
    if (secret.length < MIN_SECRET_LENGTH) throw new Error(`ADMIN_JWT_SECRET은 ${MIN_SECRET_LENGTH}자 이상이어야 합니다`)
    return secret
  }
  if (!secret) {
    console.warn('[security] ADMIN_JWT_SECRET이 없어 개발용 기본값을 씁니다')
    return DEV_JWT_SECRET
  }
  return secret
}
