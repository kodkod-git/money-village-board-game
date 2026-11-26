import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import HeroSection from './HeroSection'
import { HERO } from '../homeContent'

describe('HeroSection', () => {
  it('대표 문구를 h1로 보여준다', () => {
    render(<MemoryRouter><HeroSection hero={HERO} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Play the Game, Learn the World.' })).toBeInTheDocument()
  })

  it('보드게임 시작은 /game, 경제 잠재력 테스트는 /quiz로 연결한다', () => {
    render(<MemoryRouter><HeroSection hero={HERO} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '보드게임 시작' })).toHaveAttribute('href', '/game')
    expect(screen.getByRole('link', { name: '경제 잠재력 테스트' })).toHaveAttribute('href', '/quiz')
  })
})
