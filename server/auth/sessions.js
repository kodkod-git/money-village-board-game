// 서버 세션. 쿠키에는 무작위 토큰, DB에는 그 SHA-256만 저장한다.
// 요청마다 DB를 읽지 않도록 30초 메모리 캐시를 둔다 (서버 1대 전제). 삭제 함수는 캐시도 함께 지운다.
import crypto from 'node:crypto'

export const SHORT_SESSION_MS = 12 * 60 * 60 * 1000
export const LONG_SESSION_MS = 30 * 24 * 60 * 60 * 1000
const CACHE_TTL_MS = 30_000
const CACHE_PRUNE_SIZE = 1000

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function createSessionStore({ db, users, now = () => Date.now(), cacheTtlMs = CACHE_TTL_MS }) {
  const cache = new Map() // sessionId → { user, expiresAtMs, cachedAtMs }

  // 무효화(삭제·비활성 등)가 일어날 때마다 올린다. 조회 도중 무효화가 있었다면 그 결과는 캐시에 넣지 않는다.
  let epoch = 0

  function pruneStale() {
    evictWhere((_id, entry) => now() - entry.cachedAtMs >= cacheTtlMs)
  }

  function evictWhere(predicate) {
    for (const [id, entry] of cache) if (predicate(id, entry)) cache.delete(id)
  }

  return {
    async createSession(userId, { remember = false } = {}) {
      const token = crypto.randomBytes(32).toString('base64url')
      const expiresAt = new Date(now() + (remember ? LONG_SESSION_MS : SHORT_SESSION_MS))
      await db.insertSession({ id: hashToken(token), userId, remember, expiresAt: expiresAt.toISOString() })
      return { token, expiresAt }
    },

    async getSessionUser(token) {
      if (!token) return null
      const id = hashToken(token)
      const hit = cache.get(id)
      if (hit && now() - hit.cachedAtMs < cacheTtlMs) return now() < hit.expiresAtMs ? hit.user : null

      const startEpoch = epoch
      const session = await db.getSession(id)
      const expiresAtMs = session ? Date.parse(session.expiresAt) : 0
      if (!session || expiresAtMs <= now()) {
        cache.delete(id)
        return null
      }
      const user = await users.getUser(session.userId)
      if (!user || user.deactivatedAt) {
        cache.delete(id)
        return null
      }
      if (epoch === startEpoch) {
        if (cache.size > CACHE_PRUNE_SIZE) pruneStale()
        cache.set(id, { user, expiresAtMs, cachedAtMs: now() })
      }
      return user
    },

    async deleteSession(token) {
      const id = hashToken(token)
      epoch += 1
      cache.delete(id)
      await db.deleteSession(id)
    },

    async deleteUserSessions(userId, { exceptToken } = {}) {
      const exceptId = exceptToken ? hashToken(exceptToken) : null
      epoch += 1
      evictWhere((id, entry) => entry.user.id === userId && id !== exceptId)
      await db.deleteSessionsByUser(userId, exceptId)
    },

    // 세션은 두고 캐시된 사용자 정보만 버린다 (이메일 변경 등 정보가 바뀐 뒤).
    async evictUser(userId) {
      epoch += 1
      evictWhere((_id, entry) => entry.user.id === userId)
    },

    async pruneExpired() {
      pruneStale()
      await db.deleteExpiredSessions(new Date(now()).toISOString())
    },
  }
}
