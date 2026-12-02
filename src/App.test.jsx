import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import App from './App'
import { HERO } from './features/homepage/content/main'

function renderAt(path) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

describe('App routing', () => {
  it('/ 에서 홈페이지 메인을 렌더링한다', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
  })

  it('/about 에서 소개 페이지를 렌더링한다', async () => {
    renderAt('/about')
    expect(await screen.findByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
  })

  it('/curriculum 에서 커리큘럼 페이지를 렌더링한다', async () => {
    renderAt('/curriculum')
    expect(await screen.findByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
  })

  it('/contact 에서 문의 페이지를 렌더링한다', async () => {
    renderAt('/contact')
    expect(await screen.findByRole('heading', { level: 1, name: '가맹·도입 문의' })).toBeInTheDocument()
  })

  it('/game 에서 기존 시작 화면을 렌더링한다', async () => {
    renderAt('/game')
    expect(await screen.findByRole('button', { name: '시작하기' })).toBeInTheDocument()
    expect(screen.getByText('머니빌리지')).toBeInTheDocument()
  })

  it('/join 에서 이름 입력 필드를 렌더링한다', async () => {
    renderAt('/join?code=ABC123')
    expect(await screen.findByPlaceholderText('예) 홍길동')).toBeInTheDocument()
  })

  it('/admin 에서 로그인하지 않은 상태면 로그인 화면을 렌더링한다', async () => {
    renderAt('/admin')
    expect(await screen.findByRole('button', { name: '로그인하기' }, { timeout: 5000 })).toBeInTheDocument()
  })
})
