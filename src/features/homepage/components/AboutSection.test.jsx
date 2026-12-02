import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AboutSection from './AboutSection'
import { WHAT_IS } from '../content/about'

describe('AboutSection', () => {
  it('머니빌리지란? 제목을 h1로, 소개 문단을 모두 보여준다', () => {
    render(<AboutSection whatIs={WHAT_IS} />)
    expect(screen.getByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
    for (const paragraph of WHAT_IS.body) {
      expect(screen.getByText(paragraph)).toBeInTheDocument()
    }
  })

  it('게임 전체 사진이 없으면 대체 텍스트가 있는 자리 표시를 그린다', () => {
    render(<AboutSection whatIs={WHAT_IS} />)
    expect(screen.getByRole('img', { name: WHAT_IS.image.alt })).toHaveAttribute('data-testid', 'image-placeholder')
  })
})
