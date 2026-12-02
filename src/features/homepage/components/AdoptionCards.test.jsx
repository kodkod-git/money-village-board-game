import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AdoptionCards from './AdoptionCards'
import { ADOPTION_TYPES } from '../content/contact'

const PRICE = /₩|\d[\d,]*\s*(원|만원)/

describe('AdoptionCards', () => {
  it('요약형은 카드 3장에 제목과 요약만 보여준다', () => {
    render(<AdoptionCards items={ADOPTION_TYPES} />)
    const cards = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(cards).toHaveLength(3)
    expect(within(cards[0]).getByRole('heading', { level: 3, name: ADOPTION_TYPES[0].title })).toBeInTheDocument()
    expect(screen.queryByText(ADOPTION_TYPES[0].details[0])).not.toBeInTheDocument()
  })

  it('상세형은 세부 항목까지 보여준다', () => {
    render(<AdoptionCards items={ADOPTION_TYPES} variant="detail" />)
    for (const type of ADOPTION_TYPES) {
      for (const detail of type.details) {
        expect(screen.getByText(detail)).toBeInTheDocument()
      }
    }
  })

  it('headingLevel로 카드 제목 수준을 바꾼다', () => {
    render(<AdoptionCards items={ADOPTION_TYPES} headingLevel={2} />)
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(3)
  })

  it('가격을 표기하지 않는다 (CON-01)', () => {
    const { container } = render(<AdoptionCards items={ADOPTION_TYPES} variant="detail" />)
    expect(container.textContent).not.toMatch(PRICE)
  })
})
