import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import MainPage from './MainPage'
import { HERO, INTRO, STAGE_SUMMARY, ADOPTION_SUMMARY } from '../content/main'
import { ADOPTION_TYPES } from '../content/contact'

function renderMain() {
  return render(<MemoryRouter><MainPage /></MemoryRouter>)
}

describe('MainPage', () => {
  it('메인 문구와 버튼 2개를 보여준다 (MAIN01)', () => {
    renderMain()
    expect(screen.getByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '커리큘럼 보기' })).toHaveAttribute('href', '/curriculum')
    expect(screen.getAllByRole('link', { name: '도입 문의하기' })[0]).toHaveAttribute('href', '/contact')
  })

  it('한 줄 소개와 수업 사진을 보여준다 (MAIN02)', () => {
    renderMain()
    expect(screen.getByText(INTRO.text)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: INTRO.image.alt })).toBeInTheDocument()
  })

  it('과정 요약 4칸과 커리큘럼 링크를 보여준다 (MAIN04)', () => {
    renderMain()
    expect(screen.getByRole('heading', { level: 2, name: STAGE_SUMMARY.title })).toBeInTheDocument()
    for (const name of ['기본', '심화', '응용', '마스터']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: STAGE_SUMMARY.cta.label })).toHaveAttribute('href', '/curriculum')
  })

  it('도입 방식 3가지 요약과 문의 버튼을 보여준다 (MAIN05)', () => {
    renderMain()
    expect(screen.getByRole('heading', { level: 2, name: ADOPTION_SUMMARY.title })).toBeInTheDocument()
    for (const type of ADOPTION_TYPES) {
      expect(screen.getByRole('heading', { level: 3, name: type.title })).toBeInTheDocument()
    }
    const inquiryLinks = screen.getAllByRole('link', { name: '도입 문의하기' })
    expect(inquiryLinks).toHaveLength(2)
    inquiryLinks.forEach((link) => expect(link).toHaveAttribute('href', '/contact'))
  })
})
