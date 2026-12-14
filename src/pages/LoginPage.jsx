import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import BackButton from '../components/BackButton'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from '../auth/AuthProvider'
import useSignupConfig from '../auth/useSignupConfig'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

// 같은 사이트 경로만 돌아갈 곳으로 받는다 (외부 주소로 보내는 피싱 방지).
export function safeNextPath(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  // 제어문자(탭·줄바꿈 등)나 역슬래시가 있으면 브라우저가 //로 해석할 수 있어 거부한다.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\]/.test(next)) return '/'
  return next
}

// 팀코드·이름 입력과 같은 폰 프레임(onboarding-mode)을 쓴다.
export default function LoginPage() {
  useBodyClass('onboarding-mode')
  const { login } = useAuth()
  const { signupEnabled } = useSignupConfig()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const next = safeNextPath(searchParams.get('next'))
  const [loginValue, setLoginValue] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const result = await login({ login: loginValue, password, remember })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    navigate(next, { replace: true })
  }

  return (
    <div className={styles.page}>
      <BackButton />
      <div className={styles.header}>
        <h1 className={styles.title}>로그인</h1>
        <p className={styles.subtitle}>머니빌리지 계정으로 로그인해주세요</p>
      </div>
      <form className={styles.card} onSubmit={handleSubmit}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="login-id">아이디 또는 이메일</label>
          <input
            id="login-id"
            className={styles.input}
            placeholder="아이디 또는 이메일"
            autoComplete="username"
            value={loginValue}
            onChange={e => setLoginValue(e.target.value)}
          />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="login-password">비밀번호</label>
          <input
            id="login-password"
            className={styles.input}
            type="password"
            placeholder="비밀번호"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </div>
        <label className={loginStyles.remember}>
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          로그인 상태 유지
        </label>
        {error && <p className={loginStyles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.gradBtn} disabled={busy}>로그인하기</button>
        <p className={loginStyles.hint}><Link to="/forgot-password">비밀번호를 잊었어요</Link></p>
        {signupEnabled
          ? <p className={loginStyles.hint}>처음이신가요? <Link to="/signup">회원가입</Link></p>
          : <p className={loginStyles.hint}>계정은 마스터 관리자에게 요청해주세요</p>}
        <p className={loginStyles.hint}><a href="/terms">이용약관</a> · <a href="/privacy">개인정보 처리방침</a></p>
      </form>
    </div>
  )
}
