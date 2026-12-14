import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AccountPage from './AccountPage'
import { TestAuthProvider } from '../auth/AuthProvider'

function reply(status, body = {}) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

const USER = {
  id: 'u', username: null, email: 'kim@x.com', displayName: '김', role: 'member', emailVerified: true,
  selfSignup: true, signupRole: 'parent', affiliation: '학원', marketingAgreed: false, needsVerification: false, needsConsent: false,
}

function renderPage({ refresh = vi.fn() } = {}) {
  render(
    <TestAuthProvider user={USER} refresh={refresh}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/" element={<p>홈 도착</p>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
  return { refresh }
}

function section(name) {
  return within(screen.getByRole('heading', { name }).closest('section, form'))
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(200, { user: USER }))
})

describe('AccountPage', () => {
  it('내 정보 수정은 PUT /api/auth/me/profile', async () => {
    const { refresh } = renderPage()
    const profile = section('내 정보')
    await userEvent.clear(profile.getByLabelText('표시 이름'))
    await userEvent.type(profile.getByLabelText('표시 이름'), '이')
    await userEvent.click(profile.getByRole('button', { name: '저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/profile', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ displayName: '이', signupRole: 'parent', affiliation: '학원' }),
    }))
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('소식 수신 토글은 PUT /api/auth/me/marketing', async () => {
    renderPage()
    await userEvent.click(screen.getByLabelText('소식·마케팅 수신 동의'))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/marketing', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ agreed: true }),
    }))
  })

  it('비밀번호 변경과 이메일 폼이 있다', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '이메일' })).toBeInTheDocument()
  })

  it('탈퇴는 비밀번호를 받아 보내고, 성공하면 홈으로 간다', async () => {
    global.fetch.mockImplementation(() => reply(204))
    const { refresh } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    expect(screen.getByText('탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요')).toBeInTheDocument()
    const withdraw = section('회원 탈퇴')
    await userEvent.type(withdraw.getByLabelText('현재 비밀번호'), 'password-1')
    await userEvent.click(withdraw.getByRole('button', { name: '탈퇴하기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/withdraw', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ currentPassword: 'password-1' }),
    }))
    expect(await screen.findByText('홈 도착')).toBeInTheDocument()
    expect(refresh).toHaveBeenCalled()
  })

  it('탈퇴 실패면 서버 문구', async () => {
    global.fetch.mockImplementation(() => reply(400, { error: '현재 비밀번호가 올바르지 않습니다' }))
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    const withdraw = section('회원 탈퇴')
    await userEvent.type(withdraw.getByLabelText('현재 비밀번호'), 'nope')
    await userEvent.click(withdraw.getByRole('button', { name: '탈퇴하기' }))
    expect(await screen.findByText('현재 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })
})
