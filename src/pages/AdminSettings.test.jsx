import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdminSettings from './AdminSettings'

const TEACHER = { id: 't1', username: 'kim', email: null, role: 'teacher', isSuper: false }
const MASTER = { id: 'm1', username: 'admin', email: null, role: 'master', isSuper: true }

function renderSettings(profile, onLogout = vi.fn()) {
  render(<MemoryRouter><AdminSettings profile={profile} onLogout={onLogout} /></MemoryRouter>)
  return { onLogout }
}

beforeEach(() => {
  global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ users: [] }) }))
})

describe('AdminSettings', () => {
  it('교사에게는 회원 관리가 보이지 않는다', () => {
    renderSettings(TEACHER)
    expect(screen.getByText('로그아웃할 수 있습니다')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '회원 관리' })).not.toBeInTheDocument()
  })

  it('마스터에게는 회원 관리가 보인다', async () => {
    renderSettings(MASTER)
    expect(await screen.findByRole('heading', { name: '회원 관리' })).toBeInTheDocument()
  })

  it('비밀번호 변경과 이메일은 없고, 내 계정 링크가 있다', () => {
    renderSettings(TEACHER)
    expect(screen.queryByRole('heading', { name: '비밀번호 변경' })).toBeNull()
    expect(screen.queryByRole('heading', { name: '이메일' })).toBeNull()
    expect(screen.getByRole('link', { name: '내 계정' })).toHaveAttribute('href', '/account')
  })

  it('로그아웃', async () => {
    const { onLogout } = renderSettings(TEACHER)
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(onLogout).toHaveBeenCalled()
  })
})
