import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import CurriculumPage from './CurriculumPage'
import { OVERVIEW } from '../content/curriculum'

function renderCurriculum() {
  return render(<MemoryRouter><CurriculumPage /></MemoryRouter>)
}

describe('CurriculumPage', () => {
  it('제목과 대상·운영 4항목을 보여준다 (CUR-01)', () => {
    renderCurriculum()
    expect(screen.getByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
    const overview = screen.getByRole('list', { name: '대상과 운영' })
    for (const item of OVERVIEW) {
      expect(within(overview).getByText(item.label)).toBeInTheDocument()
      expect(within(overview).getByText(item.value)).toBeInTheDocument()
    }
  })

  it('4단계 과정 표와 카드를 보여준다 (CUR-02)', () => {
    renderCurriculum()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(4)
  })

  it('상세 커리큘럼 요청 버튼은 커리큘럼 요청 문의로 간다 (CUR-05)', () => {
    renderCurriculum()
    expect(screen.getByRole('link', { name: '회차별 상세 커리큘럼 받기' }))
      .toHaveAttribute('href', '/contact?type=curriculum')
  })
})
