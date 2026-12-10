import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdminLogin from './AdminLogin'

beforeEach(() => {
  global.fetch = vi.fn()
})

describe('AdminLogin', () => {
  it('기본으로 로그인하기 버튼을 보여준다', () => {
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    expect(screen.getByRole('button', { name: '로그인하기' })).toBeInTheDocument()
  })

  it('회원가입 탭이 없다 (계정은 마스터가 만든다)', () => {
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    expect(screen.queryByText('회원가입')).not.toBeInTheDocument()
    expect(screen.getByText('계정은 마스터 관리자에게 요청해주세요')).toBeInTheDocument()
  })

  it('로그인 성공 시 onLogin을 토큰/프로필과 함께 호출한다', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ token: 't1', username: 'admin', isSuper: true }),
    })
    const onLogin = vi.fn()
    render(<MemoryRouter><AdminLogin onLogin={onLogin} /></MemoryRouter>)
    await userEvent.type(screen.getByPlaceholderText('아이디'), 'admin')
    await userEvent.type(screen.getByPlaceholderText('비밀번호'), '0000')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))

    expect(global.fetch).toHaveBeenCalledWith('/api/admin/login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: '0000' }),
    }))
    expect(onLogin).toHaveBeenCalledWith('t1', { username: 'admin', isSuper: true })
  })

  it('로그인 실패 시 에러 메시지를 보여준다', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: '아이디 또는 비밀번호가 올바르지 않습니다' }),
    })
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    await userEvent.type(screen.getByPlaceholderText('아이디'), 'admin')
    await userEvent.type(screen.getByPlaceholderText('비밀번호'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))

    expect(await screen.findByText('아이디 또는 비밀번호가 올바르지 않습니다')).toBeInTheDocument()
  })

  it('429 응답의 안내 문구를 보여준다', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 429,
      json: () => Promise.resolve({ error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요' }),
    })
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    await userEvent.type(screen.getByPlaceholderText('아이디'), 'admin')
    await userEvent.type(screen.getByPlaceholderText('비밀번호'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByText('로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요')).toBeInTheDocument()
  })

  it('네트워크 오류면 연결 실패 문구를 보여주고 버튼이 다시 켜진다', async () => {
    global.fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    await userEvent.type(screen.getByPlaceholderText('아이디'), 'admin')
    await userEvent.type(screen.getByPlaceholderText('비밀번호'), 'pw')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByText('서버에 연결하지 못했습니다')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '로그인하기' })).toBeEnabled()
  })

  it('요청이 끝나기 전에는 로그인 버튼이 비활성화된다', async () => {
    let resolveFetch
    global.fetch.mockReturnValue(new Promise(resolve => { resolveFetch = resolve }))
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    await userEvent.type(screen.getByPlaceholderText('아이디'), 'admin')
    await userEvent.type(screen.getByPlaceholderText('비밀번호'), 'pw')
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(screen.getByRole('button', { name: '로그인하기' })).toBeDisabled()
    resolveFetch({ ok: false, json: () => Promise.resolve({ error: '실패' }) })
    expect(await screen.findByText('실패')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '로그인하기' })).toBeEnabled()
  })
})

describe('AdminLogin 레이아웃', () => {
  it('참가자 온보딩 화면(팀코드·이름 입력)과 같은 폰 프레임 모드를 쓴다', () => {
    const { unmount } = render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    expect(document.body).toHaveClass('onboarding-mode')
    unmount()
    expect(document.body).not.toHaveClass('onboarding-mode')
  })

  it('아이디·비밀번호 입력칸에 이름표가 붙어 있다', () => {
    render(<MemoryRouter><AdminLogin onLogin={vi.fn()} /></MemoryRouter>)
    expect(screen.getByLabelText('아이디')).toBeInTheDocument()
    expect(screen.getByLabelText('비밀번호')).toBeInTheDocument()
  })
})
