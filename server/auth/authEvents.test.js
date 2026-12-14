// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMemoryAuthDb } from './memoryDb.js'
import { createAuthEvents } from './authEvents.js'

const flush = () => new Promise(resolve => setImmediate(resolve))

describe('createAuthEvents', () => {
  it('record는 기다리지 않고 저장한다', async () => {
    const db = createMemoryAuthDb()
    const events = createAuthEvents({ db })
    expect(events.record('login_ok', { userId: 'u1', ip: '1.1.1.1' })).toBeUndefined()
    await flush()
    expect(db._authEvents).toEqual([{ userId: 'u1', type: 'login_ok', ip: '1.1.1.1', createdAt: expect.any(String) }])
  })

  it('저장이 실패해도 예외를 던지지 않고 로그만 남긴다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const events = createAuthEvents({ db: { insertAuthEvent: () => Promise.reject(new Error('down')) } })
    events.record('login_fail')
    await flush()
    expect(error).toHaveBeenCalledWith('auth event failed:', 'login_fail', 'down')
    error.mockRestore()
  })

  it('pruneOld는 1년 지난 기록을 지운다', async () => {
    const db = createMemoryAuthDb()
    await db.insertAuthEvent({ type: 'old' })
    db._authEvents[0].createdAt = '2025-12-20T00:00:00.000Z'
    await db.insertAuthEvent({ type: 'new' })
    db._authEvents[1].createdAt = '2025-12-22T00:00:00.000Z'
    await createAuthEvents({ db, now: () => new Date('2026-12-21T00:00:00Z') }).pruneOld()
    expect(db._authEvents.map(e => e.type)).toEqual(['new'])
  })
})
