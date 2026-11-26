import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import HomePage from './HomePage'
import { NAV_ITEMS } from './homeContent'

function renderHome() {
  return render(<MemoryRouter><HomePage /></MemoryRouter>)
}

describe('HomePage', () => {
  it('PDF 순서대로 모든 섹션을 렌더링한다', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Play the Game, Learn the World.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '머니빌리지란?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '커리큘럼' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '게임 소개' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 선생님 소개' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 갤러리' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toHaveAttribute('id', 'contact')
  })

  it('모든 메뉴 앵커가 페이지 안의 실제 섹션을 가리킨다', () => {
    const { container } = renderHome()
    for (const item of NAV_ITEMS) {
      expect(container.querySelector(item.href)).not.toBeNull()
    }
    expect(container.querySelector('#top')).not.toBeNull()
  })

  it('보드게임 시작 링크는 모두 /game으로 연결된다', () => {
    renderHome()
    const startLinks = screen.getAllByRole('link', { name: '보드게임 시작' })
    expect(startLinks.length).toBeGreaterThanOrEqual(3)
    startLinks.forEach((link) => expect(link).toHaveAttribute('href', '/game'))
  })

  it('마운트 동안 body에 home-mode를 붙이고 언마운트 시 제거한다', () => {
    const { unmount } = renderHome()
    expect(document.body).toHaveClass('home-mode')
    unmount()
    expect(document.body).not.toHaveClass('home-mode')
  })
})

// jsdom은 index.css를 불러오지 않아 레이아웃 누락을 렌더링 테스트로 잡을 수 없다.
// home-mode 클래스가 실제로 폰 프레임을 푸는 규칙을 갖고 있는지 파일 내용으로 확인한다.
describe('home-mode 전역 스타일', () => {
  it('index.css에 #root 폰 프레임을 해제하는 규칙이 있다', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    const rule = css.match(/body\.home-mode #root\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule[1]).toMatch(/overflow:\s*visible/)
    expect(rule[1]).toMatch(/contain:\s*none/)
    expect(rule[1]).toMatch(/width:\s*100%/)
  })
})
