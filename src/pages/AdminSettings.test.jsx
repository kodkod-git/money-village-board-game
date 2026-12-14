import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdminSettings from './AdminSettings'

const TEACHER = { id: 't1', username: 'kim', email: null, role: 'teacher', isSuper: false }
const MASTER = { id: 'm1', username: 'admin', email: null, role: 'master', isSuper: true }

// 비밀번호 변경 폼에도 '현재 비밀번호' 칸이 있어, 이메일 폼 안에서만 찾는다.
function emailForm() {
  return within(screen.getByRole('heading', { name: '이메일' }).closest('form'))
}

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

  it('새 이메일을 보내면 인증 메일 안내를 보여 주고 칸은 지금 주소로 돌아간다', async () => {
    const onAccountChanged = vi.fn()
    global.fetch.mockImplementation(() => json({ pendingEmail: 'new@x.com' }, 202))
    render(<AdminSettings profile={{ ...TEACHER, email: 'old@x.com' }} onLogout={vi.fn()} onAccountChanged={onAccountChanged} />)
    const input = screen.getByLabelText('이메일 주소')
    await userEvent.clear(input)
    await userEvent.type(input, 'new@x.com')
    await userEvent.type(emailForm().getByLabelText('현재 비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/email', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ email: 'new@x.com', currentPassword: 'password-1' }),
    }))
    expect(await screen.findByText('새 주소로 인증 메일을 보냈어요. 메일의 링크를 누르면 바뀌어요')).toBeInTheDocument()
    expect(input).toHaveValue('old@x.com')
    expect(onAccountChanged).not.toHaveBeenCalled()
  })

  it('빈 값으로 저장하면 이메일을 지우고 계정 정보를 새로 고친다', async () => {
    const onAccountChanged = vi.fn()
    global.fetch.mockImplementation(() => json({ user: { ...TEACHER, email: null } }))
    render(<AdminSettings profile={{ ...TEACHER, email: 'old@x.com' }} onLogout={vi.fn()} onAccountChanged={onAccountChanged} />)
    await userEvent.clear(screen.getByLabelText('이메일 주소'))
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(await screen.findByText('이메일을 지웠습니다')).toBeInTheDocument()
    expect(onAccountChanged).toHaveBeenCalled()
  })

  it('지금과 같은 주소이거나 빈 값이면 비밀번호 칸이 없다', async () => {
    render(<AdminSettings profile={{ ...TEACHER, email: 'old@x.com' }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(emailForm().queryByLabelText('현재 비밀번호')).toBeNull()
    await userEvent.clear(screen.getByLabelText('이메일 주소'))
    expect(emailForm().queryByLabelText('현재 비밀번호')).toBeNull()
  })

  it('비밀번호가 틀리면 서버 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => json({ error: '현재 비밀번호가 올바르지 않습니다', code: 'WRONG_PASSWORD' }, 400))
    render(<AdminSettings profile={{ ...TEACHER, email: 'old@x.com' }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    const input = screen.getByLabelText('이메일 주소')
    await userEvent.clear(input)
    await userEvent.type(input, 'new@x.com')
    await userEvent.type(emailForm().getByLabelText('현재 비밀번호'), 'wrong-pass')
    await userEvent.click(screen.getByRole('button', { name: '이메일 저장' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })

  it('미인증 이메일이면 미인증 표시와 인증 메일 보내기 버튼', async () => {
    global.fetch.mockImplementation(() => json({ pendingEmail: 'kim@x.com' }, 202))
    render(<AdminSettings profile={{ ...TEACHER, email: 'kim@x.com', emailVerified: false }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByText('미인증')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '인증 메일 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify/send', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText('메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('인증된 이메일이면 인증됨 표시, 보내기 버튼 없음', () => {
    render(<AdminSettings profile={{ ...TEACHER, email: 'kim@x.com', emailVerified: true }} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByText('인증됨')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '인증 메일 보내기' })).toBeNull()
  })

  it('이메일이 없으면 인증 표시가 없다', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.queryByText('미인증')).toBeNull()
    expect(screen.queryByText('인증됨')).toBeNull()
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

  it('내 정보·탈퇴 링크', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} onAccountChanged={vi.fn()} />)
    expect(screen.getByRole('link', { name: '내 정보·탈퇴' })).toHaveAttribute('href', '/account')
  })
})
