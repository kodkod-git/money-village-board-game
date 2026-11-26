import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import App from './App'

function renderAt(path) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

describe('App routing', () => {
  it('/ 에서 학원 홈페이지를 렌더링한다', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Play the Game, Learn the World.' })).toBeInTheDocument()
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
