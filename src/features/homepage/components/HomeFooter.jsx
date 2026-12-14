import layout from '../homeLayout.module.css'
import styles from './HomeFooter.module.css'

export default function HomeFooter({ footer, email }) {
  const details = [
    { label: '대표자', value: footer.ceo },
    { label: '사업자등록번호', value: footer.businessNumber },
    { label: '주소', value: footer.address },
    { label: '전화', value: footer.phone },
    { label: '이메일', value: email, href: `mailto:${email}` },
  ].filter((detail) => detail.value)

  return (
    <footer className={styles.footer}>
      <div className={layout.container}>
        {footer.companyName && <p className={styles.name}>{footer.companyName}</p>}
        {details.length > 0 && (
          <dl className={styles.details}>
            {details.map((detail) => (
              <div key={detail.label} className={styles.detail}>
                <dt>{detail.label}</dt>
                <dd>{detail.href ? <a href={detail.href}>{detail.value}</a> : detail.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <nav className={styles.legal} aria-label="약관">
          <a href="/terms">이용약관</a>
          <span aria-hidden="true"> · </span>
          <a href="/privacy">개인정보 처리방침</a>
        </nav>
        {footer.patent && <p className={styles.patent}>{footer.patent}</p>}
        {footer.copyright && <p className={styles.copyright}>{footer.copyright}</p>}
      </div>
    </footer>
  )
}
