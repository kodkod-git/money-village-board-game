import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import GameIntroSection from './GameIntroSection'
import { GAME_INTRO } from '../homeContent'

describe('GameIntroSection', () => {
  it('id가 game인 섹션에 진행 3단계를 순서대로 보여준다', () => {
    const { container } = render(<MemoryRouter><GameIntroSection gameIntro={GAME_INTRO} /></MemoryRouter>)
    expect(container.querySelector('section#game')).not.toBeNull()
    const steps = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(steps.map((li) => within(li).getByRole('heading').textContent)).toEqual([
      '팀 구성', '경제 활동', '결과 리포트',
    ])
  })

  it('보드게임 시작 버튼이 /game으로 연결된다', () => {
    render(<MemoryRouter><GameIntroSection gameIntro={GAME_INTRO} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '보드게임 시작' })).toHaveAttribute('href', '/game')
  })
})
