import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth, isStaffRole } from '../../../auth/AuthProvider'
import styles from './HeaderAuth.module.css'

// 홈페이지 헤더 오른쪽: 비로그인 "로그인", 로그인 시 이름 메뉴(관리자 화면·로그아웃).
export default function HeaderAuth({ onNavigate }) {
  const { user, loading, logout } = useAuth()
  const { pathname, search } = useLocation()
  const [open, setOpen] = useState(false)
  const [openedAt, setOpenedAt] = useState(pathname)
  const ref = useRef(null)

  // 경로가 바뀌면 메뉴를 닫는다.
  if (openedAt !== pathname) {
    setOpenedAt(pathname)
    setOpen(false)
  }

  // 열려 있는 동안 바깥 클릭·Escape로 닫는다.
  useEffect(() => {
    if (!open) return undefined
    function handleMouseDown(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (loading) return null

  if (!user) {
    return (
      <Link to={`/login?next=${encodeURIComponent(pathname + search)}`} className={styles.loginLink} onClick={onNavigate}>
        로그인
      </Link>
    )
  }

  const name = user.displayName || user.username || user.email
  return (
    <div className={styles.account} ref={ref}>
      <button type="button" className={styles.nameBtn} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {name}
      </button>
      {open && (
        <ul className={styles.menu}>
          {isStaffRole(user.role) && (
            <li><Link to="/admin" className={styles.menuItem} onClick={() => { setOpen(false); onNavigate?.() }}>관리자 화면</Link></li>
          )}
          <li><Link to="/account" className={styles.menuItem} onClick={() => { setOpen(false); onNavigate?.() }}>내 정보</Link></li>
          <li>
            <button
              type="button"
              className={styles.menuItem}
              onClick={async () => { setOpen(false); await logout(); onNavigate?.() }}
            >
              로그아웃
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
