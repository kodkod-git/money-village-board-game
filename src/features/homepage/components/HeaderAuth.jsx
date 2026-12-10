import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth, isStaffRole } from '../../../auth/AuthProvider'
import styles from './HeaderAuth.module.css'

// 홈페이지 헤더 오른쪽: 비로그인 "로그인", 로그인 시 이름 메뉴(관리자 화면·로그아웃).
// 회원가입 버튼은 2단계(동의 절차)에서 추가한다.
export default function HeaderAuth({ onNavigate }) {
  const { user, loading, logout } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  if (loading) return null

  if (!user) {
    return (
      <Link to={`/login?next=${encodeURIComponent(pathname)}`} className={styles.loginLink} onClick={onNavigate}>
        로그인
      </Link>
    )
  }

  const name = user.displayName || user.username || user.email
  return (
    <div className={styles.account}>
      <button type="button" className={styles.nameBtn} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {name}
      </button>
      {open && (
        <ul className={styles.menu}>
          {isStaffRole(user.role) && (
            <li><Link to="/admin" className={styles.menuItem} onClick={onNavigate}>관리자 화면</Link></li>
          )}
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
