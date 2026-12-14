import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import PendingAccount from './PendingAccount'
import { TestAuthProvider } from './AuthProvider'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

function reply(status, body = {}) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

const USER = { id: 'u', email: 'kim@x.com', role: 'member', selfSignup: true }

function renderPending(reason, { refresh = vi.fn(), logout = vi.fn() } = {}) {
  render(
    <TestAuthProvider user={USER} refresh={refresh} logout={logout}>
      <MemoryRouter><PendingAccount reason={reason} /></MemoryRouter>
    </TestAuthProvider>
  )
  return { refresh, logout }
}

beforeEach(() => {
  global.fetch = vi.fn(() => reply(202, { pendingEmail: 'kim@x.com' }))
})

describe('PendingAccount verify', () => {
  it('받은 주소와 다시 보내기', async () => {
    renderPending('verify')
    expect(screen.getByText('kim@x.com', { exact: false })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '인증 메일 다시 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/email/verify/send', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText('메일을 보냈어요. 메일함을 확인해 주세요')).toBeInTheDocument()
  })

  it('주소 바로잡기는 PUT /api/auth/me/email로 보낸다', async () => {
    global.fetch.mockImplementation(() => reply(202, { pendingEmail: 'fixed@x.com' }))
    renderPending('verify')
    await userEvent.click(screen.getByRole('button', { name: '주소 바로잡기' }))
    await userEvent.type(screen.getByLabelText('새 이메일'), 'fixed@x.com')
    await userEvent.click(screen.getByRole('button', { name: '이 주소로 보내기' }))
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/me/email', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ email: 'fixed@x.com' }),
    }))
    expect(await screen.findByText('fixed@x.com(으)로 인증 메일을 보냈어요', { exact: false })).toBeInTheDocument()
  })

  it('로그아웃', async () => {
    const { logout } = renderPending('verify')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(logout).toHaveBeenCalled()
  })
})

describe('PendingAccount consent', () => {
  it('두 항목에 동의해야 보내고, 성공하면 새로 고친다', async () => {
    global.fetch.mockImplementation(() => reply(204))
    const { refresh } = renderPending('consent')
    const submit = screen.getByRole('button', { name: '동의하고 계속' })
    expect(submit).toBeDisabled()
    await userEvent.click(screen.getByLabelText('[필수] 이용약관'))
    await userEvent.click(screen.getByLabelText('[필수] 개인정보 수집·이용'))
    await userEvent.click(submit)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/consents', expect.objectContaining({
      body: JSON.stringify({ terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy }),
    }))
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})
