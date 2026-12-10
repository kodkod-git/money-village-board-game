// 로그인 세션 쿠키. 스크립트가 읽지 못하게 HttpOnly, 다른 사이트 요청에 실리지 않게 SameSite=Lax.
export const SESSION_COOKIE = 'mv_session'
export const CLASS_PASS_COOKIE = 'mv_class_pass'

function baseOptions(secure) {
  return { httpOnly: true, sameSite: 'lax', secure, path: '/' }
}

// Cookie 헤더 문자열에서 이름이 같은 값을 찾는다. 소켓 handshake에서도 쓴다.
export function parseCookie(header, name) {
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

export function readCookie(req, name) {
  return parseCookie(req.headers?.cookie, name)
}

export function readSessionToken(req) {
  return readCookie(req, SESSION_COOKIE)
}

export function setSessionCookie(res, token, { maxAgeMs, secure }) {
  res.cookie(SESSION_COOKIE, token, { ...baseOptions(secure), maxAge: maxAgeMs })
}

export function clearSessionCookie(res, { secure }) {
  res.clearCookie(SESSION_COOKIE, baseOptions(secure))
}

// 학생 입장권. 만료는 토큰과 같은 시각(발급 당일 한국 시간 자정)이다.
export function setClassPassCookie(res, token, { expiresAt, secure, now = Date.now() }) {
  res.cookie(CLASS_PASS_COOKIE, token, { ...baseOptions(secure), maxAge: Math.max(0, expiresAt.getTime() - now) })
}
