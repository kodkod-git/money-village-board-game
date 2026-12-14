// @vitest-environment node
import { describe, it, expect } from 'vitest'
import bcrypt from 'bcryptjs'
import { createMemoryAuthDb } from './memoryDb.js'
import { createUserService, roleAtLeast, publicUser, isValidEmail, pendingReason, normalizeProfile, WITHDRAWN_NAME } from './users.js'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

function setup() {
  const db = createMemoryAuthDb()
  return { db, users: createUserService(db) }
}

describe('roleAtLeast', () => {
  it.each([
    ['master', 'teacher', true],
    ['teacher', 'teacher', true],
    ['member', 'teacher', false],
    ['teacher', 'master', false],
    ['unknown', 'member', false],
    ['master', 'admin', false],
  ])('%s >= %s → %s', (role, min, expected) => {
    expect(roleAtLeast(role, min)).toBe(expected)
  })
})

describe('isValidEmail', () => {
  it.each([['a@b.co', true], ['  a@b.co ', true], ['ab.co', false], ['a@b', false], [12, false]])('%s → %s', (v, ok) => {
    expect(isValidEmail(v)).toBe(ok)
  })
})

describe('createUser / verifyLogin', () => {
  it('비밀번호는 해시로 저장하고 이메일은 소문자로 저장한다', async () => {
    const { users } = setup()
    const user = await users.createUser({ email: 'Kim@Example.com', password: 'password-1', role: 'teacher' })
    expect(user.email).toBe('kim@example.com')
    expect(user.passwordHash).not.toBe('password-1')
    expect(await bcrypt.compare('password-1', user.passwordHash)).toBe(true)
  })

  it('아이디로 로그인한다', async () => {
    const { users } = setup()
    await users.createUser({ username: 'kim', password: 'password-1', role: 'teacher' })
    expect((await users.verifyLogin('kim', 'password-1'))?.username).toBe('kim')
  })

  it('@가 있으면 이메일로 찾고 대소문자를 무시한다', async () => {
    const { users } = setup()
    await users.createUser({ email: 'kim@example.com', password: 'password-1' })
    expect((await users.verifyLogin('KIM@example.com', 'password-1'))?.email).toBe('kim@example.com')
  })

  it('이메일로 못 찾으면 @가 든 옛 아이디로 찾는다', async () => {
    const { users } = setup()
    await users.createUser({ username: 'old@name', password: 'password-1' })
    expect((await users.verifyLogin('old@name', 'password-1'))?.username).toBe('old@name')
  })

  it('비밀번호가 틀리면 null', async () => {
    const { users } = setup()
    await users.createUser({ username: 'kim', password: 'password-1' })
    expect(await users.verifyLogin('kim', 'wrong-password')).toBeNull()
  })

  it('없는 계정이면 null', async () => {
    const { users } = setup()
    expect(await users.verifyLogin('nobody', 'password-1')).toBeNull()
  })

  it('비활성 계정은 비밀번호가 맞아도 null', async () => {
    const { users } = setup()
    const u = await users.createUser({ username: 'kim', password: 'password-1' })
    await users.deactivate(u.id)
    expect(await users.verifyLogin('kim', 'password-1')).toBeNull()
  })

  it('역할을 주지 않으면 teacher로 만든다', async () => {
    const { users } = setup()
    expect((await users.createUser({ username: 'kim', password: 'password-1' })).role).toBe('teacher')
  })
})

describe('verifyPassword', () => {
  it('저장된 최신 해시로 확인한다', async () => {
    const { users } = setup()
    const u = await users.createUser({ username: 'kim', password: 'password-1' })
    await users.updatePassword(u.id, 'password-2')
    expect(await users.verifyPassword(u.id, 'password-1')).toBe(false)
    expect(await users.verifyPassword(u.id, 'password-2')).toBe(true)
  })
})

describe('seedMaster', () => {
  it('비밀번호가 없으면 아무것도 만들지 않는다', async () => {
    const { db, users } = setup()
    await users.seedMaster({ password: '' })
    expect(await db.listUsers()).toEqual([])
  })

  it('admin이 없으면 master로 만든다', async () => {
    const { users } = setup()
    await users.seedMaster({ password: 'strong-password-1' })
    const admin = await users.verifyLogin('admin', 'strong-password-1')
    expect(admin.role).toBe('master')
  })

  it('admin이 이미 있으면 건드리지 않는다', async () => {
    const { users } = setup()
    await users.createUser({ username: 'admin', password: 'existing-pw-1', role: 'master' })
    await users.seedMaster({ password: 'strong-password-1' })
    expect(await users.verifyLogin('admin', 'existing-pw-1')).not.toBeNull()
  })
})

describe('publicUser', () => {
  it('비밀번호 해시 등 내부 값은 빼고 돌려준다', () => {
    expect(publicUser({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', passwordHash: 'h', deactivatedAt: null }))
      .toEqual({
        id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', emailVerified: false,
        selfSignup: false, signupRole: null, affiliation: null, marketingAgreed: false,
        needsVerification: false, needsConsent: false,
      })
  })

  it('이메일과 인증 시각이 모두 있어야 emailVerified', () => {
    expect(publicUser({ id: 'u1', email: 'a@x.com', role: 'teacher', emailVerifiedAt: '2026-12-14T00:00:00Z' }).emailVerified).toBe(true)
    expect(publicUser({ id: 'u1', email: 'a@x.com', role: 'teacher', emailVerifiedAt: null }).emailVerified).toBe(false)
    expect(publicUser({ id: 'u1', email: null, role: 'teacher', emailVerifiedAt: '2026-12-14T00:00:00Z' }).emailVerified).toBe(false)
  })
})

describe('이메일 인증', () => {
  it('confirmEmail은 주소(소문자)와 인증 시각을 함께 바꾼다', async () => {
    const { users } = setup()
    const user = await users.createUser({ username: 'kim', password: 'password-1' })
    const now = new Date('2026-12-14T01:00:00Z')
    const updated = await users.confirmEmail(user.id, 'Kim@X.com', now)
    expect(updated.email).toBe('kim@x.com')
    expect(updated.emailVerifiedAt).toBe('2026-12-14T01:00:00.000Z')
  })

  it('confirmEmail은 다른 계정이 쓰는 주소면 23505', async () => {
    const { users } = setup()
    await users.createUser({ email: 'taken@x.com', password: 'password-1' })
    const user = await users.createUser({ username: 'kim', password: 'password-1' })
    await expect(users.confirmEmail(user.id, 'taken@x.com')).rejects.toMatchObject({ code: '23505' })
  })

  it('updateEmail(null)은 주소와 인증 상태를 함께 지운다', async () => {
    const { users } = setup()
    const user = await users.createUser({ username: 'kim', password: 'password-1' })
    await users.confirmEmail(user.id, 'kim@x.com')
    const cleared = await users.updateEmail(user.id, null)
    expect(cleared.email).toBeNull()
    expect(cleared.emailVerifiedAt).toBeNull()
  })

  it('findActiveByEmail은 대소문자 무시, 비활성·없음·형식 오류는 null', async () => {
    const { users } = setup()
    const active = await users.createUser({ email: 'kim@x.com', password: 'password-1' })
    const off = await users.createUser({ email: 'off@x.com', password: 'password-1' })
    await users.deactivate(off.id)
    expect((await users.findActiveByEmail(' KIM@x.com ')).id).toBe(active.id)
    expect(await users.findActiveByEmail('off@x.com')).toBeNull()
    expect(await users.findActiveByEmail('none@x.com')).toBeNull()
    expect(await users.findActiveByEmail('not-an-email')).toBeNull()
  })
})

describe('pendingReason', () => {
  const OK = { selfSignup: true, emailVerifiedAt: 't', termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy }

  it('가입 회원이 아니면 인증·동의와 관계없이 null', () => {
    expect(pendingReason({ selfSignup: false, emailVerifiedAt: null })).toBeNull()
    expect(pendingReason(null)).toBeNull()
  })

  it('미인증이면 verify, 약관 버전이 다르면 consent, 모두 맞으면 null', () => {
    expect(pendingReason({ ...OK, emailVerifiedAt: null })).toBe('verify')
    expect(pendingReason({ ...OK, termsVersion: 'old' })).toBe('consent')
    expect(pendingReason({ ...OK, privacyVersion: null })).toBe('consent')
    expect(pendingReason(OK)).toBeNull()
  })

  it('publicUser에 상태가 드러난다', () => {
    expect(publicUser({ id: 'u', role: 'member', ...OK, emailVerifiedAt: null, email: 'a@x.com' }))
      .toMatchObject({ selfSignup: true, needsVerification: true, needsConsent: false })
  })
})

describe('normalizeProfile', () => {
  it('이름은 앞뒤 공백을 빼고 1~20자, 빈 역할·소속은 null', () => {
    expect(normalizeProfile({ displayName: '  김  ', signupRole: '', affiliation: '  ' }))
      .toEqual({ value: { displayName: '김', signupRole: null, affiliation: null } })
  })

  it.each([
    [{ displayName: '' }, 'displayName'],
    [{ displayName: 'a'.repeat(21) }, 'displayName'],
    [{ displayName: 1 }, 'displayName'],
    [{ displayName: '김', signupRole: 'admin' }, 'signupRole'],
    [{ displayName: '김', affiliation: 'a'.repeat(41) }, 'affiliation'],
    [{ displayName: '김', affiliation: 3 }, 'affiliation'],
  ])('%j → %s 오류', (input, field) => {
    expect(normalizeProfile(input)).toEqual({ field })
  })
})

describe('가입·동의·탈퇴 서비스', () => {
  it('createSignupUser는 이메일만 있는 가입 회원(member)을 만들고 로그인할 수 있다', async () => {
    const { users } = setup()
    const user = await users.createSignupUser({ email: 'Kim@X.com', password: 'password-1', displayName: '김', signupRole: 'parent', affiliation: null })
    expect(user).toMatchObject({ email: 'kim@x.com', username: null, role: 'member', selfSignup: true, signupRole: 'parent' })
    expect(await users.verifyLogin('kim@x.com', 'password-1')).not.toBeNull()
  })

  it('overwriteSignup은 비밀번호·이름·역할·소속을 바꾼다', async () => {
    const { users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김', signupRole: null, affiliation: null })
    await users.overwriteSignup(user.id, { password: 'password-2', displayName: '이', signupRole: 'other', affiliation: '학원' })
    expect(await users.verifyLogin('a@x.com', 'password-2')).toMatchObject({ displayName: '이', signupRole: 'other', affiliation: '학원' })
  })

  it('recordConsents는 기록을 남기고 사용자 행의 버전 사본을 갱신한다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    const now = new Date('2026-12-21T00:00:00Z')
    const updated = await users.recordConsents(user.id, ['age_14', 'terms', 'privacy', 'marketing'], now)
    expect(updated).toMatchObject({
      termsVersion: LEGAL_VERSIONS.terms, privacyVersion: LEGAL_VERSIONS.privacy, marketingAgreedAt: now.toISOString(),
    })
    expect(db._consents.map(c => [c.kind, c.version])).toEqual([
      ['age_14', LEGAL_VERSIONS.terms], ['terms', LEGAL_VERSIONS.terms],
      ['privacy', LEGAL_VERSIONS.privacy], ['marketing', LEGAL_VERSIONS.marketing],
    ])
  })

  it('이미 마케팅 동의가 있으면 다시 동의해도 기록을 늘리지 않는다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    const first = new Date('2026-12-21T00:00:00Z')
    await users.recordConsents(user.id, ['marketing'], first)
    const again = await users.recordConsents(user.id, ['marketing'], new Date('2026-12-22T00:00:00Z'))
    expect(db._consents.filter(c => c.kind === 'marketing')).toHaveLength(1)
    expect(again.marketingAgreedAt).toBe(first.toISOString())
  })

  it('withdrawMarketing은 기록을 철회하고 사본을 비운다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    await users.recordConsents(user.id, ['marketing'])
    const updated = await users.withdrawMarketing(user.id)
    expect(updated.marketingAgreedAt).toBeNull()
    expect(db._consents[0].withdrawnAt).not.toBeNull()
  })

  it('withdraw는 식별 정보를 지우고 로그인을 막는다', async () => {
    const { users } = setup()
    const user = await users.createUser({ username: 'kim', email: 'kim@x.com', displayName: '김', password: 'password-1' })
    const out = await users.withdraw(user.id, new Date('2026-12-21T00:00:00Z'))
    expect(out).toMatchObject({
      username: null, email: null, displayName: WITHDRAWN_NAME, passwordHash: '', affiliation: null,
      withdrawnAt: '2026-12-21T00:00:00.000Z', deactivatedAt: '2026-12-21T00:00:00.000Z',
    })
    expect(await users.verifyLogin('kim', 'password-1')).toBeNull()
  })

  it('isLastActiveMaster는 마지막 활성 마스터일 때만 true', async () => {
    const { users } = setup()
    const master = await users.createUser({ username: 'admin', password: 'password-1', role: 'master' })
    const teacher = await users.createUser({ username: 't', password: 'password-1' })
    expect(await users.isLastActiveMaster(master)).toBe(true)
    expect(await users.isLastActiveMaster(teacher)).toBe(false)
    await users.createUser({ username: 'admin2', password: 'password-1', role: 'master' })
    expect(await users.isLastActiveMaster(master)).toBe(false)
  })

  it('pruneUnverifiedSignups는 7일 지난 미인증 가입 계정을 지운다', async () => {
    const { db, users } = setup()
    const user = await users.createSignupUser({ email: 'a@x.com', password: 'password-1', displayName: '김' })
    await db.updateUser(user.id, { createdAt: '2026-12-13T23:59:59.000Z' })
    await users.pruneUnverifiedSignups(new Date('2026-12-21T00:00:00Z'))
    expect(await users.getUser(user.id)).toBeNull()
  })
})
