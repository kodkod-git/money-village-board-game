import { describe, it, expect, vi, beforeEach } from 'vitest'
import { adminFetch } from './adminAuth'
import { AUTH_EXPIRED_EVENT } from '../auth/AuthProvider'

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 })
})

describe('adminFetch', () => {
  it('쿠키를 보내도록 credentials를 붙이고 옵션을 그대로 넘긴다', async () => {
    await adminFetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } })
    expect(global.fetch).toHaveBeenCalledWith('/api/x', {
      credentials: 'same-origin', method: 'POST', headers: { 'Content-Type': 'application/json' },
    })
  })

  it('Authorization 헤더는 보내지 않는다', async () => {
    await adminFetch('/api/x')
    expect(global.fetch.mock.calls[0][1].headers).toBeUndefined()
  })

  it('401이면 세션 만료 이벤트를 보낸다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401 })
    const listener = vi.fn()
    window.addEventListener(AUTH_EXPIRED_EVENT, listener)
    const res = await adminFetch('/api/x')
    window.removeEventListener(AUTH_EXPIRED_EVENT, listener)
    expect(res.status).toBe(401)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
