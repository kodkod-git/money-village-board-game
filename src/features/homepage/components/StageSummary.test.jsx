import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import StageSummary from './StageSummary'
import { STAGES } from '../content/curriculum'

describe('StageSummary', () => {
  it('4단계 이름과 요약을 순서대로 보여주고 각 칸을 /curriculum으로 연결한다', () => {
    render(<MemoryRouter><StageSummary stages={STAGES} to="/curriculum" /></MemoryRouter>)
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    items.forEach((item, i) => {
      expect(within(item).getByText(STAGES[i].name)).toBeInTheDocument()
      expect(within(item).getByText(STAGES[i].summary)).toBeInTheDocument()
      expect(within(item).getByRole('link')).toHaveAttribute('href', '/curriculum')
    })
  })

  it('단원 이름은 보여주지 않는다', () => {
    render(<MemoryRouter><StageSummary stages={STAGES} to="/curriculum" /></MemoryRouter>)
    expect(screen.queryByText(STAGES[0].units[0])).not.toBeInTheDocument()
  })
})
