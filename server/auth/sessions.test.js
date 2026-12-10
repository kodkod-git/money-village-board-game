// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'
import { createUserService } from './users.js'
import { createSessionStore, hashToken, SHORT_SESSION_MS, LONG_SESSION_MS } from './sessions.js'

async function setup() {
  const db = createMemoryAuthDb()
  const users = createUserService(db)
  let nowMs = Date.UTC(2026, 11, 10, 9, 0, 0)
  const clock = { now: () => nowMs, advance: ms => { nowMs += ms } }
  const sessions = createSessionStore({ db, users, now: clock.now })
  const user = await users.createUser({ username: 'kim', password: 'password-1' })
  return { db, users, sessions, clock, user }
}

describe('createSession', () => {
  it('DB에는 토큰 원본이 아니라 해시만 저장한다', async () => {
    const { db, sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    expect(db._sessions.has(token)).toBe(false)
    expect(db._sessions.has(hashToken(token))).toBe(true)
  })

  it('유지 체크가 없으면 12시간, 있으면 30일 뒤 만료', async () => {
    const { sessions, user, clock } = await setup()
    const short = await sessions.createSession(user.id)
    const long = await sessions.createSession(user.id, { remember: true })
    expect(short.expiresAt.getTime()).toBe(clock.now() + SHORT_SESSION_MS)
    expect(long.expiresAt.getTime()).toBe(clock.now() + LONG_SESSION_MS)
  })
})

describe('getSessionUser', () => {
  it('유효한 토큰이면 사용자를 돌려준다', async () => {
    const { sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    expect((await sessions.getSessionUser(token))?.id).toBe(user.id)
  })

  it('토큰이 없거나 모르는 값이면 null', async () => {
    const { sessions } = await setup()
    expect(await sessions.getSessionUser(null)).toBeNull()
    expect(await sessions.getSessionUser('unknown')).toBeNull()
  })

  it('만료되면 null', async () => {
    const { sessions, user, clock } = await setup()
    const { token } = await sessions.createSession(user.id)
    clock.advance(SHORT_SESSION_MS + 1)
    expect(await sessions.getSessionUser(token)).toBeNull()
  })

  it('비활성 계정이면 null', async () => {
    const { sessions, users, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    await users.deactivate(user.id)
    await sessions.evictUser(user.id)
    expect(await sessions.getSessionUser(token)).toBeNull()
  })

  it('30초 안에는 캐시를 써서 DB를 다시 읽지 않는다', async () => {
    const { db, sessions, user, clock } = await setup()
    const { token } = await sessions.createSession(user.id)
    const spy = vi.spyOn(db, 'getSession')
    await sessions.getSessionUser(token)
    await sessions.getSessionUser(token)
    expect(spy).toHaveBeenCalledTimes(1)
    clock.advance(30_001)
    await sessions.getSessionUser(token)
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('deleteSession / deleteUserSessions', () => {
  it('삭제하면 캐시가 있어도 즉시 null', async () => {
    const { sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    await sessions.getSessionUser(token)
    await sessions.deleteSession(token)
    expect(await sessions.getSessionUser(token)).toBeNull()
  })

  it('exceptToken을 뺀 그 사용자의 세션을 모두 지운다', async () => {
    const { sessions, user } = await setup()
    const a = await sessions.createSession(user.id)
    const b = await sessions.createSession(user.id)
    await sessions.getSessionUser(b.token)
    await sessions.deleteUserSessions(user.id, { exceptToken: a.token })
    expect(await sessions.getSessionUser(a.token)).not.toBeNull()
    expect(await sessions.getSessionUser(b.token)).toBeNull()
  })
})

describe('조회 중 무효화', () => {
  it('DB를 읽는 동안 세션이 지워지면 그 결과를 캐시하지 않는다', async () => {
    const { db, sessions, user } = await setup()
    const { token } = await sessions.createSession(user.id)
    const original = db.getUserById.bind(db)
    let release
    const gate = new Promise(resolve => { release = resolve })
    db.getUserById = async id => { await gate; return original(id) }
    const pending = sessions.getSessionUser(token)
    await Promise.resolve()
    await sessions.deleteUserSessions(user.id)
    release()
    await pending
    db.getUserById = original
    expect(await sessions.getSessionUser(token)).toBeNull()
  })
})

describe('pruneExpired', () => {
  it('만료된 세션만 DB에서 지운다', async () => {
    const { db, sessions, user, clock } = await setup()
    await sessions.createSession(user.id)
    const long = await sessions.createSession(user.id, { remember: true })
    clock.advance(SHORT_SESSION_MS + 1)
    await sessions.pruneExpired()
    expect([...db._sessions.keys()]).toEqual([hashToken(long.token)])
  })
})
