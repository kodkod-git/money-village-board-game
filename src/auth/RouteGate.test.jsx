import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import RouteGate, { JoinGate } from './RouteGate'
import { TestAuthProvider } from './AuthProvider'
import { TestClassPassProvider, ClassPassProvider } from './ClassPassProvider'

vi.mock('../hooks/useSocket', () => ({ reconnectSharedSocket: vi.fn() }))

const MEMBER = { id: 'p1', username: 'p', email: null, displayName: null, role: 'member' }
const TEACHER = { id: 't1', username: 't', email: null, displayName: null, role: 'teacher' }
const PASS = { classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' }

function Where() {
  const location = useLocation()
  return <p>at:{location.pathname}{location.search}</p>
}

function renderGate(path, element, { user = null, classPass = null, authLoading = false, passLoading = false, redeem } = {}) {
  const passProps = redeem ? { redeem } : {}
  return render(
    <TestAuthProvider user={user} loading={authLoading}>
      <TestClassPassProvider classPass={classPass} loading={passLoading} {...passProps}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<Where />} />
            <Route path="/home" element={element} />
            <Route path="/lobby" element={element} />
            <Route path="/join" element={element} />
          </Routes>
        </MemoryRouter>
      </TestClassPassProvider>
    </TestAuthProvider>
  )
}

describe('RouteGate member', () => {
  it('비로그인이면 next를 붙여 /login으로 보낸다', () => {
    renderGate('/home?x=1', <RouteGate level="member"><p>비밀</p></RouteGate>)
    expect(screen.getByText('at:/login?next=%2Fhome%3Fx%3D1')).toBeInTheDocument()
  })

  it('입장권만 있으면 여전히 /login', () => {
    renderGate('/home', <RouteGate level="member"><p>비밀</p></RouteGate>, { classPass: PASS })
    expect(screen.getByText('at:/login?next=%2Fhome')).toBeInTheDocument()
  })

  it('회원이면 보여 준다', () => {
    renderGate('/home', <RouteGate level="member"><p>비밀</p></RouteGate>, { user: MEMBER })
    expect(screen.getByText('비밀')).toBeInTheDocument()
  })

  it('로딩 중에는 아무것도 그리지 않는다', () => {
    const { container } = renderGate('/home', <RouteGate level="member"><p>비밀</p></RouteGate>, { authLoading: true })
    expect(container).toBeEmptyDOMElement()
  })
})

describe('RouteGate classOrMember', () => {
  it('입장권이나 회원이면 보여 준다', () => {
    renderGate('/lobby', <RouteGate level="classOrMember"><p>로비</p></RouteGate>, { classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('아무것도 없으면 QR 안내와 교사 로그인 링크', () => {
    renderGate('/lobby', <RouteGate level="classOrMember"><p>로비</p></RouteGate>)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '선생님이신가요? 로그인' })).toHaveAttribute('href', '/login?next=%2Flobby')
  })
})

describe('RouteGate classOrTeacher', () => {
  const gate = <RouteGate level="classOrTeacher"><p>로비</p></RouteGate>

  it('교사면 입장권 없이도 보여 준다', () => {
    renderGate('/lobby', gate, { user: TEACHER })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('입장권만 있어도 보여 준다', () => {
    renderGate('/lobby', gate, { classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('회원이라도 입장권이 있으면 보여 준다', () => {
    renderGate('/lobby', gate, { user: MEMBER, classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })

  it('회원이고 입장권이 없으면 수업 안내와 랭킹·홈 링크, 로그인 링크는 없다', () => {
    renderGate('/lobby', gate, { user: MEMBER })
    expect(screen.queryByText('로비')).toBeNull()
    expect(screen.getByRole('heading', { name: '게임은 수업에서 참여해요' })).toBeInTheDocument()
    expect(screen.getByText('선생님이 보여 주는 QR을 찍으면 게임에 들어갈 수 있어요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '랭킹 보기' })).toHaveAttribute('href', '/ranking')
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('link', { name: '선생님이신가요? 로그인' })).toBeNull()
  })

  it('아무것도 없으면 QR 안내와 교사 로그인 링크', () => {
    renderGate('/lobby', gate)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '선생님이신가요? 로그인' })).toHaveAttribute('href', '/login?next=%2Flobby')
  })

  it('입장권 확인 중에는 아무것도 그리지 않는다', () => {
    const { container } = renderGate('/lobby', gate, { user: MEMBER, passLoading: true })
    expect(container).toBeEmptyDOMElement()
  })
})

describe('JoinGate', () => {
  it('t가 있으면 입장권으로 바꾸고 주소에서 t를 지운다', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: true, classPass: PASS })
    // 실제 공급자는 redeem 성공 시 classPass를 채운다. 테스트 공급자는 상태가 고정이라 미리 넣어 둔다.
    renderGate('/join?classId=c1&t=tok', <JoinGate><Where /></JoinGate>, { redeem, classPass: PASS })
    await waitFor(() => expect(screen.getByText('at:/join?classId=c1')).toBeInTheDocument())
    expect(redeem).toHaveBeenCalledWith('tok')
  })

  it('교환에 실패하면 만료 안내', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: false, error: 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요' })
    renderGate('/join?classId=c1&t=old', <JoinGate><Where /></JoinGate>, { redeem })
    expect(await screen.findByText('QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요')).toBeInTheDocument()
  })

  it('t가 없으면 classOrTeacher와 같다', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
  })

  it('로그인한 교사는 교환에 실패해도 통과한다', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: false, error: '만료' })
    renderGate('/join?classId=c1&t=old', <JoinGate><p>이름 입력</p></JoinGate>, { redeem, user: TEACHER })
    expect(await screen.findByText('이름 입력')).toBeInTheDocument()
    expect(screen.queryByText('만료')).toBeNull()
  })

  it('회원은 교환에 실패하면 만료 안내를 본다', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: false, error: 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요' })
    renderGate('/join?classId=c1&t=old', <JoinGate><p>이름 입력</p></JoinGate>, { redeem, user: MEMBER })
    expect(await screen.findByText('QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요')).toBeInTheDocument()
    expect(screen.queryByText('이름 입력')).toBeNull()
  })

  it('t가 없고 입장권 없는 회원이면 수업 안내', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>, { user: MEMBER })
    expect(screen.getByRole('heading', { name: '게임은 수업에서 참여해요' })).toBeInTheDocument()
  })

  it('새 t 값은 다시 교환한다', async () => {
    const redeem = vi.fn().mockResolvedValue({ ok: true, classPass: PASS })
    function Go() {
      const navigate = useNavigate()
      return <button onClick={() => navigate('/join?classId=c1&t=second')}>go</button>
    }
    renderGate('/join?classId=c1&t=first', <><Go /><JoinGate><Where /></JoinGate></>, { redeem, classPass: PASS })
    await waitFor(() => expect(redeem).toHaveBeenCalledWith('first'))
    await screen.findByText('at:/join?classId=c1')
    screen.getByText('go').click()
    await waitFor(() => expect(redeem).toHaveBeenCalledWith('second'))
  })

  it('t가 없고 입장권이 있으면 통과', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>, { classPass: PASS })
    expect(screen.getByText('이름 입력')).toBeInTheDocument()
  })
})

describe('ClassPassProvider + JoinGate 경쟁 상태', () => {
  it('/me의 401이 교환 성공보다 늦게 도착해도 입장권을 지우지 않는다', async () => {
    let resolveMe
    let resolvePost
    global.fetch = vi.fn(url => {
      if (url === '/api/class-pass/me') {
        return new Promise(r => { resolveMe = () => r({ ok: false, status: 401, json: () => Promise.resolve({}) }) })
      }
      return new Promise(r => { resolvePost = () => r({ ok: true, status: 200, json: () => Promise.resolve(PASS) }) })
    })
    render(
      <TestAuthProvider user={null}>
        <ClassPassProvider>
          <MemoryRouter initialEntries={['/join?classId=c1&t=tok']}>
            <Routes>
              <Route path="/join" element={<JoinGate><p>이름 입력</p></JoinGate>} />
            </Routes>
          </MemoryRouter>
        </ClassPassProvider>
      </TestAuthProvider>
    )
    await waitFor(() => expect(resolvePost).toBeDefined())
    resolvePost()
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))
    await new Promise(r => setTimeout(r, 0))
    resolveMe()
    expect(await screen.findByText('이름 입력')).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 20))
    expect(screen.getByText('이름 입력')).toBeInTheDocument()
    expect(screen.queryByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeNull()
  })
})

describe('가입 회원 안내', () => {
  const UNVERIFIED = { ...MEMBER, email: 'kim@x.com', selfSignup: true, needsVerification: true, needsConsent: false }
  const STALE = { ...MEMBER, selfSignup: true, needsVerification: false, needsConsent: true }

  it('member 잠금: 미인증이면 인증 안내', () => {
    renderGate('/home', <RouteGate level="member"><p>홈</p></RouteGate>, { user: UNVERIFIED })
    expect(screen.getByRole('heading', { name: '이메일 인증이 필요해요' })).toBeInTheDocument()
    expect(screen.queryByText('홈')).toBeNull()
  })

  it('재동의가 필요하면 약관 안내', () => {
    renderGate('/home', <RouteGate level="member"><p>홈</p></RouteGate>, { user: STALE })
    expect(screen.getByRole('heading', { name: '약관이 바뀌었어요' })).toBeInTheDocument()
  })

  it('입장권이 있으면 게임 화면은 안내 없이 연다', () => {
    renderGate('/lobby', <RouteGate level="classOrTeacher"><p>로비</p></RouteGate>, { user: UNVERIFIED, classPass: PASS })
    expect(screen.getByText('로비')).toBeInTheDocument()
  })
})
