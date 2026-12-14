// 메일 발송기. 운영은 Resend HTTP API, 개발·테스트는 보내지 않고 sent에 쌓는다.
// 호출하는 쪽은 항상 mailer.send(...)로 부른다 (테스트가 send를 바꿔 끼울 수 있게).
const RESEND_URL = 'https://api.resend.com/emails'

// Resend가 응답하지 않으면 요청이 계속 매달리지 않도록 끊는다. 끊기면 호출한 쪽이 발송 실패로 처리한다.
const SEND_TIMEOUT_MS = 10_000

export function createMailer({ config, fetchImpl = globalThis.fetch, log = console.log, timeoutMs = SEND_TIMEOUT_MS }) {
  const sent = []

  async function send({ to, subject, text, html }) {
    if (config.mode === 'memory') {
      sent.push({ to, subject, text, html })
      log(`[mail] to=${to} subject=${subject}\n${text}`)
      return
    }
    const res = await fetchImpl(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    // 응답 본문은 로그에 남기지 않는다. 상태 코드만 알린다.
    if (!res.ok) throw Object.assign(new Error(`Resend responded ${res.status}`), { status: res.status })
  }

  return { send, sent }
}
