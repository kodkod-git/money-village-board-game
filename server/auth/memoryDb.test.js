// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'

describe('memoryDb 가입 관련', () => {
  it('새 사용자 기본값에 가입 필드가 있다', async () => {
    const db = createMemoryAuthDb()
    const user = await db.insertUser({ username: 'kim' })
    expect(user).toMatchObject({
      selfSignup: false, signupRole: null, affiliation: null, termsVersion: null,
      privacyVersion: null, marketingAgreedAt: null, withdrawnAt: null,
    })
  })

  it('동의 기록을 남기고 마케팅만 철회한다', async () => {
    const db = createMemoryAuthDb()
    await db.insertConsents([
      { userId: 'u1', kind: 'terms', version: 'v', agreedAt: 't0' },
      { userId: 'u1', kind: 'marketing', version: 'v', agreedAt: 't0' },
      { userId: 'u2', kind: 'marketing', version: 'v', agreedAt: 't0' },
    ])
    await db.withdrawMarketingConsent('u1', 't1')
    expect(db._consents.map(c => [c.userId, c.kind, c.withdrawnAt])).toEqual([
      ['u1', 'terms', null], ['u1', 'marketing', 't1'], ['u2', 'marketing', null],
    ])
  })

  it('접속 기록은 기준 시각보다 오래된 것만 지운다', async () => {
    const db = createMemoryAuthDb()
    await db.insertAuthEvent({ userId: 'u1', type: 'login_ok', ip: '1.1.1.1' })
    db._authEvents[0].createdAt = '2025-01-01T00:00:00.000Z'
    await db.insertAuthEvent({ userId: null, type: 'login_fail', ip: null })
    await db.deleteAuthEventsBefore('2026-01-01T00:00:00.000Z')
    expect(db._authEvents.map(e => e.type)).toEqual(['login_fail'])
  })

  it('7일 지난 미인증 가입 계정만 지우고, 그 계정의 세션·토큰·동의도 지운다', async () => {
    const db = createMemoryAuthDb()
    const old = await db.insertUser({ email: 'old@x.com', selfSignup: true })
    const verified = await db.insertUser({ email: 'v@x.com', selfSignup: true, emailVerifiedAt: 't' })
    const staff = await db.insertUser({ username: 'kim' })
    const teacher = await db.insertUser({ email: 't@x.com', selfSignup: true, role: 'teacher' })
    const fresh = await db.insertUser({ email: 'new@x.com', selfSignup: true })
    for (const u of [old, verified, staff, teacher]) await db.updateUser(u.id, { createdAt: '2026-01-01T00:00:00.000Z' })
    await db.updateUser(fresh.id, { createdAt: '2026-12-20T00:00:00.000Z' })
    await db.insertSession({ id: 's1', userId: old.id, remember: false, expiresAt: '2099-01-01T00:00:00.000Z' })
    await db.insertConsents([{ userId: old.id, kind: 'terms', version: 'v', agreedAt: 't' }])
    await db.deleteUnverifiedSignupsBefore('2026-12-14T00:00:00.000Z')
    expect(await db.getUserById(old.id)).toBeNull()
    expect(await db.getUserById(verified.id)).not.toBeNull()
    expect(await db.getUserById(staff.id)).not.toBeNull()
    expect(await db.getUserById(teacher.id)).not.toBeNull()
    expect(await db.getUserById(fresh.id)).not.toBeNull()
    expect(db._sessions.size).toBe(0)
    expect(db._consents).toHaveLength(0)
  })
})
