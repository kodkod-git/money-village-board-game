import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import VerifyEmailPage from './VerifyEmailPage'
import { TestAuthProvider } from '../auth/AuthProvider'

const TEACHER = { id: 't1', username: 'kim', email: 'kim@x.com', displayName: null, role: 'teacher', emailVerified: false }

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function Search() {
  return <p data-testid="search">{useLocation().search}</p>
}

function renderAt(url, { user = null, refresh = vi.fn() } = {}) {
  return render(
    <TestAuthProvider user={user} refresh={refresh}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/verify-email" element={<><VerifyEmailPage /><Search /></>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(200, { email: 'kim@x.com' }))
})

describe('VerifyEmailPage', () => {
  it('토큰을 주소창에서 지우고 보내서, 성공하면 안내하고 사용자 정보를 새로 고친다', async () => {
    const refresh = vi.fn()
    renderAt('/verify-email?token=tok', { user: TEACHER, refresh })
    expect(await screen.findByRole('heading', { name: '이메일을 인증했어요' })).toBeInTheDocument()
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ token: 'tok' }),
    }))
    expect(refresh).toHaveBeenCalled()
  })

  it('가입 계정의 첫 인증이면 다시 로그인하라고 알려 준다', async () => {
    global.fetch.mockImplementation(() => reply(200, { email: 'kim@x.com', signupCompleted: true }))
    renderAt('/verify-email?token=tok')
    expect(await screen.findByRole('heading', { name: '가입이 끝났어요' })).toBeInTheDocument()
    expect(screen.getByText('다시 로그인해 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute('href', '/login')
  })

  it('만료면 안내하고, 로그인 상태면 다시 보내기 버튼', async () => {
    global.fetch.mockImplementation(url => (url === '/api/auth/email/verify'
      ? reply(400, { code: 'INVALID_TOKEN' })
      : reply(202, { pendingEmail: 'kim@x.com' })))
    renderAt('/verify-email?token=tok', { user: TEACHER })
    expect(await screen.findByRole('heading', { name: '링크가 만료되었어요' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '인증 메일 다시 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify/send', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText('메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('로그인하지 않았으면 다시 보내기 버튼이 없다', async () => {
    global.fetch.mockImplementation(() => reply(400, { code: 'INVALID_TOKEN' }))
    renderAt('/verify-email?token=tok')
    await screen.findByRole('heading', { name: '링크가 만료되었어요' })
    expect(screen.queryByRole('button', { name: '인증 메일 다시 보내기' })).toBeNull()
  })

  it.each([429, 500, 503, 0])('일시 오류(%s)는 만료가 아니라 다시 시도 안내', async status => {
    // 0은 네트워크 오류(fetch 자체가 실패)
    global.fetch.mockImplementation(() => (status === 0 ? Promise.reject(new Error('offline')) : reply(status, {})))
    renderAt('/verify-email?token=tok')
    expect(await screen.findByRole('heading', { name: '잠시 후 다시 시도해 주세요' })).toBeInTheDocument()
  })

  it('409면 다른 계정이 쓰는 주소라고 알려 준다', async () => {
    global.fetch.mockImplementation(() => reply(409, { code: 'EMAIL_TAKEN' }))
    renderAt('/verify-email?token=tok')
    expect(await screen.findByRole('heading', { name: '이미 다른 계정이 쓰는 주소예요' })).toBeInTheDocument()
  })

  it('토큰이 없으면 요청하지 않고 안내만 한다', () => {
    renderAt('/verify-email')
    expect(screen.getByRole('heading', { name: '링크가 올바르지 않아요' })).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
