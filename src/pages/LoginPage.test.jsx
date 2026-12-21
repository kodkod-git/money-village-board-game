import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import LoginPage, { safeNextPath } from './LoginPage'
import { TestAuthProvider } from '../auth/AuthProvider'

function renderAt(url, login) {
  return render(
    <TestAuthProvider login={login}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<p>관리자 도착</p>} />
          <Route path="/" element={<p>홈 도착</p>} />
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
}

describe('safeNextPath', () => {
  it.each([
    ['/admin', '/admin'],
    ['/result/1?x=2', '/result/1?x=2'],
    [null, '/'],
    ['https://evil.com', '/'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
    ['/\t/evil.com', '/'],
    ['/\n/evil.com', '/'],
    ['/a\\b', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected)
  })
})

describe('LoginPage', () => {
  it('로그인하면 next 경로로 이동한다', async () => {
    const login = vi.fn().mockResolvedValue({ ok: true, user: {} })
    renderAt('/login?next=%2Fadmin', login)
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password-1')
    await userEvent.click(screen.getByLabelText('로그인 상태 유지'))
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(login).toHaveBeenCalledWith({ login: 'kim', password: 'password-1', remember: true })
    expect(await screen.findByText('관리자 도착')).toBeInTheDocument()
  })

  it('외부 next는 무시하고 홈으로 간다', async () => {
    renderAt('/login?next=https%3A%2F%2Fevil.com', vi.fn().mockResolvedValue({ ok: true, user: {} }))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password-1')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByText('홈 도착')).toBeInTheDocument()
  })

  it('실패하면 문구를 보여 주고 머무른다', async () => {
    renderAt('/login', vi.fn().mockResolvedValue({ ok: false, error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요' }))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'x')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByText('로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요')).toBeInTheDocument()
  })

  it('요청 중에는 버튼을 막는다', async () => {
    let resolve
    renderAt('/login', vi.fn(() => new Promise(r => { resolve = r })))
    await userEvent.type(screen.getByLabelText('아이디 또는 이메일'), 'kim')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'x')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(screen.getByRole('button', { name: '로그인하기' })).toBeDisabled()
    resolve({ ok: false, error: 'x' })
  })

  it('게임 프레임을 쓰지 않고 뒤로 버튼이 없다', () => {
    renderAt('/login', vi.fn())
    expect(document.body).toHaveClass('home-mode')
    expect(document.body).not.toHaveClass('onboarding-mode')
    expect(screen.queryByRole('button', { name: '뒤로 가기' })).toBeNull()
  })
})

describe('LoginPage 비밀번호 찾기', () => {
  it('비밀번호를 잊었어요 링크가 /forgot-password로 간다', () => {
    renderAt('/login')
    expect(screen.getByRole('link', { name: '비밀번호를 잊었어요' })).toHaveAttribute('href', '/forgot-password')
  })
})

describe('LoginPage 가입 링크', () => {
  it('가입이 열려 있으면 회원가입 링크, 약관 링크', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ signupEnabled: true }) }))
    renderAt('/login')
    expect(await screen.findByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/signup')
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms')
    expect(screen.queryByText('계정은 마스터 관리자에게 요청해주세요')).toBeNull()
  })

  it('가입이 닫혀 있으면 회원가입 링크 없이 계정 안내만 보인다', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ signupEnabled: false }) }))
    renderAt('/login')
    expect(await screen.findByText('계정은 마스터 관리자에게 요청해주세요')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull()
  })

  it('가입 여부를 확인하는 동안에는 회원가입 링크도 안내도 없다', () => {
    global.fetch = vi.fn(() => new Promise(() => {}))
    renderAt('/login')
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull()
    expect(screen.queryByText('계정은 마스터 관리자에게 요청해주세요')).toBeNull()
  })
})
