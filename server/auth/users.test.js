// @vitest-environment node
import { describe, it, expect } from 'vitest'
import bcrypt from 'bcryptjs'
import { createMemoryAuthDb } from './memoryDb.js'
import { createUserService, roleAtLeast, publicUser, isValidEmail } from './users.js'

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
      .toEqual({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher', emailVerified: false })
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
