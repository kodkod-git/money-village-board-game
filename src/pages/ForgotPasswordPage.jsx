import { useState } from 'react'
import { Link } from 'react-router-dom'
import BackButton from '../components/BackButton'
import useBodyClass from '../hooks/useBodyClass'
import { postJson } from '../auth/postJson'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

export default function ForgotPasswordPage() {
  useBodyClass('onboarding-mode')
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
    <div className={styles.page}>
      <BackButton />
      <div className={styles.header}>
        <h1 className={styles.title}>비밀번호 찾기</h1>
        <p className={styles.subtitle}>계정에 등록하고 인증한 이메일을 입력해 주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        {done ? (
          <p role="status">가입된 인증 이메일이면 재설정 메일을 보냈어요. 메일함을 확인해 주세요</p>
        ) : (
          <>
            <div className={styles.inputGroup}>
              <label className={styles.label} htmlFor="forgot-email">이메일</label>
              <input
                id="forgot-email"
                className={styles.input}
                type="email"
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            {error && <p className={loginStyles.error} role="alert">{error}</p>}
            <button type="submit" className={styles.gradBtn} disabled={busy}>재설정 메일 받기</button>
          </>
        )}
        <p className={loginStyles.hint}>아이디로만 로그인하는 계정은 관리자에게 문의해 주세요</p>
        <p className={loginStyles.hint}><Link to="/login">로그인으로 돌아가기</Link></p>
      </form>
    </div>
  )
}
