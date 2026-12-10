import { render, screen, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClassPassProvider, useClassPass } from './ClassPassProvider'

vi.mock('../hooks/useSocket', () => ({ reconnectSharedSocket: vi.fn() }))
import { reconnectSharedSocket } from '../hooks/useSocket'

function Probe() {
  const { classPass, loading, redeem } = useClassPass()
  return (
    <div>
      <p>{loading ? 'loading' : classPass ? `pass:${classPass.classId}` : 'none'}</p>
      <button onClick={() => redeem('tok').then(r => { window.__redeem = r })}>redeem</button>
    </div>
  )
}

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })
}

beforeEach(() => {
  global.fetch = vi.fn()
  window.__redeem = undefined
  reconnectSharedSocket.mockClear()
})

describe('ClassPassProvider', () => {
  it('시작할 때 /api/class-pass/me로 상태를 불러온다', async () => {
    global.fetch.mockReturnValue(json({ classId: 'c1', expiresAt: '2026-12-10T15:00:00.000Z' }))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    expect(await screen.findByText('pass:c1')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith('/api/class-pass/me', { credentials: 'same-origin' })
  })

  it('401이면 입장권 없음', async () => {
    global.fetch.mockReturnValue(json({}, 401))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    expect(await screen.findByText('none')).toBeInTheDocument()
  })

  it('redeem 성공 시 상태를 바꾸고 소켓을 다시 연결한다', async () => {
    global.fetch
      .mockReturnValueOnce(json({}, 401))
      .mockReturnValueOnce(json({ classId: 'c2', expiresAt: '2026-12-10T15:00:00.000Z' }))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    await screen.findByText('none')
    await act(async () => { screen.getByText('redeem').click() })
    expect(await screen.findByText('pass:c2')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenLastCalledWith('/api/class-pass', expect.objectContaining({
      method: 'POST', credentials: 'same-origin', body: JSON.stringify({ token: 'tok' }),
    }))
    expect(reconnectSharedSocket).toHaveBeenCalled()
    expect(window.__redeem.ok).toBe(true)
  })

  it('redeem 실패 시 서버 문구를 돌려준다', async () => {
    global.fetch
      .mockReturnValueOnce(json({}, 401))
      .mockReturnValueOnce(json({ error: 'QR이 만료되었어요', code: 'INVALID_PASS' }, 400))
    render(<ClassPassProvider><Probe /></ClassPassProvider>)
    await screen.findByText('none')
    await act(async () => { screen.getByText('redeem').click() })
    await waitFor(() => expect(window.__redeem).toEqual({ ok: false, error: 'QR이 만료되었어요' }))
  })

  it('공급자 밖에서는 입장권 없음·로딩 끝 기본값을 쓴다', () => {
    render(<Probe />)
    expect(screen.getByText('none')).toBeInTheDocument()
  })
})
