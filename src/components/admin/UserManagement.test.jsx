import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import UserManagement from './UserManagement'

const USERS = [
  { id: 'm1', username: 'admin', email: null, displayName: '원장', role: 'master', createdAt: '2026-07-27T00:00:00Z', lastLoginAt: '2026-12-10T01:00:00Z', deactivatedAt: null },
  { id: 't1', username: 'kim', email: 'kim@x.com', displayName: null, role: 'teacher', createdAt: '2026-08-01T00:00:00Z', lastLoginAt: null, deactivatedAt: null },
  { id: 't2', username: 'old', email: null, displayName: null, role: 'teacher', createdAt: '2026-08-02T00:00:00Z', lastLoginAt: null, deactivatedAt: '2026-11-01T00:00:00Z' },
]

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn((url, options = {}) => {
    if (url === '/api/admin/users' && !options.method) return json({ users: USERS })
    return json({}, 500)
  })
})

describe('UserManagement', () => {
  it('계정 목록을 보여 주고 비활성 계정을 표시한다', async () => {
    render(<UserManagement currentUserId="m1" />)
    expect(await screen.findByText('kim@x.com')).toBeInTheDocument()
    const oldRow = screen.getByText('old').closest('tr')
    expect(within(oldRow).getByText('비활성')).toBeInTheDocument()
  })

  it('역할을 바꾸면 PATCH를 보내고 목록을 다시 불러온다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => {
      if (options.method === 'PATCH') return json({ user: { ...USERS[1], role: 'member' } })
      return json({ users: USERS })
    })
    await userEvent.selectOptions(screen.getByLabelText('kim 역할'), 'member')
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users/t1', expect.objectContaining({
      method: 'PATCH', credentials: 'same-origin', body: JSON.stringify({ role: 'member' }),
    }))
  })

  it('비활성화는 확인을 받은 뒤 DELETE를 보낸다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'DELETE' ? Promise.resolve({ ok: true, status: 204 }) : json({ users: USERS })))
    await userEvent.click(screen.getByRole('button', { name: 'kim 비활성화' }))
    expect(global.fetch).not.toHaveBeenCalledWith('/api/admin/users/t1', expect.objectContaining({ method: 'DELETE' }))
    await userEvent.click(screen.getByRole('button', { name: '비활성화' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users/t1', expect.objectContaining({ method: 'DELETE' }))
  })

  it('자기 자신과 비활성 계정에는 비활성화 버튼이 없다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    expect(screen.queryByRole('button', { name: 'admin 비활성화' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'old 비활성화' })).not.toBeInTheDocument()
  })

  it('자기 자신의 역할 선택은 잠겨 있다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    expect(screen.getByLabelText('admin 역할')).toBeDisabled()
    expect(screen.getByLabelText('kim 역할')).toBeEnabled()
  })

  it('서버 오류 문구를 보여 준다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'PATCH'
      ? json({ error: '마지막 마스터는 강등할 수 없습니다' }, 409)
      : json({ users: USERS })))
    await userEvent.selectOptions(screen.getByLabelText('kim 역할'), 'master')
    expect(await screen.findByText('마지막 마스터는 강등할 수 없습니다')).toBeInTheDocument()
  })

  it('역할 변경 중 네트워크 오류가 나면 연결 문구를 보여 준다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'PATCH'
      ? Promise.reject(new Error('offline'))
      : json({ users: USERS })))
    await userEvent.selectOptions(screen.getByLabelText('kim 역할'), 'member')
    expect(await screen.findByText('서버에 연결하지 못했습니다')).toBeInTheDocument()
  })

  it('계정을 만들면 POST 후 목록을 다시 불러온다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'POST'
      ? json({ user: { id: 'n1', username: 'lee', role: 'teacher' } }, 201)
      : json({ users: USERS })))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'lee')
    await userEvent.type(screen.getByLabelText('표시 이름'), '이선생')
    await userEvent.type(screen.getByLabelText('초기 비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '계정 만들기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'lee', displayName: '이선생', password: 'password-1', role: 'teacher' }),
    }))
    expect(await screen.findByText('lee 계정을 만들었습니다')).toBeInTheDocument()
  })

  it('@가 있으면 이메일로 보낸다', async () => {
    render(<UserManagement currentUserId="m1" />)
    await screen.findByText('kim@x.com')
    global.fetch.mockImplementation((url, options = {}) => (options.method === 'POST' ? json({ user: {} }, 201) : json({ users: USERS })))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'lee@x.com')
    await userEvent.type(screen.getByLabelText('초기 비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '계정 만들기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', expect.objectContaining({
      body: JSON.stringify({ email: 'lee@x.com', displayName: '', password: 'password-1', role: 'teacher' }),
    }))
  })
})
