import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import PartnerCard from './PartnerCard'
import { PARTNER } from '../content/about'

describe('PartnerCard', () => {
  it('파트너 이름과 소개를 보여준다', () => {
    render(<PartnerCard partner={PARTNER} />)
    expect(screen.getByRole('heading', { level: 3, name: '코드코드영재학원' })).toBeInTheDocument()
    expect(screen.getByText(PARTNER.description)).toBeInTheDocument()
  })

  it('로고가 없으면 로고 자리를 그리지 않는다', () => {
    render(<PartnerCard partner={PARTNER} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.queryByTestId('image-placeholder')).not.toBeInTheDocument()
  })

  it('로고가 있으면 대체 텍스트와 함께 보여준다', () => {
    const partner = { ...PARTNER, logo: { src: '/homepage/partner-logo.png', alt: '코드코드영재학원 로고' } }
    render(<PartnerCard partner={partner} />)
    expect(screen.getByRole('img', { name: '코드코드영재학원 로고' })).toHaveAttribute('src', '/homepage/partner-logo.png')
  })
})
