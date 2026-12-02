import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect } from 'vitest'
import StageTable from './StageTable'
import { STAGES } from '../content/curriculum'

describe('StageTable', () => {
  it('PC용 표에 4단계와 단원 이름을 보여준다', () => {
    render(<StageTable stages={STAGES} />)
    const table = screen.getByRole('table')
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(5) // 머리글 1 + 단계 4
    expect(within(rows[1]).getByText('기본')).toBeInTheDocument()
    expect(within(rows[1]).getByText(STAGES[0].units.join(' · '))).toBeInTheDocument()
  })

  it('좁은 화면용 카드 4장은 접혀 있고, 누르면 단원 이름을 펼친다', async () => {
    render(<StageTable stages={STAGES} />)
    const toggles = screen.getAllByRole('button')
    expect(toggles).toHaveLength(4)
    toggles.forEach((t) => {
      expect(t).toHaveAttribute('aria-expanded', 'false')
      expect(document.getElementById(t.getAttribute('aria-controls'))).not.toBeVisible()
    })

    await userEvent.click(toggles[0])
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'true')
    const panel = document.getElementById(toggles[0].getAttribute('aria-controls'))
    expect(panel).toBeVisible()
    expect(within(panel).getAllByRole('listitem')).toHaveLength(STAGES[0].units.length)

    await userEvent.click(toggles[1])
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'true') // 여러 장 동시에 펼침
    expect(toggles[1]).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(toggles[0])
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'false')
  })
})
