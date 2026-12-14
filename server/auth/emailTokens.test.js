// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'
import { createEmailTokenService, TOKEN_TTL_MS } from './emailTokens.js'
import { hashToken } from './sessions.js'

const START = Date.UTC(2026, 11, 14, 0, 0, 0)

function setup() {
  const db = createMemoryAuthDb()
  let current = START
  const tokens = createEmailTokenService({ db, now: () => current })
  return { db, tokens, advance: ms => { current += ms } }
}

describe('createEmailTokenService', () => {
  it('발급한 토큰은 43자 base64url이고, 저장소에는 해시만 있다', async () => {
    const { db, tokens } = setup()
    const token = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(db._emailTokens.has(token)).toBe(false)
    expect(db._emailTokens.has(hashToken(token))).toBe(true)
  })

  it('한 번 쓰면 다시 쓸 수 없다', async () => {
    const { tokens } = setup()
    const token = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    expect(await tokens.consume(token, 'verify_email')).toEqual({ userId: 'u1', email: 'kim@x.com' })
    expect(await tokens.consume(token, 'verify_email')).toBeNull()
  })

  it('목적이 다르면 쓸 수 없다', async () => {
    const { tokens } = setup()
    const token = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    expect(await tokens.consume(token, 'reset_password')).toBeNull()
    expect(await tokens.consume(token, 'verify_email')).not.toBeNull()
  })

  it('만료되면 쓸 수 없다 (인증 24시간, 재설정 30분)', async () => {
    const { tokens, advance } = setup()
    const verify = await tokens.issue('u1', 'verify_email', 'kim@x.com')
    const reset = await tokens.issue('u1', 'reset_password', 'kim@x.com')
    advance(TOKEN_TTL_MS.reset_password)
    expect(await tokens.consume(reset, 'reset_password')).toBeNull()
    advance(TOKEN_TTL_MS.verify_email - TOKEN_TTL_MS.reset_password - 1)
    expect(await tokens.consume(verify, 'verify_email')).not.toBeNull()
  })

  it('같은 목적의 새 토큰을 만들면 이전 토큰은 못 쓴다 (다른 목적은 그대로)', async () => {
    const { tokens } = setup()
    const first = await tokens.issue('u1', 'verify_email', 'a@x.com')
    const reset = await tokens.issue('u1', 'reset_password', 'a@x.com')
    const second = await tokens.issue('u1', 'verify_email', 'b@x.com')
    expect(await tokens.consume(first, 'verify_email')).toBeNull()
    expect(await tokens.consume(second, 'verify_email')).toEqual({ userId: 'u1', email: 'b@x.com' })
    expect(await tokens.consume(reset, 'reset_password')).not.toBeNull()
  })

  it.each([undefined, null, 123, '', 'short', 'a'.repeat(43) + '!', 'a'.repeat(44)])(
    '형식이 이상한 토큰(%s)은 저장소를 읽지 않고 null', async bad => {
      const { db, tokens } = setup()
      const spy = vi.spyOn(db, 'consumeEmailToken')
      expect(await tokens.consume(bad, 'verify_email')).toBeNull()
      expect(spy).not.toHaveBeenCalled()
    })

  it('pruneExpired는 만료된 토큰만 지운다', async () => {
    const { db, tokens, advance } = setup()
    await tokens.issue('u1', 'reset_password', 'a@x.com')
    await tokens.issue('u1', 'verify_email', 'a@x.com')
    advance(TOKEN_TTL_MS.reset_password)
    await tokens.pruneExpired()
    expect([...db._emailTokens.values()].map(t => t.purpose)).toEqual(['verify_email'])
  })

  it('revokeAll은 그 계정의 미사용 토큰을 모든 목적에서 지운다 (다른 계정은 그대로)', async () => {
    const { tokens } = setup()
    const verify = await tokens.issue('u1', 'verify_email', 'a@x.com')
    const reset = await tokens.issue('u1', 'reset_password', 'a@x.com')
    const other = await tokens.issue('u2', 'verify_email', 'b@x.com')
    await tokens.revokeAll('u1')
    expect(await tokens.consume(verify, 'verify_email')).toBeNull()
    expect(await tokens.consume(reset, 'reset_password')).toBeNull()
    expect(await tokens.consume(other, 'verify_email')).not.toBeNull()
  })

  it('pendingEmail은 가장 최근 미사용·미만료 토큰의 주소를 돌려준다', async () => {
    const { tokens, advance } = setup()
    expect(await tokens.pendingEmail('u1', 'verify_email')).toBeNull()
    await tokens.issue('u1', 'verify_email', 'a@x.com')
    advance(1000)
    await tokens.issue('u1', 'verify_email', 'b@x.com')
    expect(await tokens.pendingEmail('u1', 'verify_email')).toBe('b@x.com')
    advance(TOKEN_TTL_MS.verify_email)
    expect(await tokens.pendingEmail('u1', 'verify_email')).toBeNull()
  })

  it('모르는 목적이면 발급하지 않는다', async () => {
    const { tokens } = setup()
    await expect(tokens.issue('u1', 'other', 'a@x.com')).rejects.toThrow('purpose')
  })
})
