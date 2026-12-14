// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { createMailer } from './mailer.js'

const MAIL = { to: 'kim@x.com', subject: '제목', text: '본문 https://a.b/c', html: '<p>본문</p>' }

describe('createMailer', () => {
  it('memory 모드는 보내지 않고 sent에 쌓는다', async () => {
    const log = vi.fn()
    const mailer = createMailer({ config: { mode: 'memory' }, log })
    await mailer.send(MAIL)
    expect(mailer.sent).toEqual([MAIL])
    expect(log).toHaveBeenCalledWith(expect.stringContaining('kim@x.com'))
  })

  it('resend 모드는 Resend API로 보낸다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    const mailer = createMailer({ config: { mode: 'resend', apiKey: 'k1', from: 'MV <a@b.c>' }, fetchImpl })
    await mailer.send(MAIL)
    expect(fetchImpl).toHaveBeenCalledWith('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer k1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'MV <a@b.c>', to: ['kim@x.com'], subject: '제목', text: '본문 https://a.b/c', html: '<p>본문</p>' }),
    })
    expect(mailer.sent).toEqual([])
  })

  it('resend 응답이 2xx가 아니면 상태 코드를 담은 예외', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 422 })
    const mailer = createMailer({ config: { mode: 'resend', apiKey: 'k1', from: 'MV <a@b.c>' }, fetchImpl })
    await expect(mailer.send(MAIL)).rejects.toMatchObject({ status: 422 })
  })
})
