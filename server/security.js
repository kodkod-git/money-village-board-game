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
