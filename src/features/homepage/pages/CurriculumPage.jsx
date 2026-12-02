import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import HomeSection from '../components/HomeSection'
import StageTable from '../components/StageTable'
import { CURRICULUM_INTRO, OVERVIEW, STAGES, DETAIL_CTA } from '../content/curriculum'
import styles from './CurriculumPage.module.css'

export default function CurriculumPage() {
  return (
    <HomeSection title={CURRICULUM_INTRO.title} subtitle={CURRICULUM_INTRO.subtitle} headingLevel={1}>
      <ul className={styles.overview} aria-label="대상과 운영">
        {OVERVIEW.map((item) => (
          <li key={item.label} className={styles.overviewItem}>
            <span className={styles.overviewLabel}>{item.label}</span>
            <strong className={styles.overviewValue}>{item.value}</strong>
          </li>
        ))}
      </ul>

      <div className={styles.stages}>
        <StageTable stages={STAGES} />
      </div>

      <div className={`${layout.ctaRow} ${styles.cta}`}>
        <Link to={DETAIL_CTA.to} className={`${layout.button} ${layout.buttonPrimary}`}>
          {DETAIL_CTA.label}
        </Link>
      </div>
    </HomeSection>
  )
}
