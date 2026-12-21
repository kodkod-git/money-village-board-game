import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import AdminDashboard from './AdminDashboard'
import { TestAuthProvider } from '../auth/AuthProvider'
import { SocketProvider } from '../contexts/SocketContext'

vi.mock('socket.io-client', () => {
  const socket = { on: vi.fn(), off: vi.fn(), emit: vi.fn(), connected: true, id: 's1' }
  return { io: vi.fn(() => socket) }
})

const MASTER = { id: 'm1', username: 'admin', email: null, displayName: null, role: 'master' }
const TEACHER = { id: 't1', username: 'kim', email: null, displayName: null, role: 'teacher' }

function renderDashboard(user = MASTER, extra = {}) {
  return render(
    <TestAuthProvider user={user} {...extra}>
      <SocketProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/account" element={<p>내 계정 도착</p>} />
          </Routes>
        </MemoryRouter>
      </SocketProvider>
    </TestAuthProvider>
  )
}

beforeEach(() => {
  global.fetch = vi.fn(url => {
    if (url === '/api/admin/classes') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 'class-1', name: '3학년 2반' }]) })
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
  })
})

afterEach(() => {
  document.body.classList.remove('admin-mode')
})

describe('AdminDashboard', () => {
  it('약관 동의가 필요한 가입 교사는 대시보드 대신 동의 화면을 본다', () => {
    renderDashboard({ ...TEACHER, selfSignup: true, needsConsent: true })
    expect(screen.getByRole('heading', { name: '약관이 바뀌었어요' })).toBeInTheDocument()
    expect(document.body.classList.contains('admin-mode')).toBe(false)
  })

  it('이메일 인증이 필요한 가입 교사는 인증 안내를 본다', () => {
    renderDashboard({ ...TEACHER, selfSignup: true, needsVerification: true })
    expect(screen.getByRole('heading', { name: '이메일 인증이 필요해요' })).toBeInTheDocument()
  })

  it('로그인 상태가 아니면 admin-mode 바디 클래스가 없다', () => {
    const { unmount } = renderDashboard(null)
    expect(document.body.classList.contains('admin-mode')).toBe(false)
    unmount()
    expect(document.body.classList.contains('admin-mode')).toBe(false)
  })

  it('로그인 상태면 admin-mode 바디 클래스를 추가하고, 언마운트 시 제거한다', async () => {
    const { unmount } = renderDashboard()
    await screen.findByText('3학년 2반')
    expect(document.body.classList.contains('admin-mode')).toBe(true)
    unmount()
    expect(document.body.classList.contains('admin-mode')).toBe(false)
  })

  it('로그인 상태면 수업 목록 화면을 보여준다', async () => {
    renderDashboard()
    expect(await screen.findByText('3학년 2반')).toBeInTheDocument()
  })

  it('수업을 선택하면 해당 수업의 대시보드로 전환한다', async () => {
    renderDashboard()
    await userEvent.click(await screen.findByText('3학년 2반'))
    expect(await screen.findByPlaceholderText('이름 또는 팀 검색...')).toBeInTheDocument()
  })

  it('마스터 관리자에게는 테스트 분석 메뉴가 보이고 누르면 해당 화면으로 전환한다', async () => {
    renderDashboard()
    await screen.findByText('3학년 2반')
    await userEvent.click(screen.getByRole('button', { name: '테스트 분석' }))
    expect(await screen.findByRole('heading', { name: '테스트 분석' })).toBeInTheDocument()
  })

  it('마스터 관리자에게는 게임 분석 메뉴가 보이고 누르면 해당 화면으로 전환한다', async () => {
    renderDashboard()
    await screen.findByText('3학년 2반')
    await userEvent.click(screen.getByRole('button', { name: '게임 분석' }))
    expect(await screen.findByRole('heading', { name: '게임 분석' })).toBeInTheDocument()
  })

  it('일반 관리자에게는 테스트 분석 메뉴가 보이지 않는다', async () => {
    renderDashboard(TEACHER)
    await screen.findByText('3학년 2반')
    expect(screen.queryByRole('button', { name: '테스트 분석' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '게임 분석' })).not.toBeInTheDocument()
  })

  it('로그아웃하면 logout을 호출한다', async () => {
    const logout = vi.fn()
    renderDashboard(MASTER, { logout })
    await screen.findByText('3학년 2반')
    await userEvent.click(screen.getByRole('button', { name: '설정' }))
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(logout).toHaveBeenCalled()
  })

  it('비로그인이면 /login?next=/admin으로 보낸다', async () => {
    render(
      <TestAuthProvider user={null}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/login" element={<p>로그인 화면</p>} />
          </Routes>
        </MemoryRouter>
      </TestAuthProvider>
    )
    expect(await screen.findByText('로그인 화면')).toBeInTheDocument()
  })

  it('member는 교사 권한 안내를 본다', () => {
    renderDashboard({ id: 'p1', username: 'parent', email: null, displayName: null, role: 'member' })
    expect(screen.getByText('교사 권한이 필요합니다')).toBeInTheDocument()
  })

  it('로딩 중에는 아무것도 그리지 않는다', () => {
    const { container } = renderDashboard(null, { loading: true })
    expect(container).toBeEmptyDOMElement()
  })

  it('이메일이 미인증이면 인증 안내를 보여 주고, 내 계정으로 이동할 수 있다', async () => {
    renderDashboard(TEACHER)
    expect(await screen.findByText('이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '내 계정으로' }))
    expect(await screen.findByText('내 계정 도착')).toBeInTheDocument()
  })

  it('이메일이 인증됐으면 안내가 없다', async () => {
    renderDashboard({ ...TEACHER, email: 'kim@x.com', emailVerified: true })
    await screen.findByText('3학년 2반')
    expect(screen.queryByText('이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요')).toBeNull()
  })
})
