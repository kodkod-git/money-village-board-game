import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { act } from 'react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import HomeHeader from './HomeHeader'
import { NAV_ITEMS, HEADER_ACTIONS } from '../homeContent'

function renderHeader() {
  return render(
    <MemoryRouter>
      <HomeHeader navItems={NAV_ITEMS} actions={HEADER_ACTIONS} />
    </MemoryRouter>
  )
}

afterEach(() => {
  document.body.style.overflow = ''
})

describe('HomeHeader', () => {
  it('메뉴 5개를 섹션 앵커로 연결한다', () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '#about', '#contact', '#curriculum', '#game', '#gallery',
    ])
  })

  it('관리자는 /admin, 보드게임 시작은 /game으로 연결한다', () => {
    renderHeader()
    expect(screen.getByRole('link', { name: '관리자' })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: '보드게임 시작' })).toHaveAttribute('href', '/game')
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
  })

  it('메뉴가 열린 채 언마운트되면 스크롤 잠금을 해제한다', async () => {
    const { unmount } = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴가 열린 채 데스크톱 폭으로 넓어지면 메뉴를 닫고 스크롤 잠금을 해제한다', async () => {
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
      expect(document.body.style.overflow).toBe('hidden')
      act(() => listener({ matches: true }))
      expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
      expect(document.body.style.overflow).toBe('')
    } finally {
      if (original) window.matchMedia = original
      else delete window.matchMedia
    }
  })
})
