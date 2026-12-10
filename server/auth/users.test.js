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
      .toEqual({ id: 'u1', username: 'kim', email: null, displayName: '김', role: 'teacher' })
  })
})
