import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import HomeLayout from './HomeLayout'
import { TestAuthProvider } from '../../auth/AuthProvider'

function renderLayout(path = '/') {
  return render(
    <TestAuthProvider user={null}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<HomeLayout />}>
            <Route path="/" element={<p>메인 본문</p>} />
            <Route path="/about" element={<p>소개 본문</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </TestAuthProvider>
  )
}

let scrollTo
beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  scrollTo.mockRestore()
})

describe('HomeLayout', () => {
  it('헤더·본문·푸터를 함께 그린다', () => {
    renderLayout()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('메인 본문')
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
  })

  it('홈페이지 안에서 이동해도 home-mode를 유지하고 맨 위로 스크롤한다', async () => {
    renderLayout()
    expect(document.body).toHaveClass('home-mode')
    scrollTo.mockClear()
    await userEvent.click(screen.getByRole('link', { name: '머니빌리지 소개' }))
    expect(screen.getByRole('main')).toHaveTextContent('소개 본문')
    expect(document.body).toHaveClass('home-mode')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('홈페이지를 떠나면 home-mode를 제거한다', () => {
    const { unmount } = renderLayout()
    unmount()
    expect(document.body).not.toHaveClass('home-mode')
  })
})

// jsdom은 index.css를 불러오지 않아 레이아웃 누락을 렌더링 테스트로 잡을 수 없다.
// home-mode 클래스가 실제로 폰 프레임을 푸는 규칙을 갖고 있는지 파일 내용으로 확인한다.
describe('home-mode 전역 스타일', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

  it('index.css에 #root 폰 프레임을 해제하는 규칙이 있다', () => {
    const rule = css.match(/body\.home-mode #root\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule[1]).toMatch(/overflow:\s*visible/)
    expect(rule[1]).toMatch(/contain:\s*none/)
    expect(rule[1]).toMatch(/width:\s*100%/)
  })

  it('페이지 이동 시 맨 위로 바로 가도록 smooth scroll 규칙을 두지 않는다', () => {
    expect(css).not.toMatch(/body\.home-mode\)\s*\{[^}]*scroll-behavior/)
  })
})
