import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import ContactPage from './ContactPage'
import { ADOPTION_TYPES } from '../content/contact'

function renderContact(path = '/contact') {
  return render(<MemoryRouter initialEntries={[path]}><ContactPage /></MemoryRouter>)
}

function mailSubject() {
  const href = screen.getByRole('link', { name: '메일 보내기' }).getAttribute('href')
  return new URL(href).searchParams.get('subject')
}

describe('ContactPage', () => {
  it('제목과 도입 방식 카드 3장(상세형)을 보여준다 (CON-01)', () => {
    renderContact()
    expect(screen.getByRole('heading', { level: 1, name: '가맹·도입 문의' })).toBeInTheDocument()
    for (const type of ADOPTION_TYPES) {
      expect(screen.getByRole('heading', { level: 2, name: type.title })).toBeInTheDocument()
      expect(screen.getByText(type.details[0])).toBeInTheDocument()
    }
  })

  it('이메일 안내 섹션에 h2 제목을 둔다', () => {
    renderContact()
    expect(screen.getByRole('heading', { level: 2, name: '메일로 문의하기' })).toBeInTheDocument()
  })

  it('쿼리가 없으면 [도입 문의] 메일을 연다', () => {
    renderContact()
    expect(mailSubject()).toBe('[도입 문의]')
  })

  it('?type=curriculum이면 [상세 커리큘럼 요청] 메일을 연다', () => {
    renderContact('/contact?type=curriculum')
    expect(mailSubject()).toBe('[상세 커리큘럼 요청]')
  })

  it('모르는 type이면 기본 문의로 처리한다', () => {
    renderContact('/contact?type=hack')
    expect(mailSubject()).toBe('[도입 문의]')
  })
})
