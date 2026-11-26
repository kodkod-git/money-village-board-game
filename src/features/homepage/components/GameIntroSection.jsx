import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import styles from './GameIntroSection.module.css'

export default function GameIntroSection({ gameIntro }) {
  return (
    <section id="game" className={layout.section}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{gameIntro.title}</h2>
        <p className={layout.sectionSubtitle}>{gameIntro.subtitle}</p>
        <ol className={styles.steps}>
          {gameIntro.steps.map((step, i) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.number} aria-hidden="true">{i + 1}</span>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepText}>{step.description}</p>
            </li>
          ))}
        </ol>
        <Link to={gameIntro.cta.to} className={styles.cta}>
          {gameIntro.cta.label}
        </Link>
      </div>
    </section>
  )
}
