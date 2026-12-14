// 인증 저장소의 Supabase 구현 (boardgame.users, user_sessions, user_email_tokens, user_consents, auth_events).
// 로직(users.js, sessions.js)은 이 어댑터 모양만 알고, 테스트는 memoryDb.js를 쓴다.

const USER_COLUMNS = 'id, username, email, display_name, role, password_hash, deactivated_at, last_login_at, email_verified_at, '
  + 'self_signup, signup_role, affiliation, terms_version, privacy_version, marketing_agreed_at, withdrawn_at, created_at'

const USER_FIELD_TO_COLUMN = {
  username: 'username',
  email: 'email',
  displayName: 'display_name',
  role: 'role',
  passwordHash: 'password_hash',
  deactivatedAt: 'deactivated_at',
  lastLoginAt: 'last_login_at',
  emailVerifiedAt: 'email_verified_at',
  selfSignup: 'self_signup',
  signupRole: 'signup_role',
  affiliation: 'affiliation',
  termsVersion: 'terms_version',
  privacyVersion: 'privacy_version',
  marketingAgreedAt: 'marketing_agreed_at',
  withdrawnAt: 'withdrawn_at',
}

export function toUser(row) {
  if (!row) return null
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    passwordHash: row.password_hash,
    deactivatedAt: row.deactivated_at,
    lastLoginAt: row.last_login_at,
    emailVerifiedAt: row.email_verified_at ?? null,
    selfSignup: Boolean(row.self_signup),
    signupRole: row.signup_role ?? null,
    affiliation: row.affiliation ?? null,
    termsVersion: row.terms_version ?? null,
    privacyVersion: row.privacy_version ?? null,
    marketingAgreedAt: row.marketing_agreed_at ?? null,
    withdrawnAt: row.withdrawn_at ?? null,
    createdAt: row.created_at,
  }
}

export function toUserRow(fields) {
  const row = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key in USER_FIELD_TO_COLUMN) row[USER_FIELD_TO_COLUMN[key]] = value
  }
  return row
}

function toSession(row) {
  if (!row) return null
  return { id: row.id, userId: row.user_id, remember: row.remember, expiresAt: row.expires_at }
}

export function createSupabaseAuthDb(supabase) {
  const users = () => supabase.from('users')
  const sessions = () => supabase.from('user_sessions')
  const emailTokens = () => supabase.from('user_email_tokens')
  const consents = () => supabase.from('user_consents')
  const authEvents = () => supabase.from('auth_events')

  return {
    async findUserByUsername(username) {
      const { data, error } = await users().select(USER_COLUMNS).eq('username', username).maybeSingle()
      if (error) throw error
      return toUser(data)
    },
    // 이메일은 항상 소문자로 저장하므로 소문자 값으로 정확히 비교한다 (ilike는 %·_가 와일드카드라 쓰지 않는다).
    async findUserByEmail(email) {
      const { data, error } = await users().select(USER_COLUMNS).eq('email', email.toLowerCase()).maybeSingle()
      if (error) throw error
      return toUser(data)
    },
    // uuid 형식이 아니면(22P02) "없음"으로 보고, 그 밖의 오류는 그대로 던진다.
    async getUserById(id) {
      const { data, error } = await users().select(USER_COLUMNS).eq('id', id).maybeSingle()
      if (error) {
        if (error.code === '22P02') return null
        throw error
      }
      return toUser(data)
    },
    async insertUser(fields) {
      const { data, error } = await users().insert(toUserRow(fields)).select(USER_COLUMNS).single()
      if (error) throw error
      return toUser(data)
    },
    async updateUser(id, fields) {
      const { data, error } = await users().update(toUserRow(fields)).eq('id', id).select(USER_COLUMNS).maybeSingle()
      if (error) throw error
      return toUser(data)
    },
    async listUsers() {
      const { data, error } = await users().select(USER_COLUMNS).order('created_at', { ascending: false })
      if (error) throw error
      return data.map(toUser)
    },
    async countActiveMasters() {
      const { count, error } = await users()
        .select('id', { count: 'exact', head: true })
        .eq('role', 'master')
        .is('deactivated_at', null)
      if (error) throw error
      return count ?? 0
    },
    async insertSession(session) {
      const { error } = await sessions().insert({
        id: session.id, user_id: session.userId, remember: session.remember, expires_at: session.expiresAt,
      })
      if (error) throw error
    },
    async getSession(id) {
      const { data, error } = await sessions().select('id, user_id, remember, expires_at').eq('id', id).maybeSingle()
      if (error) throw error
      return toSession(data)
    },
    async deleteSession(id) {
      const { error } = await sessions().delete().eq('id', id)
      if (error) throw error
    },
    async deleteSessionsByUser(userId, exceptId = null) {
      let query = sessions().delete().eq('user_id', userId)
      if (exceptId) query = query.neq('id', exceptId)
      const { error } = await query
      if (error) throw error
    },
    async deleteExpiredSessions(nowIso) {
      const { error } = await sessions().delete().lte('expires_at', nowIso)
      if (error) throw error
    },
    async insertEmailToken(token) {
      const { error } = await emailTokens().insert({
        id: token.id, user_id: token.userId, purpose: token.purpose, email: token.email, expires_at: token.expiresAt,
      })
      if (error) throw error
    },
    async deleteUnusedEmailTokens(userId, purpose) {
      const { error } = await emailTokens().delete().eq('user_id', userId).eq('purpose', purpose).is('used_at', null)
      if (error) throw error
    },
    async findLatestUnusedEmailToken(userId, purpose, nowIso) {
      const { data, error } = await emailTokens()
        .select('email, created_at')
        .eq('user_id', userId)
        .eq('purpose', purpose)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data ? { email: data.email, createdAt: data.created_at } : null
    },
    // 조건부 UPDATE 한 번으로 "아직 안 썼고 만료 전"인 토큰만 사용 처리한다. 동시에 두 번 눌러도 한 번만 성공한다.
    async consumeEmailToken(id, purpose, nowIso) {
      const { data, error } = await emailTokens()
        .update({ used_at: nowIso })
        .eq('id', id)
        .eq('purpose', purpose)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .select('user_id, email')
        .maybeSingle()
      if (error) throw error
      return data ? { userId: data.user_id, email: data.email } : null
    },
    async deleteExpiredEmailTokens(nowIso) {
      const { error } = await emailTokens().delete().lte('expires_at', nowIso)
      if (error) throw error
    },
    async insertConsents(rows) {
      const { error } = await consents().insert(rows.map(r => ({
        user_id: r.userId, kind: r.kind, version: r.version, agreed_at: r.agreedAt,
      })))
      if (error) throw error
    },
    async withdrawMarketingConsent(userId, nowIso) {
      const { error } = await consents().update({ withdrawn_at: nowIso })
        .eq('user_id', userId).eq('kind', 'marketing').is('withdrawn_at', null)
      if (error) throw error
    },
    async insertAuthEvent({ userId, type, ip }) {
      const { error } = await authEvents().insert({ user_id: userId ?? null, type, ip: ip ?? null })
      if (error) throw error
    },
    async deleteAuthEventsBefore(iso) {
      const { error } = await authEvents().delete().lt('created_at', iso)
      if (error) throw error
    },
    // 세션·토큰·동의는 ON DELETE CASCADE로 함께 지워진다.
    async deleteUnverifiedSignupsBefore(iso) {
      const { error } = await users().delete()
        .eq('self_signup', true).eq('role', 'member').is('email_verified_at', null).is('withdrawn_at', null).lt('created_at', iso)
      if (error) throw error
    },
  }
}
