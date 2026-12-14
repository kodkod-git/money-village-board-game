// 계정 로직. 저장소(db)는 supabaseDb.js 또는 memoryDb.js 모양을 따른다.
import bcrypt from 'bcryptjs'

export const ROLES = ['member', 'teacher', 'master']
export const MIN_PASSWORD_LENGTH = 8
const SALT_ROUNDS = 10
const MASTER_USERNAME = 'admin'
// 없는 계정에도 bcrypt 비교를 해서, 응답 시간으로 계정 존재 여부를 알아내지 못하게 한다.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', SALT_ROUNDS)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function roleAtLeast(role, minRole) {
  const rank = ROLES.indexOf(role)
  const minRank = ROLES.indexOf(minRole)
  return rank >= 0 && minRank >= 0 && rank >= minRank
}

export function isValidEmail(value) {
  return typeof value === 'string' && EMAIL_PATTERN.test(value.trim())
}

export function normalizeEmail(value) {
  return value.trim().toLowerCase()
}

// 화면·API로 내보내도 되는 값만 담는다.
export function publicUser(user) {
  return {
    id: user.id,
    username: user.username ?? null,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    role: user.role,
    emailVerified: Boolean(user.email && user.emailVerifiedAt),
  }
}

export function createUserService(db) {
  async function findByLogin(login) {
    const value = login.trim()
    if (!value.includes('@')) return db.findUserByUsername(value)
    // 예전에 만든 아이디에 @가 들어 있을 수 있어, 이메일로 못 찾으면 아이디로도 찾는다.
    return (await db.findUserByEmail(normalizeEmail(value))) ?? db.findUserByUsername(value)
  }

  async function createUser({ username, email, displayName, password, role = 'teacher' }) {
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)
    return db.insertUser({
      username: username?.trim() || null,
      email: email ? normalizeEmail(email) : null,
      displayName: displayName?.trim() || null,
      role,
      passwordHash,
    })
  }

  return {
    // 비밀번호가 맞고 활성 계정이면 사용자, 아니면 null
    async verifyLogin(login, password) {
      const user = await findByLogin(login)
      if (!user || user.deactivatedAt) {
        await bcrypt.compare(password, DUMMY_HASH)
        return null
      }
      return (await bcrypt.compare(password, user.passwordHash)) ? user : null
    },
    // 세션 캐시의 오래된 해시가 아니라 DB의 최신 해시로 확인한다.
    async verifyPassword(userId, password) {
      const user = await db.getUserById(userId)
      if (!user) return false
      return bcrypt.compare(password, user.passwordHash)
    },
    getUser: id => db.getUserById(id),
    createUser,
    updateRole: (id, role) => db.updateUser(id, { role }),
    deactivate: (id, now = new Date()) => db.updateUser(id, { deactivatedAt: now.toISOString() }),
    async updatePassword(id, password) {
      return db.updateUser(id, { passwordHash: await bcrypt.hash(password, SALT_ROUNDS) })
    },
    // 이메일 지우기 전용. 주소가 없어지면 인증 상태도 없어진다.
    updateEmail: (id, email) => db.updateUser(id, { email: email ? normalizeEmail(email) : null, emailVerifiedAt: null }),
    // 인증 링크를 누른 뒤에만 부른다. 다른 계정이 쓰는 주소면 저장소가 23505를 던진다.
    confirmEmail: (id, email, now = new Date()) =>
      db.updateUser(id, { email: normalizeEmail(email), emailVerifiedAt: now.toISOString() }),
    async findActiveByEmail(email) {
      if (!isValidEmail(email)) return null
      const user = await db.findUserByEmail(normalizeEmail(email))
      return user && !user.deactivatedAt ? user : null
    },
    touchLastLogin: (id, now = new Date()) => db.updateUser(id, { lastLoginAt: now.toISOString() }),
    listUsers: () => db.listUsers(),
    countActiveMasters: () => db.countActiveMasters(),
    // MASTER_ADMIN_PASSWORD가 있고 admin 계정이 없을 때만 한 번 만든다 (0단계 규칙 유지).
    async seedMaster({ password = process.env.MASTER_ADMIN_PASSWORD } = {}) {
      if (!password) return
      if (await db.findUserByUsername(MASTER_USERNAME)) return
      await createUser({ username: MASTER_USERNAME, password, role: 'master' })
    },
  }
}
