import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import TeacherSection from './TeacherSection'
import { TEACHERS } from '../content/teachers'

describe('TeacherSection', () => {
  it('선생님 카드 3개를 이름·역할·사진 자리와 함께 보여준다', () => {
    const { container } = render(<TeacherSection teachers={TEACHERS} />)
    expect(container.querySelector('section#teachers')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 선생님 소개' })).toBeInTheDocument()
    const cards = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(cards).toHaveLength(3)
    expect(within(cards[0]).getByRole('heading', { level: 3, name: '선생님1' })).toBeInTheDocument()
    expect(within(cards[0]).getByText('Teacher')).toBeInTheDocument()
    expect(within(cards[0]).getByTestId('image-placeholder')).toBeInTheDocument()
  })

  it('instagram이 있으면 새 창 링크를, 없으면 링크를 숨긴다', () => {
    const teachers = {
      ...TEACHERS,
      items: [
        { name: '김선생', role: 'Teacher', image: { src: null, alt: '김선생 사진' }, instagram: 'https://instagram.com/kim' },
        { name: '이선생', role: 'Teacher', image: { src: null, alt: '이선생 사진' }, instagram: null },
      ],
    }
    render(<TeacherSection teachers={teachers} />)
    const links = screen.getAllByRole('link', { name: /인스타그램/ })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', 'https://instagram.com/kim')
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
  })
})
