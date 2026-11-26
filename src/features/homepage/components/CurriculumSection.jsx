import layout from '../homeLayout.module.css'
import styles from './CurriculumSection.module.css'

export default function CurriculumSection({ curriculum }) {
  return (
    <section id="curriculum" className={`${layout.section} ${styles.section}`}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{curriculum.title}</h2>
        <p className={layout.sectionSubtitle}>{curriculum.subtitle}</p>
        <ul className={styles.grid}>
          {curriculum.items.map((item) => (
            <li key={item.key} className={styles.card}>
              <span className={styles.icon} aria-hidden="true">{item.icon}</span>
              <h3 className={styles.cardTitle}>{item.title}</h3>
              <p className={styles.cardText}>{item.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
