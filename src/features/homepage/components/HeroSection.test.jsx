import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import HeroSection from './HeroSection'
import { HERO } from '../content/main'

function renderHero() {
  return render(<MemoryRouter><HeroSection hero={HERO} /></MemoryRouter>)
}

describe('HeroSection', () => {
  it('한국어 메인 문구를 h1로, 영문 보조 문구를 함께 보여준다', () => {
    renderHero()
    expect(screen.getByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
    expect(screen.getByText('Play the Game, Learn the World.')).toBeInTheDocument()
  })

  it('커리큘럼 보기는 /curriculum, 도입 문의하기는 /contact로 연결한다', () => {
    renderHero()
    expect(screen.getByRole('link', { name: '커리큘럼 보기' })).toHaveAttribute('href', '/curriculum')
    expect(screen.getByRole('link', { name: '도입 문의하기' })).toHaveAttribute('href', '/contact')
  })
})
