import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import AboutPage from './AboutPage'

describe('AboutPage', () => {
  it('소개·교육 방식·신뢰 근거·운영 파트너·갤러리 섹션을 순서대로 보여준다', () => {
    render(<MemoryRouter><AboutPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(h2).toEqual(['교육 방식', '믿을 수 있는 교육', '운영 파트너', '머니빌리지 갤러리'])
    expect(screen.getByRole('heading', { level: 3, name: '코드코드영재학원' })).toBeInTheDocument()
  })
})
