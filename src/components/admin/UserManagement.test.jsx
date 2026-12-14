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

describe('가입 회원 표시', () => {
  const LIST = [
    { id: 'a', username: 'admin', email: null, displayName: '관리자', role: 'master', selfSignup: false, signupRole: null, emailVerified: false, withdrawnAt: null, deactivatedAt: null },
    { id: 'b', username: null, email: 'p@x.com', displayName: '부모', role: 'member', selfSignup: true, signupRole: 'parent', emailVerified: true, withdrawnAt: null, deactivatedAt: null },
    { id: 'c', username: null, email: 't@x.com', displayName: '신청', role: 'member', selfSignup: true, signupRole: 'teacher', emailVerified: false, withdrawnAt: null, deactivatedAt: null },
    { id: 'd', username: null, email: null, displayName: '탈퇴한 회원', role: 'member', selfSignup: true, signupRole: null, emailVerified: false, withdrawnAt: '2026-12-21T00:00:00Z', deactivatedAt: '2026-12-21T00:00:00Z' },
  ]

  function renderList() {
    global.fetch = vi.fn(() => json({ users: LIST }))
    render(<UserManagement currentUserId="a" />)
  }

  it('배지: 가입 회원, 교사 신청, 미인증', async () => {
    renderList()
    const row = (await screen.findByText('신청')).closest('tr')
    expect(within(row).getByText('가입 회원')).toBeInTheDocument()
    expect(within(row).getByText('교사 신청')).toBeInTheDocument()
    expect(within(row).getByText('미인증')).toBeInTheDocument()
  })

  it('기본은 탈퇴 계정을 숨기고, 체크하면 탈퇴 배지와 함께 보이며 버튼이 없다', async () => {
    renderList()
    await screen.findByText('부모')
    expect(screen.queryByText('탈퇴한 회원')).toBeNull()
    await userEvent.click(screen.getByLabelText('탈퇴한 계정도 보기'))
    const row = screen.getByText('탈퇴한 회원').closest('tr')
    expect(within(row).getByText('탈퇴')).toBeInTheDocument()
    expect(within(row).queryByRole('button')).toBeNull()
    expect(within(row).getByRole('combobox')).toBeDisabled()
  })

  it('미인증 가입 회원은 교사·마스터로 올릴 수 없다', async () => {
    renderList()
    const select = await screen.findByLabelText('t@x.com 역할')
    expect(within(select).getByRole('option', { name: '일반 회원' })).toBeEnabled()
    expect(within(select).getByRole('option', { name: '교사' })).toBeDisabled()
    expect(within(select).getByRole('option', { name: '마스터' })).toBeDisabled()
    const verified = screen.getByLabelText('p@x.com 역할')
    expect(within(verified).getByRole('option', { name: '교사' })).toBeEnabled()
  })

  it('교사 신청만 보기', async () => {
    renderList()
    await screen.findByText('부모')
    await userEvent.selectOptions(screen.getByLabelText('보기'), 'teacherRequests')
    expect(screen.queryByText('부모')).toBeNull()
    expect(screen.getByText('신청')).toBeInTheDocument()
  })
})
