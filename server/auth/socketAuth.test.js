// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createSocketAuth } from './socketAuth.js'
import { signClassPass } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
const TEACHER = { id: 't1', role: 'teacher' }

function fakeSocket(cookie) {
  return { handshake: { headers: cookie ? { cookie } : {} }, data: {} }
}

describe('createSocketAuth', () => {
  it('세션 쿠키와 입장권 쿠키로 socket.data를 채우고 연결을 허용한다', async () => {
    const sessions = { getSessionUser: vi.fn(async t => (t === 'sess' ? TEACHER : null)) }
    const { token } = signClassPass({ classId: 'c1', secret: SECRET })
    const socket = fakeSocket(`mv_session=sess; mv_class_pass=${token}`)
    const next = vi.fn()
    await createSocketAuth({ sessions, secret: SECRET })(socket, next)
    expect(socket.data.user).toEqual(TEACHER)
    expect(socket.data.classPass.classId).toBe('c1')
    expect(next).toHaveBeenCalledWith()
  })

  it('쿠키가 없어도 연결은 허용하고 신원은 null', async () => {
    const sessions = { getSessionUser: vi.fn() }
    const socket = fakeSocket(null)
    const next = vi.fn()
    await createSocketAuth({ sessions, secret: SECRET })(socket, next)
    expect(socket.data).toEqual({ user: null, classPass: null })
    expect(sessions.getSessionUser).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith()
  })

  it('세션 조회가 실패해도 연결은 허용한다', async () => {
    const sessions = { getSessionUser: vi.fn(async () => { throw new Error('db') }) }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const socket = fakeSocket('mv_session=sess')
    const next = vi.fn()
    await createSocketAuth({ sessions, secret: SECRET })(socket, next)
    expect(socket.data.user).toBeNull()
    expect(next).toHaveBeenCalledWith()
  })
})
