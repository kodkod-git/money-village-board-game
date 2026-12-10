import { render, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import QRCodeImage from './QRCodeImage'

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,fake') },
}))
import QRCode from 'qrcode'

beforeEach(() => {
  QRCode.toDataURL.mockClear()
  global.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: () => Promise.resolve({ url: 'http://localhost/join?code=AB12CD&t=c1.1.sig', expiresAt: null }),
  })
})

describe('QRCodeImage', () => {
  it('url을 주면 그대로 QR을 만든다', async () => {
    render(<QRCodeImage url="http://localhost/survey" />)
    await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith('http://localhost/survey', expect.anything()))
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('팀 코드를 주면 서버의 입장 주소로 QR을 만든다', async () => {
    render(<QRCodeImage code="AB12CD" />)
    await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith('http://localhost/join?code=AB12CD&t=c1.1.sig', expect.anything()))
    expect(global.fetch).toHaveBeenCalledWith('/api/rooms/AB12CD/join-link', { credentials: 'same-origin' })
  })

  it('주소를 받지 못하면 QR을 만들지 않는다', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 403, json: () => Promise.resolve({}) })
    render(<QRCodeImage code="AB12CD" />)
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    expect(QRCode.toDataURL).not.toHaveBeenCalled()
  })
})
