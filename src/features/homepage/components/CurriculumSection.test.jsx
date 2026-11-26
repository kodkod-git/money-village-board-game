import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import CurriculumSection from './CurriculumSection'
import { CURRICULUM } from '../homeContent'

describe('CurriculumSection', () => {
  it('id가 curriculum인 섹션에 다섯 가지 경제 활동 카드를 보여준다', () => {
    const { container } = render(<CurriculumSection curriculum={CURRICULUM} />)
    expect(container.querySelector('section#curriculum')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: '커리큘럼' })).toBeInTheDocument()
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(5)
    expect(screen.getByRole('heading', { level: 3, name: '부동산' })).toBeInTheDocument()
  })
})
