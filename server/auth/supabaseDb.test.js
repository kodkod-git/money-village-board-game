// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { toUser, toUserRow, createSupabaseAuthDb } from './supabaseDb.js'

describe('toUser', () => {
  it('DB 행을 사용자 객체로 바꾼다', () => {
    expect(toUser({
      id: 'u1', username: 'kim', email: 'a@b.c', display_name: '김', role: 'teacher',
      password_hash: 'h', deactivated_at: null, last_login_at: null, email_verified_at: '2026-12-14T00:00:00Z', created_at: '2026-01-01',
    })).toEqual({
      id: 'u1', username: 'kim', email: 'a@b.c', displayName: '김', role: 'teacher',
      passwordHash: 'h', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: '2026-12-14T00:00:00Z', createdAt: '2026-01-01',
      selfSignup: false, signupRole: null, affiliation: null, termsVersion: null, privacyVersion: null,
      marketingAgreedAt: null, withdrawnAt: null,
    })
  })

  it('null이면 null', () => {
    expect(toUser(null)).toBeNull()
  })
})

describe('toUserRow', () => {
  it('아는 필드만 열 이름으로 바꾼다', () => {
    expect(toUserRow({ displayName: '김', passwordHash: 'h', deactivatedAt: 'x', emailVerifiedAt: 'y', id: 'ignored', foo: 1 }))
      .toEqual({ display_name: '김', password_hash: 'h', deactivated_at: 'x', email_verified_at: 'y' })
  })
})

describe('가입 관련 필드 변환', () => {
  it('toUser는 새 열을 읽고, toUserRow는 새 필드를 열 이름으로 바꾼다', () => {
    const user = toUser({
      id: 'u1', role: 'member', self_signup: true, signup_role: 'parent', affiliation: '학원',
      terms_version: 'v1', privacy_version: 'v2', marketing_agreed_at: 't1', withdrawn_at: null,
    })
    expect(user).toMatchObject({
      selfSignup: true, signupRole: 'parent', affiliation: '학원',
      termsVersion: 'v1', privacyVersion: 'v2', marketingAgreedAt: 't1', withdrawnAt: null,
    })
    expect(toUserRow({
      selfSignup: true, signupRole: 'teacher', affiliation: 'a', termsVersion: 'v', privacyVersion: 'p',
      marketingAgreedAt: 'm', withdrawnAt: 'w',
    })).toEqual({
      self_signup: true, signup_role: 'teacher', affiliation: 'a', terms_version: 'v', privacy_version: 'p',
      marketing_agreed_at: 'm', withdrawn_at: 'w',
    })
  })
})

describe('consumeEmailToken', () => {
  // 1회 사용 보장은 조건부 UPDATE의 필터에 달려 있으므로, 필터가 빠지지 않았는지 호출 기록으로 확인한다.
  function fakeSupabase(result) {
    const calls = []
    const builder = new Proxy({}, {
      get(_target, prop) {
        if (prop === 'then') return (resolve, reject) => Promise.resolve(result).then(resolve, reject)
        return (...args) => { calls.push([prop, ...args]); return builder }
      },
    })
    return { calls, supabase: { from: table => { calls.push(['from', table]); return builder } } }
  }

  it('안 썼고 만료 전이고 목적이 같은 토큰만 사용 처리한다', async () => {
    const { calls, supabase } = fakeSupabase({ data: { user_id: 'u1', email: 'a@x.com' }, error: null })
    const db = createSupabaseAuthDb(supabase)
    const result = await db.consumeEmailToken('hash1', 'reset_password', '2026-12-14T00:00:00.000Z')
    expect(result).toEqual({ userId: 'u1', email: 'a@x.com' })
    expect(calls).toEqual(expect.arrayContaining([
      ['from', 'user_email_tokens'],
      ['update', { used_at: '2026-12-14T00:00:00.000Z' }],
      ['eq', 'id', 'hash1'],
      ['eq', 'purpose', 'reset_password'],
      ['is', 'used_at', null],
      ['gt', 'expires_at', '2026-12-14T00:00:00.000Z'],
      ['maybeSingle'],
    ]))
  })

  it('맞는 행이 없으면 null', async () => {
    const { supabase } = fakeSupabase({ data: null, error: null })
    const db = createSupabaseAuthDb(supabase)
    expect(await db.consumeEmailToken('hash1', 'verify_email', '2026-12-14T00:00:00.000Z')).toBeNull()
  })
})
