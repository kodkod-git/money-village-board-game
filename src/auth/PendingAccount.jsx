import { useState } from 'react'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from './AuthProvider'
import { postJson } from './postJson'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
import styles from '../pages/NameInput.module.css'
import signupStyles from '../pages/SignupPage.module.css'

async function putJson(url, body) {
  try {
    const res = await fetch(url, {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

function Shell({ title, subtitle, children }) {
  useBodyClass('onboarding-mode')
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      <div className={styles.card}>{children}</div>
    </div>
  )
}

function PendingVerification() {
  const { user, logout } = useAuth()
  const [message, setMessage] = useState('')
  const [fixing, setFixing] = useState(false)
  const [nextEmail, setNextEmail] = useState('')
  const [shownEmail, setShownEmail] = useState(user?.email ?? '')
  const [busy, setBusy] = useState(false)

  async function resend() {
    setBusy(true)
    const result = await postJson('/api/auth/email/verify/send')
    setBusy(false)
    if (result.ok && result.data?.email) setShownEmail(result.data.email)
    setMessage(result.ok ? '메일을 보냈어요. 메일함을 확인해 주세요' : (result.data?.error ?? '메일을 보내지 못했어요'))
  }

  async function fix(e) {
    e.preventDefault()
    setBusy(true)
    const result = await putJson('/api/auth/me/email', { email: nextEmail.trim() })
    setBusy(false)
    if (result.ok) {
      const sentTo = result.data?.pendingEmail ?? nextEmail.trim()
      setShownEmail(sentTo)
      setMessage(`${sentTo}(으)로 인증 메일을 보냈어요. 메일함을 확인해 주세요`)
      setFixing(false)
    } else {
      setMessage(result.data?.error ?? '주소를 바꾸지 못했어요')
    }
  }

  return (
    <Shell title="이메일 인증이 필요해요" subtitle={`${shownEmail}(으)로 보낸 메일의 링크를 눌러 주세요`}>
      <button type="button" className={styles.gradBtn} disabled={busy} onClick={resend}>인증 메일 다시 보내기</button>
      {!fixing && <button type="button" className={signupStyles.linkBtn} disabled={busy} onClick={() => setFixing(true)}>주소 바로잡기</button>}
      {fixing && (
        <form onSubmit={fix}>
          <label>
            <span>새 이메일</span>
            <input type="email" value={nextEmail} onChange={e => setNextEmail(e.target.value)} />
          </label>
          <button type="submit" className={styles.gradBtn} disabled={busy}>이 주소로 보내기</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      <button type="button" onClick={() => logout()}>로그아웃</button>
    </Shell>
  )
}

function PendingConsent() {
  const { refresh, logout } = useAuth()
  const [terms, setTerms] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [error, setError] = useState('')

  async function agree() {
    const result = await postJson('/api/auth/consents', { terms: LEGAL_VERSIONS.terms, privacy: LEGAL_VERSIONS.privacy })
    if (result.ok) await refresh?.()
    else setError(result.data?.error ?? '동의를 저장하지 못했어요')
  }

  return (
    <Shell title="약관이 바뀌었어요" subtitle="바뀐 내용을 확인하고 동의해 주세요">
      <label>
        <input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} />
        [필수] 이용약관
      </label>
      <a href="/terms" target="_blank" rel="noopener noreferrer">이용약관 보기</a>
      <label>
        <input type="checkbox" checked={privacy} onChange={e => setPrivacy(e.target.checked)} />
        [필수] 개인정보 수집·이용
      </label>
      <a href="/privacy" target="_blank" rel="noopener noreferrer">개인정보 처리방침 보기</a>
      {error && <p role="alert">{error}</p>}
      <button type="button" className={styles.gradBtn} disabled={!terms || !privacy} onClick={agree}>동의하고 계속</button>
      <button type="button" onClick={() => logout()}>로그아웃</button>
    </Shell>
  )
}

// 가입 회원이 이메일 인증 전이거나 약관이 바뀐 뒤 동의하기 전일 때 원래 화면 대신 보인다.
export default function PendingAccount({ reason }) {
  return reason === 'consent' ? <PendingConsent /> : <PendingVerification />
}

export function pendingOf(user) {
  if (user?.needsVerification) return 'verify'
  if (user?.needsConsent) return 'consent'
  return null
}
