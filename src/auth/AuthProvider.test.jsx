import { render, screen, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthProvider, useAuth, isStaffRole, AUTH_EXPIRED_EVENT } from './AuthProvider'

function Probe() {
  const { user, loading, login, logout, refresh } = useAuth()
  return (
    <div>
      <p>{loading ? 'loading' : user ? `user:${user.username}` : 'guest'}</p>
      <button onClick={() => login({ login: 'kim', password: 'pw', remember: true }).then(r => { window.__lastLogin = r })}>login</button>
      <button onClick={() => logout()}>logout</button>
      <button onClick={() => refresh()}>refresh</button>
    </div>
  )
}

const KIM = { id: 'u1', username: 'kim', email: null, displayName: null, role: 'teacher' }

beforeEach(() => {
  global.fetch = vi.fn()
  window.__lastLogin = undefined
})

describe('AuthProvider', () => {
  it('시작할 때 /api/auth/me로 로그인 상태를 불러온다', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(screen.getByText('loading')).toBeInTheDocument()
    expect(await screen.findByText('user:kim')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me', { credentials: 'same-origin' })
  })

  it('401이면 비로그인', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401, json: () => Promise.resolve({}) })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('guest')).toBeInTheDocument()
  })

  it('login 성공 시 사용자를 설정하고 remember를 보낸다', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('guest')
    await act(async () => { screen.getByText('login').click() })
    expect(await screen.findByText('user:kim')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/login', expect.objectContaining({
      method: 'POST', credentials: 'same-origin',
      body: JSON.stringify({ login: 'kim', password: 'pw', remember: true }),
    }))
    expect(window.__lastLogin).toEqual({ ok: true, user: KIM })
  })

  it('login 실패 시 서버 문구를, 네트워크 오류 시 연결 문구를 돌려준다', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({ error: '틀렸습니다' }) })
      .mockRejectedValueOnce(new Error('offline'))
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('guest')
    await act(async () => { screen.getByText('login').click() })
    await waitFor(() => expect(window.__lastLogin).toEqual({ ok: false, error: '틀렸습니다' }))
    await act(async () => { screen.getByText('login').click() })
    await waitFor(() => expect(window.__lastLogin).toEqual({ ok: false, error: '서버에 연결하지 못했습니다' }))
  })

  it('logout은 서버에 알리고 비로그인으로 바꾼다', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ user: KIM }) })
      .mockResolvedValueOnce({ ok: true, status: 204 })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('user:kim')
    await act(async () => { screen.getByText('logout').click() })
    expect(await screen.findByText('guest')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
  })

  it('세션 만료 이벤트를 받으면 비로그인으로 바꾼다', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('user:kim')
    act(() => { window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT)) })
    expect(await screen.findByText('guest')).toBeInTheDocument()
  })
})

describe('AuthProvider refresh', () => {
  it('로그인 뒤 새로 고침이 네트워크 오류로 실패해도 사용자를 유지한다', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ user: KIM }) })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('user:kim')
    global.fetch.mockRejectedValue(new Error('offline'))
    await act(async () => { screen.getByText('refresh').click() })
    expect(screen.getByText('user:kim')).toBeInTheDocument()
  })
})

describe('isStaffRole', () => {
  it('teacher와 master만 true', () => {
    expect(isStaffRole('teacher')).toBe(true)
    expect(isStaffRole('master')).toBe(true)
    expect(isStaffRole('member')).toBe(false)
    expect(isStaffRole(undefined)).toBe(false)
  })
})
