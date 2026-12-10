import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import AdminSettings from './AdminSettings'
import { setAdminSession, clearAdminSession } from '../utils/adminAuth'

const TEACHER = { username: 'kim', isSuper: false }
const MASTER = { username: 'admin', isSuper: true }

beforeEach(() => {
  setAdminSession('tok', TEACHER)
  global.fetch = vi.fn()
})
afterEach(() => clearAdminSession())

describe('AdminSettings', () => {
  it('교사에게는 계정 만들기 폼이 보이지 않는다', () => {
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '계정 만들기' })).not.toBeInTheDocument()
  })

  it('마스터에게는 계정 만들기 폼이 보인다', () => {
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '계정 만들기' })).toBeInTheDocument()
  })

  it('비밀번호 변경을 토큰과 함께 요청하고 완료 문구를 보여준다', async () => {
    global.fetch.mockResolvedValue({ ok: true, status: 204, json: () => Promise.resolve(null) })
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'old-password')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))

    expect(global.fetch).toHaveBeenCalledWith('/api/admin/me/password', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ currentPassword: 'old-password', newPassword: 'new-password-1' }),
      headers: expect.objectContaining({ Authorization: 'Bearer tok' }),
    }))
    expect(await screen.findByText('비밀번호를 바꿨습니다')).toBeInTheDocument()
  })

  it('서버 오류 메시지를 보여준다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401, json: () => Promise.resolve({ error: '현재 비밀번호가 올바르지 않습니다' }) })
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'wrong')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })

  it('마스터가 계정을 만들면 완료 문구를 보여주고 입력을 비운다', async () => {
    setAdminSession('tok', MASTER)
    global.fetch.mockResolvedValue({ ok: true, status: 201, json: () => Promise.resolve({ id: 'n1', username: 'lee' }) })
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('새 계정 아이디'), 'lee')
    await userEvent.type(screen.getByLabelText('초기 비밀번호'), 'password-123')
    await userEvent.click(screen.getByRole('button', { name: '계정 만들기' }))

    expect(global.fetch).toHaveBeenCalledWith('/api/admin/accounts', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'lee', password: 'password-123' }),
    }))
    expect(await screen.findByText('lee 계정을 만들었습니다')).toBeInTheDocument()
    expect(screen.getByLabelText('새 계정 아이디')).toHaveValue('')
  })

  it('계정 만들기 비밀번호 입력칸은 autocomplete가 new-password다', () => {
    render(<AdminSettings profile={MASTER} onLogout={vi.fn()} />)
    expect(screen.getByLabelText('초기 비밀번호')).toHaveAttribute('autocomplete', 'new-password')
  })

  it('429 응답의 안내 문구를 보여준다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 429, json: () => Promise.resolve({ error: '시도가 너무 많습니다. 잠시 후 다시 시도해주세요' }) })
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'old-password')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('시도가 너무 많습니다. 잠시 후 다시 시도해주세요')).toBeInTheDocument()
  })

  it('네트워크 오류면 연결 실패 문구를 보여준다', async () => {
    global.fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<AdminSettings profile={TEACHER} onLogout={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('현재 비밀번호'), 'old-password')
    await userEvent.type(screen.getByLabelText('새 비밀번호'), 'new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('서버에 연결하지 못했습니다')).toBeInTheDocument()
  })
})
