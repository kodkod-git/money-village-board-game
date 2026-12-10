// 학생 입장권: "<classId>.<만료 unix초>.<HMAC-SHA256 base64url>". DB에 저장하지 않는다.
// 만료는 발급 시각이 속한 날의 한국 시간 자정이다. 무효화가 필요하면 CLASS_PASS_SECRET을 바꾼다.
import crypto from 'node:crypto'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_SECRET_LENGTH = 32
const MAX_TOKEN_LENGTH = 300
const DEV_SECRET = 'dev-class-pass-secret-not-for-production'

export function resolveClassPassSecret(env = process.env) {
  const secret = (env.CLASS_PASS_SECRET ?? '').trim()
  if (secret.length >= MIN_SECRET_LENGTH) return secret
  if (env.NODE_ENV === 'production') {
    throw new Error(`CLASS_PASS_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters in production`)
  }
  return DEV_SECRET
}

export function endOfKstDay(nowMs) {
  const kstMs = nowMs + KST_OFFSET_MS
  return (Math.floor(kstMs / DAY_MS) + 1) * DAY_MS - KST_OFFSET_MS
}

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url')
}

export function signClassPass({ classId, secret, now = Date.now() }) {
  const exp = Math.floor(endOfKstDay(now) / 1000)
  const payload = `${classId}.${exp}`
  return { token: `${payload}.${sign(secret, payload)}`, expiresAt: new Date(exp * 1000) }
}

export function verifyClassPass(token, { secret, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [classId, expStr, signature] = parts
  if (!classId || !/^\d+$/.test(expStr)) return null
  const expected = Buffer.from(sign(secret, `${classId}.${expStr}`))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null
  const expiresAtMs = Number(expStr) * 1000
  if (expiresAtMs <= now) return null
  return { classId, expiresAt: new Date(expiresAtMs) }
}
