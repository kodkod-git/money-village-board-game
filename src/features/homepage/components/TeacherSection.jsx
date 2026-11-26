import layout from '../homeLayout.module.css'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './TeacherSection.module.css'

export default function TeacherSection({ teachers }) {
  return (
    <section id="teachers" className={layout.section}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{teachers.title}</h2>
        <p className={layout.sectionSubtitle}>{teachers.subtitle}</p>
        <ul className={styles.grid}>
          {teachers.items.map((teacher, i) => (
            <li key={i} className={styles.card}>
              <div className={styles.photo}>
                <ImageOrPlaceholder image={teacher.image} />
              </div>
              <h3 className={styles.name}>{teacher.name}</h3>
              <p className={styles.role}>{teacher.role}</p>
              {teacher.instagram && (
                <a
                  href={teacher.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${teacher.name} 인스타그램 (새 창)`}
                  className={styles.instagram}
                >
                  INSTAGRAM <span aria-hidden="true">↗</span>
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
