import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import HeaderAuth from './HeaderAuth'
import { TestAuthProvider } from '../../../auth/AuthProvider'

function renderAt(path, { user = null, loading = false, logout = vi.fn() } = {}) {
  render(
    <TestAuthProvider user={user} loading={loading} logout={logout}>
      <MemoryRouter initialEntries={[path]}>
        <HeaderAuth />
      </MemoryRouter>
    </TestAuthProvider>
  )
  return { logout }
}

describe('HeaderAuth', () => {
  it('비로그인이면 현재 경로로 돌아오는 로그인 링크', () => {
    renderAt('/about')
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login?next=%2Fabout')
  })

  it('로딩 중에는 아무것도 보이지 않는다', () => {
    renderAt('/', { loading: true })
    expect(screen.queryByRole('link', { name: '로그인' })).not.toBeInTheDocument()
  })

  it('교사는 이름 메뉴에서 관리자 화면과 로그아웃을 본다', async () => {
    const { logout } = renderAt('/', { user: { id: 't1', username: 'kim', email: null, displayName: '김선생', role: 'teacher' } })
    await userEvent.click(screen.getByRole('button', { name: '김선생' }))
    expect(screen.getByRole('link', { name: '관리자 화면' })).toHaveAttribute('href', '/admin')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(logout).toHaveBeenCalled()
  })

  it('일반 회원에게는 관리자 화면 링크가 없고, 표시 이름이 없으면 아이디·이메일을 쓴다', async () => {
    renderAt('/', { user: { id: 'p1', username: null, email: 'mom@x.com', displayName: null, role: 'member' } })
    await userEvent.click(screen.getByRole('button', { name: 'mom@x.com' }))
    expect(screen.queryByRole('link', { name: '관리자 화면' })).not.toBeInTheDocument()
  })

  it('Escape를 누르면 메뉴가 닫힌다', async () => {
    renderAt('/', { user: { id: 't1', username: 'kim', email: null, displayName: '김선생', role: 'teacher' } })
    await userEvent.click(screen.getByRole('button', { name: '김선생' }))
    expect(screen.getByRole('link', { name: '관리자 화면' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('link', { name: '관리자 화면' })).not.toBeInTheDocument()
  })

  it('바깥을 누르면 메뉴가 닫힌다', async () => {
    renderAt('/', { user: { id: 't1', username: 'kim', email: null, displayName: '김선생', role: 'teacher' } })
    await userEvent.click(screen.getByRole('button', { name: '김선생' }))
    await userEvent.click(document.body)
    expect(screen.queryByRole('link', { name: '관리자 화면' })).not.toBeInTheDocument()
  })

  it('로그인 링크의 next에 검색 문자열도 담는다', () => {
    renderAt('/result/1?x=2')
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login?next=%2Fresult%2F1%3Fx%3D2')
  })

  it('로그인한 회원 메뉴에 내 정보 링크가 있다', async () => {
    renderAt('/', { user: { id: 'p1', username: null, email: 'mom@x.com', displayName: null, role: 'member' } })
    await userEvent.click(screen.getByRole('button', { name: 'mom@x.com' }))
    expect(screen.getByRole('link', { name: '내 정보' })).toHaveAttribute('href', '/account')
  })
})
