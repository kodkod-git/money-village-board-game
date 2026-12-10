// 로그인 세션 쿠키. 스크립트가 읽지 못하게 HttpOnly, 다른 사이트 요청에 실리지 않게 SameSite=Lax.
export const SESSION_COOKIE = 'mv_session'

function baseOptions(secure) {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/' }
}

export function readSessionToken(req) {
  const header = req.headers?.cookie
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

export function setSessionCookie(res, token, { maxAgeMs, secure }) {
  res.cookie(SESSION_COOKIE, token, { ...baseOptions(secure), maxAge: maxAgeMs })
}

export function clearSessionCookie(res, { secure }) {
  res.clearCookie(SESSION_COOKIE, baseOptions(secure))
}
