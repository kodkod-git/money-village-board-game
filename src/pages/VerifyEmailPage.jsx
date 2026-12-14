import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from '../auth/AuthProvider'
import { postJson } from '../auth/postJson'
import useTokenFromUrl from '../auth/useTokenFromUrl'
import styles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'

const TITLES = {
  pending: ['이메일 확인 중', '잠시만 기다려 주세요'],
  ok: ['이메일을 인증했어요', '이제 비밀번호를 잊었을 때 이 주소로 재설정할 수 있어요'],
  expired: ['링크가 만료되었어요', '인증 링크는 24시간 동안, 한 번만 쓸 수 있어요'],
  taken: ['이미 다른 계정이 쓰는 주소예요', '다른 이메일 주소로 다시 시도해 주세요'],
  invalid: ['링크가 올바르지 않아요', '메일의 링크를 다시 눌러 주세요'],
  retry: ['잠시 후 다시 시도해 주세요', '링크는 아직 쓰이지 않았어요. 잠시 뒤 메일의 링크를 다시 눌러 주세요'],
}

// 요청 제한·서버 오류·네트워크 오류는 토큰이 쓰이지 않았으므로 만료와 구분한다.
const isTemporaryFailure = status => status === 0 || status === 429 || status >= 500

export default function VerifyEmailPage() {
  useBodyClass('onboarding-mode')
  const token = useTokenFromUrl()
  const { user, refresh } = useAuth()
  const [status, setStatus] = useState(token ? 'pending' : 'invalid')
  const [resendMessage, setResendMessage] = useState('')
  const [signupCompleted, setSignupCompleted] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    // 개발 모드(StrictMode)에서 두 번 실행돼도 한 번만 보낸다. 토큰은 한 번만 쓸 수 있다.
    if (!token || started.current) return
    started.current = true
    postJson('/api/auth/email/verify', { token }).then(result => {
      if (result.ok) {
        setSignupCompleted(Boolean(result.data?.signupCompleted))
        setStatus('ok')
        refresh?.()
      } else if (result.status === 409) {
        setStatus('taken')
      } else if (isTemporaryFailure(result.status)) {
        setStatus('retry')
      } else {
        setStatus('expired')
      }
    })
  }, [token, refresh])

  async function handleResend() {
    const result = await postJson('/api/auth/email/verify/send')
    setResendMessage(result.ok ? '메일을 보냈어요. 메일함을 확인해 주세요' : (result.data?.error ?? '메일을 보내지 못했어요'))
  }

  const [title, subtitle] = status === 'ok' && signupCompleted
    ? ['가입이 끝났어요', '다시 로그인해 주세요']
    : TITLES[status]
  const canResend = Boolean(user) && (status === 'expired' || status === 'invalid')

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      {status !== 'pending' && (
        <div className={styles.card}>
          {canResend && <button type="button" className={styles.gradBtn} onClick={handleResend}>인증 메일 다시 보내기</button>}
          {resendMessage && <p role="status">{resendMessage}</p>}
          {status === 'ok' && signupCompleted && <p className={loginStyles.hint}><Link to="/login">로그인하기</Link></p>}
          <p className={loginStyles.hint}><Link to="/">홈으로</Link></p>
        </div>
      )}
    </div>
  )
}
