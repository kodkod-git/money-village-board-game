import { Link } from 'react-router-dom'
import styles from './StageSummary.module.css'

/** MAIN04 과정 요약 4칸. 단원 이름은 커리큘럼 페이지에서만 보여준다. */
export default function StageSummary({ stages, to }) {
  return (
    <ol className={styles.list}>
      {stages.map((stage, i) => (
        <li key={stage.key}>
          <Link to={to} className={styles.card}>
            <span className={styles.step}>STEP {i + 1}</span>
            <strong className={styles.name}>{stage.name}</strong>
            <span className={styles.summary}>{stage.summary}</span>
          </Link>
        </li>
      ))}
    </ol>
  )
}
