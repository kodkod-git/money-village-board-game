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

function renderPage({ refresh = vi.fn(), setUser = vi.fn(), clearUser = vi.fn(), user = USER } = {}) {
  render(
    <TestAuthProvider user={user} refresh={refresh} setUser={setUser} clearUser={clearUser}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/" element={<p>홈 도착</p>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
  return { refresh, setUser, clearUser }
}

function section(name) {
  return within(screen.getByRole('heading', { name }).closest('section, form'))
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(200, { user: USER }))
})

describe('AccountPage', () => {
  it('내 정보 수정은 PUT /api/auth/me/profile', async () => {
    global.fetch.mockImplementation(() => reply(200, { user: { ...USER, displayName: '이' } }))
    const { refresh, setUser } = renderPage()
    const profile = section('내 정보')
    await userEvent.clear(profile.getByLabelText('표시 이름'))
    await userEvent.type(profile.getByLabelText('표시 이름'), '이')
    await userEvent.click(profile.getByRole('button', { name: '저장' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/profile', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ displayName: '이', signupRole: 'parent', affiliation: '학원' }),
    }))
    await vi.waitFor(() => expect(setUser).toHaveBeenCalledWith({ ...USER, displayName: '이' }))
    expect(refresh).not.toHaveBeenCalled()
  })

  it('역할 선택은 가입 회원에게만 보인다', () => {
    renderPage({ user: { ...USER, selfSignup: false } })
    expect(section('내 정보').queryByLabelText('역할')).toBeNull()
  })

  it('소식 수신 토글은 PUT /api/auth/me/marketing', async () => {
    const { setUser } = renderPage()
    await userEvent.click(screen.getByLabelText('소식·마케팅 수신 동의'))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/marketing', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ agreed: true }),
    }))
    await vi.waitFor(() => expect(setUser).toHaveBeenCalledWith(USER))
  })

  it('비밀번호 변경과 이메일 폼이 있다', () => {
    renderPage()
    expect(document.body.classList.contains('home-mode')).toBe(true)
    expect(screen.getByRole('heading', { name: '비밀번호 변경' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '이메일' })).toBeInTheDocument()
  })

  it('관리자 화면 링크는 교사 이상에게만 보인다', () => {
    renderPage()
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('link', { name: '관리자 화면' })).toBeNull()
  })

  it('교사에게는 관리자 화면 링크가 보인다', () => {
    renderPage({ user: { ...USER, role: 'teacher' } })
    expect(screen.getByRole('link', { name: '관리자 화면' })).toHaveAttribute('href', '/admin')
  })

  it('탈퇴는 비밀번호를 받아 보내고, 성공하면 홈으로 간다', async () => {
    global.fetch.mockImplementation(() => reply(204))
    const { refresh, clearUser } = renderPage()
    await userEvent.click(screen.getByRole('button', { name: '회원 탈퇴' }))
    expect(screen.getByText('탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요')).toBeInTheDocument()
    const withdraw = section('회원 탈퇴')
    await userEvent.type(withdraw.getByLabelText('현재 비밀번호'), 'password-1')
    await userEvent.click(withdraw.getByRole('button', { name: '탈퇴하기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/withdraw', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ currentPassword: 'password-1' }),
    }))
    expect(await screen.findByText('홈 도착')).toBeInTheDocument()
    expect(clearUser).toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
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
