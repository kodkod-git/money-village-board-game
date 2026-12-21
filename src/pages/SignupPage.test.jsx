import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import SignupPage from './SignupPage'
import { TestAuthProvider } from '../auth/AuthProvider'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

function mockApi({ enabled = true, signup = () => reply(202, { message: '메일함을 확인해 주세요' }) } = {}) {
  global.fetch = vi.fn((url, init) => {
    if (url === '/api/auth/config') return reply(200, { signupEnabled: enabled })
    if (url === '/api/auth/signup') return signup(JSON.parse(init.body))
    return reply(404, {})
  })
}

function renderPage({ user = null } = {}) {
  return render(<TestAuthProvider user={user}><MemoryRouter><SignupPage /></MemoryRouter></TestAuthProvider>)
}

async function fillAll() {
  await userEvent.click(screen.getByLabelText('만 14세 이상입니다'))
  await userEvent.click(screen.getByLabelText('전체 동의'))
  await userEvent.type(screen.getByLabelText('이메일'), 'kim@x.com')
  await userEvent.type(screen.getByLabelText('비밀번호'), 'password-1')
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'password-1')
  await userEvent.type(screen.getByLabelText('표시 이름'), '김')
}

beforeEach(() => mockApi())

describe('SignupPage', () => {
  it('가입이 닫혀 있으면 미리보기 안내가 뜨고, 입력은 되지만 보낼 수 없다', async () => {
    mockApi({ enabled: false })
    renderPage()
    expect(await screen.findByText('미리보기 화면이에요. 회원가입은 아직 열리지 않았어요.')).toBeInTheDocument()
    await fillAll()
    expect(screen.getByLabelText('이메일')).toHaveValue('kim@x.com')
    const submit = screen.getByRole('button', { name: '준비 중' })
    expect(submit).toBeDisabled()
    fireEvent.submit(submit.closest('form'))
    expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/signup', expect.anything())
  })

  it('이미 로그인되어 있으면 가입 폼 대신 안내와 내 계정 링크', async () => {
    renderPage({ user: { id: 'u', email: 'kim@x.com', role: 'member' } })
    expect(await screen.findByText('이미 로그인되어 있어요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '내 계정으로' })).toHaveAttribute('href', '/account')
    expect(screen.queryByLabelText('이메일')).toBeNull()
  })

  it('구역 순서는 나이 확인 → 정보 입력 → 동의', async () => {
    renderPage()
    await screen.findByLabelText('만 14세 이상입니다')
    const legends = screen.getAllByRole('group').map(g => g.querySelector('legend').textContent)
    expect(legends).toEqual(['나이 확인', '정보 입력', '동의'])
  })

  it('만 14세 미만이면 가입 대신 안내', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: '만 14세 미만이에요' }))
    expect(screen.getByText('보호자와 함께 학원으로 문의해 주세요', { exact: false })).toBeInTheDocument()
    expect(screen.queryByLabelText('이메일')).toBeNull()
  })

  it('필수 동의가 없으면 가입하기가 비활성', async () => {
    renderPage()
    await screen.findByLabelText('만 14세 이상입니다')
    await userEvent.type(screen.getByLabelText('이메일'), 'kim@x.com')
    expect(screen.getByRole('button', { name: '가입하기' })).toBeDisabled()
  })

  it('전체 동의는 필수·선택을 모두 켠다', async () => {
    renderPage()
    await userEvent.click(await screen.findByLabelText('전체 동의'))
    for (const label of ['[필수] 이용약관', '[필수] 개인정보 수집·이용', '[선택] 소식·마케팅 수신']) {
      expect(screen.getByLabelText(label)).toBeChecked()
    }
  })

  it('보기 링크는 약관 화면을 새 탭으로 연다', async () => {
    renderPage()
    await screen.findByLabelText('전체 동의')
    const links = screen.getAllByRole('link', { name: '보기' })
    expect(links.map(a => a.getAttribute('href'))).toEqual(['/terms', '/privacy'])
    expect(links[0]).toHaveAttribute('target', '_blank')
  })

  it('비밀번호 확인이 다르면 보내지 않는다', async () => {
    renderPage()
    await screen.findByLabelText('전체 동의')
    await fillAll()
    await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'x')
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(screen.getByText('비밀번호 확인이 달라요')).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/signup', expect.anything())
  })

  it('가입하면 동의·버전·숨은 칸을 함께 보내고 메일 확인 화면을 보여 준다', async () => {
    renderPage()
    await screen.findByLabelText('전체 동의')
    await fillAll()
    await userEvent.selectOptions(screen.getByLabelText('역할 (선택)'), 'teacher')
    expect(screen.getByText('교사 권한은 학원 확인 후 부여돼요')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByRole('heading', { name: '메일함을 확인해 주세요' })).toBeInTheDocument()
    expect(screen.getByText('kim@x.com', { exact: false })).toBeInTheDocument()
    const body = JSON.parse(global.fetch.mock.calls.find(([url]) => url === '/api/auth/signup')[1].body)
    expect(body).toEqual({
      email: 'kim@x.com', password: 'password-1', displayName: '김', signupRole: 'teacher', affiliation: '',
      consents: { age14: true, terms: true, privacy: true, marketing: true },
      versions: LEGAL_VERSIONS, website: '',
    })
  })

  it('약관 버전이 바뀌었으면 새로고침 안내', async () => {
    mockApi({ signup: () => reply(400, { code: 'CONSENT_OUTDATED', error: '약관이 바뀌었어요. 새로고침해 주세요' }) })
    renderPage()
    await screen.findByLabelText('전체 동의')
    await fillAll()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(await screen.findByText('약관이 바뀌었어요. 새로고침해 주세요')).toBeInTheDocument()
  })
})
