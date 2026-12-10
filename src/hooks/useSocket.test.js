import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('socket.io-client', () => {
  const socket = {
    on: vi.fn(), off: vi.fn(), emit: vi.fn(),
    disconnect: vi.fn(), connect: vi.fn(), connected: true, id: 'mock-id',
  }
  return { io: vi.fn(() => socket) }
})

import useSocket, { reconnectSharedSocket } from './useSocket'

describe('useSocket', () => {
  it('socket과 isConnected를 반환한다', () => {
    const { result } = renderHook(() => useSocket())
    expect(result.current.socket).toBeDefined()
    expect(result.current.isConnected).toBe(true)
  })
})

describe('reconnectSharedSocket', () => {
  it('공유 소켓을 끊었다가 다시 연결한다 (새 쿠키로 신원 갱신)', async () => {
    const { io } = await import('socket.io-client')
    renderHook(() => useSocket())
    const socket = io.mock.results[0].value
    reconnectSharedSocket()
    expect(socket.disconnect).toHaveBeenCalled()
    expect(socket.connect).toHaveBeenCalled()
  })
})
