// 이메일 인증·비밀번호 재설정 토큰. 원본은 메일 링크로만 나가고, 저장소에는 SHA-256만 둔다.
// 한 번만 쓸 수 있고, 같은 목적의 새 토큰을 만들면 이전 토큰은 지운다.
import crypto from 'node:crypto'
import { hashToken } from './sessions.js'

export const TOKEN_TTL_MS = {
  verify_email: 24 * 60 * 60 * 1000,
  reset_password: 30 * 60 * 1000,
}
// randomBytes(32)의 base64url은 항상 43자다.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export function createEmailTokenService({ db, now = () => Date.now() }) {
  const nowIso = () => new Date(now()).toISOString()

  return {
    async issue(userId, purpose, email) {
      const ttl = TOKEN_TTL_MS[purpose]
      if (!ttl) throw new Error(`unknown email token purpose: ${purpose}`)
      await db.deleteUnusedEmailTokens(userId, purpose)
      const token = crypto.randomBytes(32).toString('base64url')
      await db.insertEmailToken({
        id: hashToken(token), userId, purpose, email, expiresAt: new Date(now() + ttl).toISOString(),
      })
      return token
    },

    // { userId, email } 또는 null
    async consume(token, purpose) {
      if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return null
      return db.consumeEmailToken(hashToken(token), purpose, nowIso())
    },

    // 아직 쓰지 않은 가장 최근 링크가 가리키는 주소. 없으면 null.
    async pendingEmail(userId, purpose) {
      const found = await db.findLatestUnusedEmailToken(userId, purpose, nowIso())
      return found?.email ?? null
    },

    // 비밀번호가 바뀌거나 이메일을 지웠을 때, 그 계정에 나가 있는 링크를 모두 무효로 한다.
    async revokeAll(userId) {
      for (const purpose of Object.keys(TOKEN_TTL_MS)) await db.deleteUnusedEmailTokens(userId, purpose)
    },

    async pruneExpired() {
      await db.deleteExpiredEmailTokens(nowIso())
    },
  }
}
