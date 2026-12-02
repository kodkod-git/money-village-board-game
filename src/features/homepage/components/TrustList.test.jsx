import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import TrustList from './TrustList'
import { TRUST } from '../content/about'

describe('TrustList', () => {
  it('특허와 진행 이력을 나눠 보여준다', () => {
    render(<TrustList patents={TRUST.patents} history={TRUST.history} />)
    expect(screen.getByRole('heading', { level: 3, name: '특허' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '진행 이력' })).toBeInTheDocument()
    for (const text of [...TRUST.patents, ...TRUST.history]) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
  })

  it('빈 목록은 제목까지 숨긴다', () => {
    render(<TrustList patents={[]} history={['정규 수업 운영']} />)
    expect(screen.queryByRole('heading', { name: '특허' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '진행 이력' })).toBeInTheDocument()
  })
})
