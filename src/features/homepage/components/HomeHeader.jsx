import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import styles from './HomeHeader.module.css'

export default function HomeHeader({ navItems, actions }) {
  const [menuOpen, setMenuOpen] = useState(false)

  // 모바일 메뉴가 열려 있는 동안만 배경 스크롤을 잠그고 ESC로 닫을 수 있게 한다.
  useEffect(() => {
    if (!menuOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    // 뷰포트가 데스크톱 폭으로 넓어지면 햄버거가 사라지므로 메뉴 상태도 닫는다.
    let desktop = null
    function handleDesktopChange(event) {
      if (event.matches) setMenuOpen(false)
    }
    if (typeof window.matchMedia === 'function') {
      desktop = window.matchMedia('(min-width: 1024px)')
      desktop.addEventListener('change', handleDesktopChange)
    }
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', handleKeyDown)
      if (desktop) desktop.removeEventListener('change', handleDesktopChange)
    }
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a href="#top" className={styles.logo} onClick={closeMenu}>
          <img src="/icons/logo-dice.svg" alt="" className={styles.logoIcon} />
          <span>머니빌리지</span>
        </a>

        <button
          type="button"
          className={styles.menuToggle}
          aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'}
          aria-expanded={menuOpen}
          aria-controls="home-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className={styles.bar} />
          <span className={styles.bar} />
          <span className={styles.bar} />
        </button>

        <div id="home-menu" className={`${styles.menu} ${menuOpen ? styles.menuOpen : ''}`}>
          <nav aria-label="주요 메뉴">
            <ul className={styles.navList}>
              {navItems.map((item) => (
                <li key={item.href}>
                  <a href={item.href} className={styles.navLink} onClick={closeMenu}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className={styles.actions}>
            <Link to={actions.admin.to} className={styles.adminLink}>
              {actions.admin.label}
            </Link>
            <Link to={actions.start.to} className={styles.startBtn}>
              {actions.start.label}
            </Link>
          </div>
        </div>
      </div>
    </header>
  )
}
