import useBodyClass from '../../hooks/useBodyClass'
import ui from './account.module.css'
import styles from './AuthShell.module.css'

// 로그인·회원가입·비밀번호 찾기·이메일 인증 화면의 공통 틀.
// home-mode로 게임 프레임을 벗어나고, admin-theme으로 관리자 화면과 같은 색을 쓴다.
export default function AuthShell({ title, subtitle, footer, children }) {
  useBodyClass('home-mode')
  return (
    <main className={`admin-theme ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </header>
      {children && <div className={ui.box}>{children}</div>}
      {footer && <div className={styles.footer}>{footer}</div>}
    </main>
  )
}
