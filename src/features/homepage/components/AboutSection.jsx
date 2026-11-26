import layout from '../homeLayout.module.css'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './AboutSection.module.css'

export default function AboutSection({ about }) {
  return (
    <section id="about" className={layout.section}>
      <div className={layout.container}>
        <p className={styles.eyebrow}>{about.eyebrow}</p>
        <h2 className={styles.title}>
          {about.titleLines.map((line, i) => (
            <span key={line} className={styles.titleLine}>
              {line}
              {i < about.titleLines.length - 1 && <br />}
            </span>
          ))}
        </h2>
        <p className={layout.sectionSubtitle}>{about.subtitle}</p>

        <div className={styles.photo}>
          <ImageOrPlaceholder image={about.image} />
        </div>

        <div className={styles.intro}>
          <h3 className={styles.introTitle}>{about.introTitle}</h3>
          <div className={styles.introBody}>
            {about.introBody.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
