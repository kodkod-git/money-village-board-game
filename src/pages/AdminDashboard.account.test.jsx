import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { it, expect, vi, beforeEach } from 'vitest'
import AdminDashboard from './AdminDashboard'
import { TestAuthProvider } from '../auth/AuthProvider'
import { SocketProvider } from '../contexts/SocketContext'

vi.mock('socket.io-client', () => {
  const socket = { on: vi.fn(), off: vi.fn(), emit: vi.fn(), connected: true, id: 's1' }
  return { io: vi.fn(() => socket) }
})
vi.mock('../features/eftiRecord/EftiRecordPage', () => ({
  default: ({ onDirtyChange }) => <button type="button" onClick={() => onDirtyChange(true)}>기록 입력</button>,
}))

beforeEach(() => {
  global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) }))
})

it('성향기록을 저장하지 않았으면 내 계정으로 가기 전에 묻는다', async () => {
  render(
    <TestAuthProvider user={{ id: 't1', username: 'kim', email: null, role: 'teacher' }}>
      <SocketProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/account" element={<p>내 계정 도착</p>} />
          </Routes>
        </MemoryRouter>
      </SocketProvider>
    </TestAuthProvider>
  )
  await userEvent.click(screen.getByRole('button', { name: 'EFTI 성향기록' }))
  await userEvent.click(screen.getByRole('button', { name: '기록 입력' }))
  await userEvent.click(screen.getByRole('button', { name: '내 계정으로' }))
  expect(screen.getByText('저장하지 않은 내용이 있어요')).toBeInTheDocument()
  expect(screen.queryByText('내 계정 도착')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '계속' }))
  expect(await screen.findByText('내 계정 도착')).toBeInTheDocument()
})
