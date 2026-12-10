import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ClassQRModal from './ClassQRModal'

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,fake') },
}))

const SIGNED_URL = 'http://localhost/join?classId=class-abc-123&t=class-abc-123.1765378800.sig'

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: () => Promise.resolve({ url: SIGNED_URL, expiresAt: '2026-12-10T15:00:00.000Z' }),
  })
})

describe('ClassQRModal', () => {
  it('수업 이름을 제목에 보여준다', () => {
    render(<ClassQRModal classId="class-1" name="3학년 2반" onClose={vi.fn()} />)
    expect(screen.getByText('3학년 2반 수업 QR 코드')).toBeInTheDocument()
  })

  it('닫기 버튼 클릭 시 onClose를 호출한다', async () => {
    const onClose = vi.fn()
    render(<ClassQRModal classId="class-1" name="3학년 2반" onClose={onClose} />)
    await userEvent.click(screen.getByLabelText('닫기'))
    expect(onClose).toHaveBeenCalled()
  })

  it('서버가 서명한 입장 주소로 QR을 만든다', async () => {
    const QRCode = (await import('qrcode')).default
    render(<ClassQRModal classId="class-abc-123" name="3학년 2반" onClose={vi.fn()} />)
    await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith(SIGNED_URL, expect.anything()))
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/classes/class-abc-123/join-link', { credentials: 'same-origin' })
    expect(screen.getByText('오늘 자정까지 쓸 수 있어요')).toBeInTheDocument()
  })

  it('주소를 받지 못하면 안내 문구', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) })
    render(<ClassQRModal classId="class-abc-123" name="3학년 2반" onClose={vi.fn()} />)
    expect(await screen.findByText('QR을 만들지 못했어요. 다시 시도해 주세요')).toBeInTheDocument()
  })
})
