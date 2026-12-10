import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchWithAdminIfAvailable, setAdminSession, clearAdminSession } from './adminAuth'

describe('fetchWithAdminIfAvailable', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true }))
  })
  afterEach(() => clearAdminSession())

  it('관리자 토큰이 있으면 Authorization 헤더를 붙여 요청한다', async () => {
    setAdminSession('tok-1', { id: 1 })
    await fetchWithAdminIfAvailable('/api/x', { headers: { A: 'b' } })
    expect(fetch).toHaveBeenCalledWith('/api/x', { headers: { A: 'b', Authorization: 'Bearer tok-1' } })
  })

  it('토큰이 없으면 Authorization 없이 일반 fetch를 쓴다', async () => {
    await fetchWithAdminIfAvailable('/api/x')
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toBe('/api/x')
    expect(opts?.headers?.Authorization).toBeUndefined()
  })
})
