import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthShell from '../components/account/AuthShell'
import ui from '../components/account/account.module.css'
import { postJson } from '../auth/postJson'
import useTokenFromUrl from '../auth/useTokenFromUrl'

const MIN_PASSWORD_LENGTH = 8

export default function ResetPasswordPage() {
  const token = useTokenFromUrl()
  const [status, setStatus] = useState(token ? 'form' : 'expired') // form | done | expired
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 해요`)
    if (password !== confirm) return setError('두 비밀번호가 달라요')
    setBusy(true)
    const result = await postJson('/api/auth/password-reset/confirm', { token, newPassword: password })
    setBusy(false)
    if (result.ok) return setStatus('done')
    if (result.data?.code === 'INVALID_TOKEN') return setStatus('expired')
    setError(result.data?.error ?? '비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  if (status === 'done') {
    return (
      <AuthShell title="비밀번호를 바꿨어요" subtitle="새 비밀번호로 로그인해 주세요">
        <Link className={ui.primaryBtn} to="/login">로그인하기</Link>
      </AuthShell>
    )
  }

  if (status === 'expired') {
    return (
      <AuthShell title="링크가 만료되었어요" subtitle="재설정 링크는 30분 동안, 한 번만 쓸 수 있어요">
        <Link className={ui.primaryBtn} to="/forgot-password">재설정 메일 다시 받기</Link>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="새 비밀번호 정하기" subtitle="8자 이상으로 정해 주세요">
      <form className={ui.form} onSubmit={handleSubmit}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="reset-password">새 비밀번호</label>
          <input id="reset-password" className={ui.input} type="password" autoComplete="new-password"
            value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="reset-password-confirm">새 비밀번호 확인</label>
          <input id="reset-password-confirm" className={ui.input} type="password" autoComplete="new-password"
            value={confirm} onChange={e => setConfirm(e.target.value)} />
        </div>
        {error && <p className={ui.error} role="alert">{error}</p>}
        <button type="submit" className={ui.primaryBtn} disabled={busy}>비밀번호 바꾸기</button>
      </form>
    </AuthShell>
  )
}
