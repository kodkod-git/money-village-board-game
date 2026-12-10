import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import RouteGate, { JoinGate } from './RouteGate'
import { TestAuthProvider } from './AuthProvider'
import { TestClassPassProvider } from './ClassPassProvider'

const MEMBER = { id: 'p1', username: 'p', email: null, displayName: null, role: 'member' }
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

  it('t가 없으면 classOrMember와 같다', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>)
    expect(screen.getByText('선생님이 보여 주는 QR을 찍어 주세요')).toBeInTheDocument()
  })

  it('t가 없고 입장권이 있으면 통과', () => {
    renderGate('/join?code=AB12CD', <JoinGate><p>이름 입력</p></JoinGate>, { classPass: PASS })
    expect(screen.getByText('이름 입력')).toBeInTheDocument()
  })
})
