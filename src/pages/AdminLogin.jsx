import { useState } from 'react'
import BackButton from '../components/BackButton'
import useBodyClass from '../hooks/useBodyClass'
import styles from './NameInput.module.css'
import loginStyles from './AdminLogin.module.css'

// 팀코드 입력·이름 입력 화면과 같은 폰 프레임(onboarding-mode)과 CSS를 쓴다.
// 에러·안내 문구만 이 화면 전용 스타일이다.
export default function AdminLogin({ onLogin }) {
  useBodyClass('onboarding-mode')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? '오류가 발생했습니다')
        return
      }
      onLogin(data.token, { username: data.username, isSuper: data.isSuper })
    } catch {
      setError('서버에 연결하지 못했습니다')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.page}>
      <BackButton />
      <div className={styles.header}>
        <h1 className={styles.title}>관리자</h1>
        <p className={styles.subtitle}>선생님 계정으로 로그인해주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="admin-username">아이디</label>
          <input
            id="admin-username"
            className={styles.input}
            placeholder="아이디"
            autoComplete="username"
            value={username}
            onChange={e => setUsername(e.target.value)}
          />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="admin-password">비밀번호</label>
          <input
            id="admin-password"
            className={styles.input}
            type="password"
            placeholder="비밀번호"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </div>
        {error && <p className={loginStyles.error}>{error}</p>}
        <button type="submit" className={styles.gradBtn} disabled={busy}>로그인하기</button>
        <p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>
      </form>
    </div>
  )
}
