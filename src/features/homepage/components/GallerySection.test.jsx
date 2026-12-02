import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import GallerySection from './GallerySection'
import { GALLERY } from '../content/about'

describe('GallerySection', () => {
  it('제목과 사진 7칸을 보여준다', () => {
    render(<GallerySection gallery={GALLERY} />)
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 갤러리' })).toBeInTheDocument()
    expect(screen.getAllByTestId('image-placeholder')).toHaveLength(7)
  })

  it('featured 칸은 하나만 표시한다', () => {
    const { container } = render(<GallerySection gallery={GALLERY} />)
    expect(container.querySelectorAll('[data-featured="true"]')).toHaveLength(1)
  })
})
