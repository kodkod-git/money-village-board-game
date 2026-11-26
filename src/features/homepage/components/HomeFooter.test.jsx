import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import HomeFooter from './HomeFooter'
import { CONTACT } from '../homeContent'

describe('HomeFooter', () => {
  it('id가 contact인 footer에 학원명·문의 안내·저작권을 보여준다', () => {
    const { container } = render(<HomeFooter contact={CONTACT} />)
    expect(container.querySelector('footer#contact')).not.toBeNull()
    expect(screen.getByText(CONTACT.academyName)).toBeInTheDocument()
    expect(screen.getByText(CONTACT.inquiry)).toBeInTheDocument()
    expect(screen.getByText(CONTACT.copyright)).toBeInTheDocument()
  })

  it('비어 있는 연락처 항목은 숨긴다', () => {
    render(<HomeFooter contact={{ ...CONTACT, phone: '02-000-0000', address: '' }} />)
    expect(screen.getByText('전화')).toBeInTheDocument()
    expect(screen.getByText('02-000-0000')).toBeInTheDocument()
    expect(screen.queryByText('주소')).not.toBeInTheDocument()
  })

  it('연락처가 모두 비어 있으면 연락처 목록을 그리지 않는다', () => {
    const { container } = render(<HomeFooter contact={{ ...CONTACT, phone: '', address: '' }} />)
    expect(container.querySelector('dl')).toBeNull()
  })
})
