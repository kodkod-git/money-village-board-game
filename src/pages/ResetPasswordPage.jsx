import { useState } from 'react'
import { Link } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { postJson } from '../auth/postJson'
import useTokenFromUrl from '../auth/useTokenFromUrl'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

const MIN_PASSWORD_LENGTH = 8

export default function ResetPasswordPage() {
  useBodyClass('onboarding-mode')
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
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>비밀번호를 바꿨어요</h1>
          <p className={styles.subtitle}>새 비밀번호로 로그인해 주세요</p>
        </div>
        <div className={styles.card}>
          <Link className={styles.gradBtn} to="/login">로그인하기</Link>
        </div>
      </div>
    )
  }

  if (status === 'expired') {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>링크가 만료되었어요</h1>
          <p className={styles.subtitle}>재설정 링크는 30분 동안, 한 번만 쓸 수 있어요</p>
        </div>
        <div className={styles.card}>
          <Link className={styles.gradBtn} to="/forgot-password">재설정 메일 다시 받기</Link>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>새 비밀번호 정하기</h1>
        <p className={styles.subtitle}>8자 이상으로 정해 주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="reset-password">새 비밀번호</label>
          <input id="reset-password" className={styles.input} type="password" autoComplete="new-password"
            value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="reset-password-confirm">새 비밀번호 확인</label>
          <input id="reset-password-confirm" className={styles.input} type="password" autoComplete="new-password"
            value={confirm} onChange={e => setConfirm(e.target.value)} />
        </div>
        {error && <p className={loginStyles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.gradBtn} disabled={busy}>비밀번호 바꾸기</button>
      </form>
    </div>
  )
}
