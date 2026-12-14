import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import App from './App'
import { HERO } from './features/homepage/content/main'
import { TestAuthProvider } from './auth/AuthProvider'
import { TestClassPassProvider } from './auth/ClassPassProvider'

const MEMBER = { id: 'p1', username: 'p', email: null, displayName: null, role: 'member' }
const TEACHER = { id: 't1', username: 't', email: null, displayName: null, role: 'teacher' }

function renderAt(path, { user = null, classPass = null } = {}) {
  return render(
    <TestAuthProvider user={user}>
      <TestClassPassProvider classPass={classPass}>
        <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
      </TestClassPassProvider>
    </TestAuthProvider>
  )
}

describe('App routing', () => {
  // jsdom은 scrollTo를 구현하지 않는다. HomeLayout이 페이지 이동마다 호출하므로 막아 둔다.
  let scrollTo
  beforeEach(() => {
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })
  afterEach(() => {
    scrollTo.mockRestore()
  })

  it('/ 에서 홈페이지 메인을 렌더링한다', async () => {
    renderAt('/', { user: MEMBER })
    expect(await screen.findByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
  })

  it('/about 에서 소개 페이지를 렌더링한다', async () => {
    renderAt('/about', { user: MEMBER })
    expect(await screen.findByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
  })

  it('/curriculum 에서 커리큘럼 페이지를 렌더링한다', async () => {
    renderAt('/curriculum', { user: MEMBER })
    expect(await screen.findByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
  })

  it('/contact 에서 문의 페이지를 렌더링한다', async () => {
    renderAt('/contact', { user: MEMBER })
    expect(await screen.findByRole('heading', { level: 1, name: '가맹·도입 문의' })).toBeInTheDocument()
  })

  it('/game 에서 기존 시작 화면을 렌더링한다', async () => {
    renderAt('/game', { classPass: { classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' } })
    expect(await screen.findByRole('button', { name: '시작하기' })).toBeInTheDocument()
    expect(screen.getByText('머니빌리지')).toBeInTheDocument()
  })

  it('/join 에서 이름 입력 필드를 렌더링한다', async () => {
    renderAt('/join?code=ABC123', { classPass: { classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' } })
    expect(await screen.findByPlaceholderText('예) 홍길동')).toBeInTheDocument()
  })

  it('비로그인으로 / 에 오면 /login으로 보낸다', async () => {
    renderAt('/')
    expect(await screen.findByRole('button', { name: '로그인하기' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('입장권 없이 /join-code에 오면 QR 안내를 보여 준다', async () => {
    renderAt('/join-code')
    expect(await screen.findByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
  })

  it('입장권 없이 /lobby에 오면 QR 안내를 보여 준다', async () => {
    renderAt('/lobby?classId=c1')
    expect(await screen.findByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
  })

  it('입장권 없는 회원이 /join-code에 오면 수업 안내를 보여 준다', async () => {
    renderAt('/join-code', { user: MEMBER })
    expect(await screen.findByRole('heading', { name: '게임은 수업에서 참여해요' })).toBeInTheDocument()
  })

  it('입장권 없는 회원도 /game 첫 화면은 열린다', async () => {
    renderAt('/game', { user: MEMBER })
    expect(await screen.findByRole('button', { name: '시작하기' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '랭킹 보기' })).toBeInTheDocument()
  })

  it('교사는 입장권 없이 /join-code를 연다', async () => {
    renderAt('/join-code', { user: TEACHER })
    expect(await screen.findByRole('heading', { name: '팀 참여' })).toBeInTheDocument()
  })

  it('비로그인도 퀴즈 화면은 열린다', async () => {
    renderAt('/quiz')
    expect(await screen.findByRole('button', { name: '테스트 시작하기' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it.each([
    ['/forgot-password', '비밀번호 찾기'],
    ['/reset-password', '링크가 만료되었어요'],
    ['/verify-email', '링크가 올바르지 않아요'],
  ])('비로그인도 %s 화면이 열린다', async (path, heading) => {
    renderAt(path)
    expect(await screen.findByRole('heading', { name: heading }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('/admin 에서 로그인하지 않은 상태면 /login 화면으로 보낸다', async () => {
    renderAt('/admin')
    expect(await screen.findByRole('button', { name: '로그인하기' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it.each([['/terms', '이용약관'], ['/privacy', '개인정보 처리방침']])('%s 는 공개로 열린다', async (path, heading) => {
    renderAt(path)
    expect(await screen.findByRole('heading', { level: 1, name: heading }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('/signup 은 로그인 없이 열린다', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ signupEnabled: false }) }))
    renderAt('/signup')
    expect(await screen.findByRole('heading', { name: '회원가입은 준비 중이에요' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('/account 는 로그인한 회원에게 열린다', async () => {
    renderAt('/account', { user: MEMBER })
    expect(await screen.findByRole('heading', { name: '내 계정' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('/account 는 비로그인이면 /login?next 로 보낸다', async () => {
    renderAt('/account')
    expect(await screen.findByRole('button', { name: '로그인하기' }, { timeout: 5000 })).toBeInTheDocument()
  })
})
