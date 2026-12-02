import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import HomeSection from './HomeSection'

describe('HomeSection', () => {
  it('제목을 h2로, 부제와 본문을 함께 보여준다', () => {
    render(
      <HomeSection title="교육 방식" subtitle="네 단계로 익혀요.">
        <p>본문</p>
      </HomeSection>
    )
    expect(screen.getByRole('heading', { level: 2, name: '교육 방식' })).toBeInTheDocument()
    expect(screen.getByText('네 단계로 익혀요.')).toBeInTheDocument()
    expect(screen.getByText('본문')).toBeInTheDocument()
  })

  it('headingLevel로 제목 수준을 바꾼다', () => {
    render(<HomeSection title="커리큘럼" headingLevel={1} />)
    expect(screen.getByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
  })

  it('제목·부제가 없으면 그리지 않는다', () => {
    render(<HomeSection><p>본문만</p></HomeSection>)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByText('본문만')).toBeInTheDocument()
  })
})
