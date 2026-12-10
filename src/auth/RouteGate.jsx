import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from './AuthProvider'
import { useClassPass } from './ClassPassProvider'
import styles from '../pages/NameInput.module.css'
import gateStyles from './RouteGate.module.css'

// 화면 이동 처리용 잠금. 실제 차단은 서버(정책 미들웨어·수업 범위 확인)가 한다.
//   member         로그인 필요 → 아니면 /login?next=
//   classOrMember  로그인 또는 학생 입장권 → 아니면 QR 안내

function currentPath(location) {
  return `${location.pathname}${location.search}`
}

export function JoinRequired({ message = '선생님이 보여 주는 QR을 찍어 주세요' }) {
  useBodyClass('onboarding-mode')
  const location = useLocation()
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>수업 QR이 필요해요</h1>
        <p className={styles.subtitle}>{message}</p>
      </div>
      <div className={styles.card}>
        <Link className={gateStyles.loginLink} to={`/login?next=${encodeURIComponent(currentPath(location))}`}>
          선생님이신가요? 로그인
        </Link>
      </div>
    </div>
  )
}

export default function RouteGate({ level, children }) {
  const { user, loading } = useAuth()
  const { classPass, loading: passLoading } = useClassPass()
  const location = useLocation()

  if (loading || (level === 'classOrMember' && passLoading)) return null
  if (user) return children
  if (level === 'classOrMember' && classPass) return children
  if (level === 'member') {
    return <Navigate to={`/login?next=${encodeURIComponent(currentPath(location))}`} replace />
  }
  return <JoinRequired />
}

// /join: QR 주소의 t(입장 토큰)를 먼저 입장권 쿠키로 바꾸고, 주소에서 t를 지운 뒤 이어 간다.
export function JoinGate({ children }) {
  const [searchParams] = useSearchParams()
  const { redeem } = useClassPass()
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const token = searchParams.get('t')
  const [error, setError] = useState('')
  const handledToken = useRef(null)

  useEffect(() => {
    if (!token || handledToken.current === token) return
    handledToken.current = token
    setError('')
    redeem(token).then(result => {
      if (!result.ok) {
        setError(result.error)
        return
      }
      const params = new URLSearchParams(searchParams)
      params.delete('t')
      const query = params.toString()
      navigate(`${location.pathname}${query ? `?${query}` : ''}`, { replace: true })
    })
  }, [token, redeem, navigate, location.pathname, searchParams])

  if (error && !user) return <JoinRequired message={error} />
  if (token && !error) return null
  return <RouteGate level="classOrMember">{children}</RouteGate>
}
