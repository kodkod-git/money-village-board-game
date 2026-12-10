import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import HeaderAuth from './HeaderAuth'
import styles from './HomeHeader.module.css'

export default function HomeHeader({ navItems, cta }) {
  const { pathname } = useLocation()
  // 메뉴를 연 경로를 기억한다. 경로가 바뀌면 값이 달라져 자동으로 닫힌 상태가 된다.
  const [openedAt, setOpenedAt] = useState(null)
  // 경로가 바뀌면 기억한 값도 지운다. 남겨 두면 뒤로/앞으로 가기로 그 경로에 돌아왔을 때 메뉴가 다시 열린다.
  if (openedAt !== null && openedAt !== pathname) setOpenedAt(null)
  const menuOpen = openedAt === pathname

  const closeMenu = () => setOpenedAt(null)
  const toggleMenu = () => setOpenedAt(menuOpen ? null : pathname)

  // 모바일 메뉴가 열려 있는 동안만 배경 스크롤을 잠그고 ESC로 닫을 수 있게 한다.
  useEffect(() => {
    if (!menuOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event) {
      if (event.key === 'Escape') setOpenedAt(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    // 화면이 태블릿 폭 이상으로 넓어지면 햄버거가 사라지므로 메뉴도 닫는다.
    let wide = null
    function handleWideChange(event) {
      if (event.matches) setOpenedAt(null)
    }
    if (typeof window.matchMedia === 'function') {
      wide = window.matchMedia('(min-width: 768px)')
      wide.addEventListener('change', handleWideChange)
    }
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', handleKeyDown)
      if (wide) wide.removeEventListener('change', handleWideChange)
    }
  }, [menuOpen])

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.logo} onClick={closeMenu}>
          <img src="/icons/logo-dice.svg" alt="" className={styles.logoIcon} />
          <span>머니빌리지</span>
        </Link>

        <button
          type="button"
          className={styles.menuToggle}
          aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'}
          aria-expanded={menuOpen}
          aria-controls="home-menu"
          onClick={toggleMenu}
        >
          <span className={styles.bar} />
          <span className={styles.bar} />
          <span className={styles.bar} />
        </button>

        <div id="home-menu" className={`${styles.menu} ${menuOpen ? styles.menuOpen : ''}`}>
          <nav aria-label="주요 메뉴">
            <ul className={styles.navList}>
              {navItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) => `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`}
                    onClick={closeMenu}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <HeaderAuth onNavigate={closeMenu} />
          <Link to={cta.to} className={styles.ctaBtn} onClick={closeMenu}>
            {cta.label}
          </Link>
        </div>
      </div>
    </header>
  )
}
