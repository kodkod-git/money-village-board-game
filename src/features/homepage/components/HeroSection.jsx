import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import styles from './HeroSection.module.css'

const VARIANT_CLASS = { primary: layout.buttonPrimary, secondary: layout.buttonSecondary }

export default function HeroSection({ hero }) {
  return (
    <section className={styles.hero}>
      <div className={`${styles.blob} ${styles.blobA}`} aria-hidden="true" />
      <div className={`${styles.blob} ${styles.blobB}`} aria-hidden="true" />
      <div className={`${layout.container} ${styles.content}`}>
        <h1 className={styles.title}>{hero.title}</h1>
        <p className={styles.subtitle} lang="en">{hero.subtitle}</p>
        <div className={layout.ctaRow}>
          {hero.ctas.map((cta) => (
            <Link key={cta.to} to={cta.to} className={`${layout.button} ${VARIANT_CLASS[cta.variant] ?? ''}`}>
              {cta.label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
