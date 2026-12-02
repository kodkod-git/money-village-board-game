import HomeSection from './HomeSection'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './AboutSection.module.css'

/** ABT-01 머니빌리지란? — 소개 페이지 첫 섹션이라 제목이 h1이다. */
export default function AboutSection({ whatIs }) {
  return (
    <HomeSection title={whatIs.title} headingLevel={1}>
      <div className={styles.grid}>
        <div className={styles.photo}>
          <ImageOrPlaceholder image={whatIs.image} loading="eager" />
        </div>
        <div className={styles.body}>
          {whatIs.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </div>
    </HomeSection>
  )
}
