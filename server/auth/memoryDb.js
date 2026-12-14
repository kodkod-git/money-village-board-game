// 테스트용 인증 저장소. supabaseDb.js와 같은 모양을 지킨다 (중복은 code 23505).

const USER_DEFAULTS = {
  username: null, email: null, displayName: null, role: 'member',
  passwordHash: '', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: null,
}

function duplicateError() {
  return Object.assign(new Error('duplicate key'), { code: '23505' })
}

export function createMemoryAuthDb() {
  const users = new Map()
  const sessions = new Map()
  const emailTokens = new Map()
  let seq = 0

  function assertUnique(candidate, ignoreId) {
    for (const other of users.values()) {
      if (other.id === ignoreId) continue
      if (candidate.username && other.username === candidate.username) throw duplicateError()
      if (candidate.email && other.email && other.email.toLowerCase() === candidate.email.toLowerCase()) throw duplicateError()
    }
  }

  return {
    async findUserByUsername(username) {
      const found = [...users.values()].find(u => u.username === username)
      return found ? { ...found } : null
    },
    async findUserByEmail(email) {
      const found = [...users.values()].find(u => u.email && u.email.toLowerCase() === email.toLowerCase())
      return found ? { ...found } : null
    },
    async getUserById(id) {
      return users.has(id) ? { ...users.get(id) } : null
    },
    async insertUser(fields) {
      seq += 1
      const user = { ...USER_DEFAULTS, ...fields, id: `u${seq}`, createdAt: new Date(Date.UTC(2026, 0, seq)).toISOString() }
      assertUnique(user)
      users.set(user.id, user)
      return { ...user }
    },
    async updateUser(id, fields) {
      if (!users.has(id)) return null
      const next = { ...users.get(id), ...fields }
      assertUnique(next, id)
      users.set(id, next)
      return { ...next }
    },
    async listUsers() {
      return [...users.values()].reverse().map(u => ({ ...u }))
    },
    async countActiveMasters() {
      return [...users.values()].filter(u => u.role === 'master' && !u.deactivatedAt).length
    },
    async insertSession(session) {
      sessions.set(session.id, { ...session })
    },
    async getSession(id) {
      return sessions.has(id) ? { ...sessions.get(id) } : null
    },
    async deleteSession(id) {
      sessions.delete(id)
    },
    async deleteSessionsByUser(userId, exceptId = null) {
      for (const [id, s] of sessions) if (s.userId === userId && id !== exceptId) sessions.delete(id)
    },
    async deleteExpiredSessions(nowIso) {
      for (const [id, s] of sessions) if (s.expiresAt <= nowIso) sessions.delete(id)
    },
    async insertEmailToken(token) {
      emailTokens.set(token.id, { ...token, usedAt: null })
    },
    async deleteUnusedEmailTokens(userId, purpose) {
      for (const [id, t] of emailTokens) if (t.userId === userId && t.purpose === purpose && !t.usedAt) emailTokens.delete(id)
    },
    async consumeEmailToken(id, purpose, nowIso) {
      const t = emailTokens.get(id)
      if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt <= nowIso) return null
      t.usedAt = nowIso
      return { userId: t.userId, email: t.email }
    },
    async deleteExpiredEmailTokens(nowIso) {
      for (const [id, t] of emailTokens) if (t.expiresAt <= nowIso) emailTokens.delete(id)
    },
    // 테스트에서 저장 상태를 들여다볼 때만 쓴다.
    _sessions: sessions,
    _emailTokens: emailTokens,
  }
}
