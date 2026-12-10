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
