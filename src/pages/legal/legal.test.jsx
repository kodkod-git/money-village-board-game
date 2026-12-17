import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import TermsPage from './TermsPage'
import PrivacyPage from './PrivacyPage'
import { BLANK_MARK } from './Blank'
import { LEGAL_VERSIONS, SIGNUP_READY } from '../../../shared/legalVersions.js'

function renderPage(Page) {
  return render(<MemoryRouter><Page /></MemoryRouter>)
}

describe('약관·처리방침', () => {
  it('이용약관은 제목과 버전을 보여 준다', () => {
    renderPage(TermsPage)
    expect(screen.getByRole('heading', { level: 1, name: '이용약관' })).toBeInTheDocument()
    expect(screen.getByText(`버전 ${LEGAL_VERSIONS.terms}`, { exact: false })).toBeInTheDocument()
  })

  it('처리방침은 위탁 업체와 보유기간을 적는다', () => {
    renderPage(PrivacyPage)
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeInTheDocument()
    for (const text of ['Resend', 'Supabase', 'Railway', '카카오', '1년', '7일']) {
      expect(document.body.textContent).toContain(text)
    }
  })

  it('처리방침 조항은 정해진 순서대로 나오고 목차와 이어진다', () => {
    const { container } = renderPage(PrivacyPage)
    const headings = [...container.querySelectorAll('h2')]
    const keywords = [
      '처리목적', '보유기간', '항목', '만 14세 미만', '제3자 제공', '위탁', '국외', '파기', '권리', '안전성',
      '자동 수집 장치', '행태정보', '수집출처', '보호책임자', '구제방법', '보호 노력', '변경',
    ]
    expect(headings).toHaveLength(keywords.length)
    keywords.forEach((word, i) => {
      expect(headings[i].textContent).toContain(`제${i + 1}조(`)
      expect(headings[i].textContent).toContain(word)
    })
    const links = [...container.querySelectorAll('nav a')].map(a => a.getAttribute('href').slice(1))
    expect(links).toEqual(headings.map(h => h.id))
  })

  it('긴 문서라 페이지 전체를 스크롤한다 (home-mode)', () => {
    const { unmount } = renderPage(PrivacyPage)
    expect(document.body.classList.contains('home-mode')).toBe(true)
    unmount()
    expect(document.body.classList.contains('home-mode')).toBe(false)
  })

  it('가입 준비 전에는 초안 표시가 보인다', () => {
    renderPage(TermsPage)
    if (!SIGNUP_READY) expect(screen.getByText('초안 — 전문가 검토 전')).toBeInTheDocument()
  })

  // 가입을 열려면(SIGNUP_READY = true) 운영자 빈칸이 하나도 남아 있으면 안 된다.
  it.each([['이용약관', TermsPage], ['개인정보 처리방침', PrivacyPage]])('%s: SIGNUP_READY면 빈칸이 없어야 한다', (_name, Page) => {
    const { container } = renderPage(Page)
    expect(SIGNUP_READY && container.textContent.includes(BLANK_MARK)).toBe(false)
  })
})
