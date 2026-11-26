import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import ImageOrPlaceholder from './ImageOrPlaceholder'

describe('ImageOrPlaceholder', () => {
  it('src가 있으면 img를 lazy 로딩으로 렌더링한다', () => {
    render(<ImageOrPlaceholder image={{ src: '/a.jpg', alt: '수업 사진' }} />)
    const img = screen.getByRole('img', { name: '수업 사진' })
    expect(img.tagName).toBe('IMG')
    expect(img).toHaveAttribute('src', '/a.jpg')
    expect(img).toHaveAttribute('loading', 'lazy')
  })

  it('src가 null이면 회색 플레이스홀더를 렌더링한다', () => {
    render(<ImageOrPlaceholder image={{ src: null, alt: '선생님1 사진' }} />)
    const placeholder = screen.getByTestId('image-placeholder')
    expect(placeholder).toHaveAttribute('aria-label', '선생님1 사진')
    expect(screen.getByRole('img', { name: '선생님1 사진' }).tagName).toBe('DIV')
  })

  it('image 자체가 null이어도 플레이스홀더를 렌더링한다', () => {
    render(<ImageOrPlaceholder image={null} />)
    const placeholder = screen.getByTestId('image-placeholder')
    expect(placeholder).toHaveAttribute('aria-hidden', 'true')
    expect(placeholder).not.toHaveAttribute('role')
  })

  it('이미지 로드에 실패하면 플레이스홀더로 바뀐다', () => {
    render(<ImageOrPlaceholder image={{ src: '/broken.jpg', alt: '깨진 사진' }} />)
    fireEvent.error(screen.getByRole('img', { name: '깨진 사진' }))
    expect(screen.getByTestId('image-placeholder')).toBeInTheDocument()
  })
})
