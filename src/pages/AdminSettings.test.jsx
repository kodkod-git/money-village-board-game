import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdminSettings from './AdminSettings'

const TEACHER = { id: 't1', username: 'kim', email: null, role: 'teacher', isSuper: false }
const MASTER = { id: 'm1', username: 'admin', email: null, role: 'master', isSuper: true }

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn(() => json({ users: [] }))
})

describe('AdminSettings', () => {
  it('교사에게는 회원 관리가 보이지 않는다', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '이메일' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '회원 관리' })).not.toBeInTheDocument()
  })

  it('마스터에게는 회원 관리가 보인다', async () => {
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(await screen.findByRole('heading', { name: '회원 관리' })).toBeInTheDocument()
  })

  it('비밀번호 변경은 /api/auth/me/password로 보낸다', async () => {
    global.fetch.mockImplementation(() => Promise.resolve({ ok: true, status: 204, json: () => Promise.resolve(null) }))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'old-password')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/password', expect.objectContaining({
      method: 'PUT', credentials: 'same-origin',
      body: JSON.stringify({ currentPassword: 'old-password', newPassword: 'new-password-1' }),
    }))
    expect(await screen.findByText('비밀번호를 바꿨습니다')).toBeInTheDocument()
  })

  it('현재 비밀번호가 틀리면 서버 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' }, 400))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'wrong')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })

  it('이메일을 등록하면 /api/auth/me/email로 보내고 계정 정보를 새로 고친다', async () => {
    const onAccountChanged = vi.fn()
    global.fetch.mockImplementation(() => json({ user: { ...TEACHER, email: 'kim@x.com' } }))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={onAccountChanged} />)
    await userEvent.type(screen.getByLabelText('이메일 주소'), 'kim@x.com')
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/email', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ email: 'kim@x.com' }),
    }))
    expect(await screen.findByText('이메일을 저장했습니다')).toBeInTheDocument()
    expect(onAccountChanged).toHaveBeenCalled()
  })

  it('저장 뒤 입력 칸은 서버가 돌려준 이메일로 바뀐다', async () => {
    global.fetch.mockImplementation(() => json({ user: { ...TEACHER, email: 'kim@x.com' } }))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('이메일 주소'), '  KIM@x.com ')
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    await screen.findByText('이메일을 저장했습니다')
    expect(screen.getByLabelText('이메일 주소')).toHaveValue('kim@x.com')
  })

  it('이메일 칸은 현재 이메일로 채워져 있다', () => {
    render(<AdminSettings profile={{ ...TEACHER, email: 'kim@x.com' }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByLabelText('이메일 주소')).toHaveValue('kim@x.com')
  })

  it('네트워크 오류 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => Promise.reject(new Error('offline')))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'a')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('서버에 연결하지 못했습니다')).toBeInTheDocument()
  })
})
