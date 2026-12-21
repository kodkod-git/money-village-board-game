import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AuthShell from '../components/account/AuthShell'
import ui from '../components/account/account.module.css'
import { useAuth } from '../auth/AuthProvider'
import useSignupConfig from '../auth/useSignupConfig'
import styles from './LoginPage.module.css'

// 같은 사이트 경로만 돌아갈 곳으로 받는다 (외부 주소로 보내는 피싱 방지).
export function safeNextPath(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  // 제어문자(탭·줄바꿈 등)나 역슬래시가 있으면 브라우저가 //로 해석할 수 있어 거부한다.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\]/.test(next)) return '/'
  return next
}

export default function LoginPage() {
  const { login } = useAuth()
  const { loading: configLoading, signupEnabled } = useSignupConfig()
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
    <AuthShell
      title="로그인"
      subtitle="머니빌리지 계정으로 로그인해주세요"
      footer={<p className={ui.hint}><a href="/terms">이용약관</a> · <a href="/privacy">개인정보 처리방침</a></p>}
    >
      <form className={ui.form} onSubmit={handleSubmit}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="login-id">아이디 또는 이메일</label>
          <input
            id="login-id"
            className={ui.input}
            placeholder="아이디 또는 이메일"
            autoComplete="username"
            value={loginValue}
            onChange={e => setLoginValue(e.target.value)}
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="login-password">비밀번호</label>
          <input
            id="login-password"
            className={ui.input}
            type="password"
            placeholder="비밀번호"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </div>
        <div className={ui.row}>
          <label className={ui.check}>
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
            로그인 상태 유지
          </label>
          <Link to="/forgot-password" className={ui.link}>비밀번호를 잊었어요</Link>
        </div>
        {error && <p className={ui.error} role="alert">{error}</p>}
        <div className={styles.actions}>
          <button type="submit" className={ui.primaryBtn} disabled={busy}>로그인하기</button>
          {/* 가입이 열렸을 때만 보인다. 확인 중에도 signupEnabled는 false라 숨겨진다. */}
          {signupEnabled && <Link to="/signup" className={ui.secondaryBtn}>회원가입</Link>}
        </div>
        {!configLoading && !signupEnabled && (
          <p className={`${ui.hint} ${ui.centered}`}>계정은 마스터 관리자에게 요청해주세요</p>
        )}
      </form>
    </AuthShell>
  )
}
