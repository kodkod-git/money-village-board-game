import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ForgotPasswordPage from './ForgotPasswordPage'

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(202, { message: 'x' }))
})

function renderPage() {
  return render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
}

describe('ForgotPasswordPage', () => {
  it('이메일을 보내면 결과와 관계없이 같은 안내를 보여 준다', async () => {
    renderPage()
    await userEvent.type(screen.getByLabelText('이메일'), '  kim@x.com ')
    await userEvent.click(screen.getByRole('button', { name: '재설정 메일 받기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/password-reset/request', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email: 'kim@x.com' }),
    }))
    expect(await screen.findByText('가입된 인증 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('서버가 400이면 그 문구를 보여 준다', async () => {
    global.fetch.mockImplementation(() => reply(400, { error: '이메일 형식이 올바르지 않습니다' }))
    renderPage()
    await userEvent.type(screen.getByLabelText('이메일'), 'bad@x')
    await userEvent.click(screen.getByRole('button', { name: '재설정 메일 받기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('이메일 형식이 올바르지 않습니다')
  })

  it('아이디 계정 안내와 로그인 링크가 있다', () => {
    renderPage()
    expect(screen.getByText('아이디로만 로그인하는 계정은 관리자에게 문의해 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '로그인으로 돌아가기' })).toHaveAttribute('href', '/login')
  })
})
