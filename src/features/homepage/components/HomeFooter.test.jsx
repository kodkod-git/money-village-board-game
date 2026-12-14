import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import HomeFooter from './HomeFooter'
import { FOOTER, CONTACT_EMAIL } from '../content/common'

const FULL = {
  companyName: '머니빌리지',
  ceo: '홍길동',
  businessNumber: '000-00-00000',
  address: '서울시 어딘가',
  phone: '02-000-0000',
  patent: '특허 제10-****123호',
  copyright: '© 2026 머니빌리지',
}

describe('HomeFooter', () => {
  it('사업자 정보·이메일·특허 표기·저작권을 보여준다', () => {
    render(<HomeFooter footer={FULL} email={CONTACT_EMAIL} />)
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByText('머니빌리지')).toBeInTheDocument()
    for (const label of ['대표자', '사업자등록번호', '주소', '전화', '이메일']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText('000-00-00000')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: CONTACT_EMAIL })).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`)
    expect(screen.getByText('특허 제10-****123호')).toBeInTheDocument()
    expect(screen.getByText('© 2026 머니빌리지')).toBeInTheDocument()
  })

  it('상호·저작권이 비어 있으면 빈 줄을 그리지 않는다', () => {
    const { container } = render(<HomeFooter footer={{ ...FOOTER, companyName: '', copyright: '' }} email={CONTACT_EMAIL} />)
    expect([...container.querySelectorAll('p')].filter((p) => p.textContent === '')).toHaveLength(0)
  })

  it('빈 항목은 숨긴다', () => {
    render(<HomeFooter footer={FOOTER} email={CONTACT_EMAIL} />)
    expect(screen.queryByText('대표자')).not.toBeInTheDocument()
    expect(screen.queryByText('사업자등록번호')).not.toBeInTheDocument()
    expect(screen.queryByText('주소')).not.toBeInTheDocument()
    expect(screen.queryByText('전화')).not.toBeInTheDocument()
    expect(screen.queryByText(/특허/)).not.toBeInTheDocument()
    expect(screen.getByText('이메일')).toBeInTheDocument()
  })

  it('이용약관·개인정보 처리방침 링크', () => {
    render(<HomeFooter footer={FULL} email={CONTACT_EMAIL} />)
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute('href', '/privacy')
  })
})
