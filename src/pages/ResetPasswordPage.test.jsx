import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ResetPasswordPage from './ResetPasswordPage'

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function Search() {
  return <p data-testid="search">{useLocation().search}</p>
}

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/reset-password" element={<><ResetPasswordPage /><Search /></>} />
      </Routes>
    </MemoryRouter>
  )
}

async function fill(a, b) {
  await userEvent.type(screen.getByLabelText('새 비밀번호'), a)
  await userEvent.type(screen.getByLabelText('새 비밀번호 확인'), b)
  await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(204, null))
})

describe('ResetPasswordPage', () => {
  it('주소창에서 토큰을 지운다', () => {
    renderAt('/reset-password?token=tok')
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/)
  })

  it('두 비밀번호가 다르면 보내지 않는다', async () => {
    renderAt('/reset-password?token=tok')
    await fill('new-password-1', 'new-password-2')
    expect(screen.getByRole('alert')).toHaveTextContent('두 비밀번호가 달라요')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('8자 미만이면 보내지 않는다', async () => {
    renderAt('/reset-password?token=tok')
    await fill('short', 'short')
    expect(screen.getByRole('alert')).toHaveTextContent('비밀번호는 8자 이상이어야 해요')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('성공하면 완료 안내와 로그인 링크', async () => {
    renderAt('/reset-password?token=tok')
    await fill('new-password-1', 'new-password-1')
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/password-reset/confirm', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ token: 'tok', newPassword: 'new-password-1' }),
    }))
    expect(await screen.findByRole('heading', { name: '비밀번호를 바꿨어요' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute('href', '/login')
  })

  it('INVALID_TOKEN이면 만료 안내와 다시 받기 링크', async () => {
    global.fetch.mockImplementation(() => reply(400, { code: 'INVALID_TOKEN', error: 'x' }))
    renderAt('/reset-password?token=tok')
    await fill('new-password-1', 'new-password-1')
    expect(await screen.findByRole('heading', { name: '링크가 만료되었어요' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '재설정 메일 다시 받기' })).toHaveAttribute('href', '/forgot-password')
  })

  it('토큰이 없으면 처음부터 만료 안내', () => {
    renderAt('/reset-password')
    expect(screen.getByRole('heading', { name: '링크가 만료되었어요' })).toBeInTheDocument()
  })
})
