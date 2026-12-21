import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthShell from '../components/account/AuthShell'
import ui from '../components/account/account.module.css'
import { postJson } from '../auth/postJson'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const result = await postJson('/api/auth/password-reset/request', { email: email.trim() })
    setBusy(false)
    if (result.ok) setDone(true)
    else setError(result.data?.error ?? '요청하지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  return (
    <AuthShell
      title="비밀번호 찾기"
      subtitle="계정에 등록하고 인증한 이메일을 입력해 주세요"
      footer={<p className={ui.hint}><Link to="/login">로그인으로 돌아가기</Link></p>}
    >
      <form className={ui.form} onSubmit={handleSubmit}>
        {done ? (
          <p role="status" className={ui.notice}>가입된 인증 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요</p>
        ) : (
          <>
            <div className={ui.field}>
              <label className={ui.label} htmlFor="forgot-email">이메일</label>
              <input
                id="forgot-email"
                className={ui.input}
                type="email"
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            {error && <p className={ui.error} role="alert">{error}</p>}
            <button type="submit" className={ui.primaryBtn} disabled={busy}>재설정 메일 받기</button>
          </>
        )}
        <p className={`${ui.hint} ${ui.centered}`}>아이디로만 로그인하는 계정은 관리자에게 문의해 주세요</p>
      </form>
    </AuthShell>
  )
}
