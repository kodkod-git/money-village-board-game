import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { act } from 'react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import HomeHeader from './HomeHeader'
import { NAV_ITEMS, HEADER_CTA } from '../content/common'
import { TestAuthProvider } from '../../../auth/AuthProvider'

function GoAbout() {
  const navigate = useNavigate()
  return (
    <>
      <button type="button" onClick={() => navigate('/about')}>소개로 이동</button>
      <button type="button" onClick={() => navigate('/')}>메인으로 이동</button>
    </>
  )
}

function renderHeader(path = '/') {
  return render(
    <TestAuthProvider user={null}>
      <MemoryRouter initialEntries={[path]}>
        <HomeHeader navItems={NAV_ITEMS} cta={HEADER_CTA} />
        <GoAbout />
      </MemoryRouter>
    </TestAuthProvider>
  )
}

afterEach(() => {
  document.body.style.overflow = ''
})

describe('HomeHeader', () => {
  it('메뉴 4개를 각 페이지로 연결한다', () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/about', '/curriculum', '/contact', '/game'])
  })

  it('로고는 /, 도입 문의 버튼은 /contact로 연결한다', () => {
    renderHeader()
    expect(screen.getByRole('link', { name: '머니빌리지' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '도입 문의' })).toHaveAttribute('href', '/contact')
  })

  it('관리자·보드게임 시작 버튼을 보여주지 않는다', () => {
    renderHeader()
    expect(screen.queryByRole('link', { name: '관리자' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '보드게임 시작' })).not.toBeInTheDocument()
  })

  it('현재 페이지 메뉴에 aria-current를 붙인다', () => {
    renderHeader('/curriculum')
    expect(screen.getByRole('link', { name: '커리큘럼' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: '머니빌리지 소개' })).not.toHaveAttribute('aria-current')
  })

  it('햄버거 버튼으로 메뉴를 열고 닫으며, 열린 동안 body 스크롤을 잠근다', async () => {
    renderHeader()
    const toggle = screen.getByRole('button', { name: '메뉴 열기' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: '메뉴 닫기' })).toHaveAttribute('aria-expanded', 'true')
    expect(document.body.style.overflow).toBe('hidden')

    await userEvent.click(screen.getByRole('button', { name: '메뉴 닫기' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('ESC 키로 메뉴를 닫는다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴 항목을 누르면 메뉴가 닫힌다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.click(screen.getByRole('link', { name: '커리큘럼' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴 밖에서 경로가 바뀌어도 메뉴가 닫힌다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.click(screen.getByRole('button', { name: '소개로 이동' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴를 연 경로로 기록 이동해 돌아와도 메뉴가 다시 열리지 않는다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.click(screen.getByRole('button', { name: '소개로 이동' }))
    await userEvent.click(screen.getByRole('button', { name: '메인으로 이동' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴가 열린 채 언마운트되면 스크롤 잠금을 해제한다', async () => {
    const { unmount } = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴가 열린 채 태블릿 이상 폭으로 넓어지면 메뉴를 닫는다', async () => {
    let listener
    const original = window.matchMedia
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: (_type, fn) => { listener = fn },
      removeEventListener: vi.fn(),
    }))
    try {
      renderHeader()
      await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
      expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 768px)')
      act(() => listener({ matches: true }))
      expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
      expect(document.body.style.overflow).toBe('')
    } finally {
      if (original) window.matchMedia = original
      else delete window.matchMedia
    }
  })
})
