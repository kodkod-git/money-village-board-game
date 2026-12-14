import { Link } from 'react-router-dom'
import useBodyClass from '../../hooks/useBodyClass'
import { SIGNUP_READY } from '../../../shared/legalVersions.js'
import styles from './Legal.module.css'

// 긴 문서라 앱 공통 폰 프레임을 벗어나 홈페이지처럼 페이지 전체를 스크롤한다.
export default function LegalLayout({ title, version, children }) {
  useBodyClass('home-mode')
  return (
    <main className={styles.page}>
      <article className={styles.doc}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.meta}>버전 {version} · 시행일 {version}</p>
        {!SIGNUP_READY && <p className={styles.draft}>초안 — 전문가 검토 전</p>}
        {children}
        <p className={styles.back}><Link to="/">홈으로</Link></p>
      </article>
    </main>
  )
}
