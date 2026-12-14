// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { toUser, toUserRow } from './supabaseDb.js'

describe('toUser', () => {
  it('DB 행을 사용자 객체로 바꾼다', () => {
    expect(toUser({
      id: 'u1', username: 'kim', email: 'a@b.c', display_name: '김', role: 'teacher',
      password_hash: 'h', deactivated_at: null, last_login_at: null, email_verified_at: '2026-12-14T00:00:00Z', created_at: '2026-01-01',
    })).toEqual({
      id: 'u1', username: 'kim', email: 'a@b.c', displayName: '김', role: 'teacher',
      passwordHash: 'h', deactivatedAt: null, lastLoginAt: null, emailVerifiedAt: '2026-12-14T00:00:00Z', createdAt: '2026-01-01',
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
