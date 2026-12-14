// 계정 로직. 저장소(db)는 supabaseDb.js 또는 memoryDb.js 모양을 따른다.
import bcrypt from 'bcryptjs'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

export const ROLES = ['member', 'teacher', 'master']
export const MIN_PASSWORD_LENGTH = 8
const SALT_ROUNDS = 10
const MASTER_USERNAME = 'admin'
// 없는 계정에도 bcrypt 비교를 해서, 응답 시간으로 계정 존재 여부를 알아내지 못하게 한다.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', SALT_ROUNDS)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DAY_MS = 24 * 60 * 60 * 1000
const UNVERIFIED_SIGNUP_DAYS = 7
export const DISPLAY_NAME_MAX = 20
export const AFFILIATION_MAX = 40
export const SIGNUP_ROLES = ['parent', 'teacher', 'other']
export const WITHDRAWN_NAME = '탈퇴한 회원'
export const PROFILE_ERRORS = {
  displayName: `표시 이름은 1~${DISPLAY_NAME_MAX}자로 입력해 주세요`,
  signupRole: '역할이 올바르지 않습니다',
  affiliation: `소속은 ${AFFILIATION_MAX}자 이하로 입력해 주세요`,
}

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

// 가입 회원만 대상: 미인증이면 'verify', 약관·처리방침 버전이 현재와 다르면 'consent', 아니면 null.
// 마스터가 만든 계정은 학원이 관리하므로 언제나 null.
export function pendingReason(user) {
  if (!user?.selfSignup) return null
  if (!user.emailVerifiedAt) return 'verify'
  if (user.termsVersion !== LEGAL_VERSIONS.terms || user.privacyVersion !== LEGAL_VERSIONS.privacy) return 'consent'
  return null
}

// 표시 이름·역할·소속 검사. 틀리면 { field }, 맞으면 { value }.
export function normalizeProfile({ displayName, signupRole, affiliation }) {
  const name = typeof displayName === 'string' ? displayName.trim() : ''
  if (name.length < 1 || name.length > DISPLAY_NAME_MAX) return { field: 'displayName' }
  if (signupRole != null && signupRole !== '' && !SIGNUP_ROLES.includes(signupRole)) return { field: 'signupRole' }
  if (affiliation != null && typeof affiliation !== 'string') return { field: 'affiliation' }
  const aff = (affiliation ?? '').trim()
  if (aff.length > AFFILIATION_MAX) return { field: 'affiliation' }
  return { value: { displayName: name, signupRole: signupRole || null, affiliation: aff || null } }
}

// 화면·API로 내보내도 되는 값만 담는다.
export function publicUser(user) {
  const pending = pendingReason(user)
  return {
    id: user.id,
    username: user.username ?? null,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    role: user.role,
    emailVerified: Boolean(user.email && user.emailVerifiedAt),
    selfSignup: Boolean(user.selfSignup),
    signupRole: user.signupRole ?? null,
    affiliation: user.affiliation ?? null,
    marketingAgreed: Boolean(user.marketingAgreedAt),
    needsVerification: pending === 'verify',
    needsConsent: pending === 'consent',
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
    findByEmail: email => db.findUserByEmail(normalizeEmail(email)),
    // 가입 계정: 아이디 없이 이메일로 로그인하는 일반 회원. 동의는 recordConsents로 따로 남긴다.
    async createSignupUser({ email, password, displayName, signupRole = null, affiliation = null }) {
      return db.insertUser({
        email: normalizeEmail(email), displayName, signupRole, affiliation, role: 'member', selfSignup: true,
        passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
      })
    },
    // 미인증 가입 계정을 새 가입 입력으로 덮어쓴다 (메일함 주인만 인증할 수 있으므로 안전하다).
    async overwriteSignup(id, { password, displayName, signupRole = null, affiliation = null }) {
      return db.updateUser(id, { displayName, signupRole, affiliation, passwordHash: await bcrypt.hash(password, SALT_ROUNDS) })
    },
    // kinds: 'age_14' | 'terms' | 'privacy' | 'marketing'. 기록과 함께 사용자 행의 버전 사본을 갱신한다.
    async recordConsents(id, kinds, now = new Date()) {
      const agreedAt = now.toISOString()
      // age_14 행은 만 14세 확인을 받은 때의 이용약관 버전을 기록한다.
      const versionOf = kind => (kind === 'age_14' ? LEGAL_VERSIONS.terms : LEGAL_VERSIONS[kind])
      // 이미 마케팅에 동의한 사람이 다시 동의해도 행을 늘리지 않고 처음 동의 시각을 유지한다.
      const alreadyMarketing = kinds.includes('marketing') && Boolean((await db.getUserById(id))?.marketingAgreedAt)
      const rows = kinds.filter(kind => !(kind === 'marketing' && alreadyMarketing))
      if (rows.length) await db.insertConsents(rows.map(kind => ({ userId: id, kind, version: versionOf(kind), agreedAt })))
      const copy = {}
      if (kinds.includes('terms')) copy.termsVersion = LEGAL_VERSIONS.terms
      if (kinds.includes('privacy')) copy.privacyVersion = LEGAL_VERSIONS.privacy
      if (kinds.includes('marketing') && !alreadyMarketing) copy.marketingAgreedAt = agreedAt
      return Object.keys(copy).length ? db.updateUser(id, copy) : db.getUserById(id)
    },
    async withdrawMarketing(id, now = new Date()) {
      await db.withdrawMarketingConsent(id, now.toISOString())
      return db.updateUser(id, { marketingAgreedAt: null })
    },
    updateProfile: (id, profile) => db.updateUser(id, profile),
    // 행은 남기고(수업 작성자 등 참조 유지) 식별 정보만 지운다. deactivatedAt도 채워 로그인을 막는다.
    async withdraw(id, now = new Date()) {
      const at = now.toISOString()
      await db.withdrawMarketingConsent(id, at)
      return db.updateUser(id, {
        email: null, username: null, affiliation: null, signupRole: null, emailVerifiedAt: null,
        termsVersion: null, privacyVersion: null, marketingAgreedAt: null,
        displayName: WITHDRAWN_NAME, passwordHash: '', withdrawnAt: at, deactivatedAt: at,
      })
    },
    async isLastActiveMaster(target) {
      if (target.role !== 'master' || target.deactivatedAt) return false
      return (await db.countActiveMasters()) <= 1
    },
    pruneUnverifiedSignups: (now = new Date()) =>
      db.deleteUnverifiedSignupsBefore(new Date(now.getTime() - UNVERIFIED_SIGNUP_DAYS * DAY_MS).toISOString()),
    // MASTER_ADMIN_PASSWORD가 있고 admin 계정이 없을 때만 한 번 만든다 (0단계 규칙 유지).
    async seedMaster({ password = process.env.MASTER_ADMIN_PASSWORD } = {}) {
      if (!password) return
      if (await db.findUserByUsername(MASTER_USERNAME)) return
      await createUser({ username: MASTER_USERNAME, password, role: 'master' })
    },
  }
}
