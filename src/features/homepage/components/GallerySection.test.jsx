import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import GallerySection from './GallerySection'
import { GALLERY } from '../homeContent'

describe('GallerySection', () => {
  it('id가 gallery인 섹션에 사진 8칸을 보여준다', () => {
    const { container } = render(<GallerySection gallery={GALLERY} />)
    expect(container.querySelector('section#gallery')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 갤러리' })).toBeInTheDocument()
    expect(screen.getAllByTestId('image-placeholder')).toHaveLength(8)
  })

  it('featured 칸은 하나만 표시한다', () => {
    const { container } = render(<GallerySection gallery={GALLERY} />)
    expect(container.querySelectorAll('[data-featured="true"]')).toHaveLength(1)
  })
})
