import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth, isStaffRole } from './AuthProvider'
import { useClassPass } from './ClassPassProvider'
import PendingAccount, { pendingOf } from './PendingAccount'
import styles from '../pages/NameInput.module.css'
import gateStyles from './RouteGate.module.css'

// 화면 이동 처리용 잠금. 실제 차단은 서버(정책 미들웨어·수업 범위 확인)가 한다.
//   member          로그인 필요 → 아니면 /login?next=
//   classOrMember   로그인 또는 학생 입장권 → 아니면 QR 안내 (게임 첫 화면, 공식 랭킹)
//   classOrTeacher  교사 이상 또는 학생 입장권 → 회원이면 수업 안내, 비로그인이면 QR 안내 (게임 진행 화면)
//   가입 회원이 인증·재동의 전이면 입장권으로 여는 경우를 빼고 PendingAccount 안내를 보인다.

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

// 로그인한 일반 회원이 입장권 없이 게임 진행 화면에 왔을 때. 이미 로그인했으므로 로그인 링크는 없다.
export function MemberGameNotice() {
  useBodyClass('onboarding-mode')
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>게임은 수업에서 참여해요</h1>
        <p className={styles.subtitle}>선생님이 보여 주는 QR을 찍으면 게임에 들어갈 수 있어요</p>
      </div>
      <div className={styles.card}>
        <Link className={gateStyles.loginLink} to="/ranking">랭킹 보기</Link>
        <Link className={gateStyles.loginLink} to="/">홈으로</Link>
      </div>
    </div>
  )
}

export default function RouteGate({ level, children }) {
  const { user, loading } = useAuth()
  const { classPass, loading: passLoading } = useClassPass()
  const location = useLocation()
  const acceptsPass = level === 'classOrMember' || level === 'classOrTeacher'

  if (loading || (acceptsPass && passLoading)) return null
  // 입장권으로 여는 화면은 로그인 상태와 관계없이 연다 (보호자 휴대폰으로 아이가 참여하는 경우).
  if (acceptsPass && classPass) return children
  const pending = pendingOf(user)
  if (pending) return <PendingAccount reason={pending} />
  if (level === 'classOrTeacher') {
    if (isStaffRole(user?.role)) return children
    return user ? <MemberGameNotice /> : <JoinRequired />
  }
  if (user) return children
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

  if (error && !isStaffRole(user?.role)) return <JoinRequired message={error} />
  if (token && !error) return null
  return <RouteGate level="classOrTeacher">{children}</RouteGate>
}
