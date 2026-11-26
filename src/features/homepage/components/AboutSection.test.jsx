import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AboutSection from './AboutSection'
import { ABOUT } from '../homeContent'

describe('AboutSection', () => {
  it('id가 about인 섹션에 제목·부제·소개 문단을 보여준다', () => {
    const { container } = render(<AboutSection about={ABOUT} />)
    expect(container.querySelector('section#about')).not.toBeNull()
    expect(screen.getByText('About Us')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('교실 안의 작은 세상')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('머니빌리지에 오신 것을 환영합니다.')
    expect(screen.getByRole('heading', { level: 3, name: '머니빌리지란?' })).toBeInTheDocument()
    expect(screen.getByText(ABOUT.introBody[0])).toBeInTheDocument()
  })

  it('수업 사진을 대체 텍스트와 함께 보여준다', () => {
    render(<AboutSection about={ABOUT} />)
    expect(screen.getByRole('img', { name: ABOUT.image.alt })).toHaveAttribute('src', '/homepage/about-class.jpg')
  })
})
