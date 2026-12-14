// 테스트용 인증 저장소. supabaseDb.js와 같은 모양을 지킨다 (중복은 code 23505).

const USER_DEFAULTS = {
  username: null, email: null, displayName: null, role: 'member',
  passwordHash: '', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: null,
  selfSignup: false, signupRole: null, affiliation: null,
  termsVersion: null, privacyVersion: null, marketingAgreedAt: null, withdrawnAt: null,
}

function duplicateError() {
  return Object.assign(new Error('duplicate key'), { code: '23505' })
}

export function createMemoryAuthDb() {
  const users = new Map()
  const sessions = new Map()
  const emailTokens = new Map()
  const consents = []
  const authEvents = []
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
    // 삽입 순서가 곧 생성 순서다. 가장 나중에 넣은 미사용·미만료 토큰.
    async findLatestUnusedEmailToken(userId, purpose, nowIso) {
      let latest = null
      for (const t of emailTokens.values()) {
        if (t.userId === userId && t.purpose === purpose && !t.usedAt && t.expiresAt > nowIso) latest = t
      }
      return latest ? { email: latest.email, userId: latest.userId } : null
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
    async insertConsents(rows) {
      for (const row of rows) consents.push({ ...row, withdrawnAt: null })
    },
    async withdrawMarketingConsent(userId, nowIso) {
      for (const c of consents) if (c.userId === userId && c.kind === 'marketing' && !c.withdrawnAt) c.withdrawnAt = nowIso
    },
    async insertAuthEvent({ userId, type, ip }) {
      authEvents.push({ userId: userId ?? null, type, ip: ip ?? null, createdAt: new Date().toISOString() })
    },
    async deleteAuthEventsBefore(iso) {
      for (let i = authEvents.length - 1; i >= 0; i -= 1) if (authEvents[i].createdAt < iso) authEvents.splice(i, 1)
    },
    // Supabase의 ON DELETE CASCADE처럼 세션·토큰·동의도 함께 지운다.
    async deleteUnverifiedSignupsBefore(iso) {
      for (const [id, u] of users) {
        if (!u.selfSignup || u.role !== 'member' || u.emailVerifiedAt || u.withdrawnAt || !(u.createdAt < iso)) continue
        users.delete(id)
        for (const [sid, s] of sessions) if (s.userId === id) sessions.delete(sid)
        for (const [tid, t] of emailTokens) if (t.userId === id) emailTokens.delete(tid)
        for (let i = consents.length - 1; i >= 0; i -= 1) if (consents[i].userId === id) consents.splice(i, 1)
      }
    },
    // 테스트에서 저장 상태를 들여다볼 때만 쓴다.
    _sessions: sessions,
    _emailTokens: emailTokens,
    _consents: consents,
    _authEvents: authEvents,
  }
}
