import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import EduSteps from './EduSteps'
import { EDU_STEPS } from '../content/about'

describe('EduSteps', () => {
  it('4단계를 순서대로 아이콘 자리·제목·설명과 함께 보여준다', () => {
    render(<EduSteps steps={EDU_STEPS.steps} />)
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    items.forEach((item, i) => {
      expect(within(item).getByRole('heading', { level: 3, name: EDU_STEPS.steps[i].title })).toBeInTheDocument()
      expect(within(item).getByText(EDU_STEPS.steps[i].description)).toBeInTheDocument()
      expect(within(item).getByTestId('image-placeholder')).toBeInTheDocument()
    })
  })
})
