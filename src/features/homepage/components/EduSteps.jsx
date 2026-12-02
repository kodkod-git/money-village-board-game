import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './EduSteps.module.css'

/** ABT-02 교육 방식 4단계. 아이콘은 content/about.js의 icon.src만 바꾸면 된다. */
export default function EduSteps({ steps }) {
  return (
    <ol className={styles.list}>
      {steps.map((step) => (
        <li key={step.title} className={styles.step}>
          <div className={styles.icon}>
            <ImageOrPlaceholder image={step.icon} />
          </div>
          <h3 className={styles.title}>{step.title}</h3>
          <p className={styles.description}>{step.description}</p>
        </li>
      ))}
    </ol>
  )
}
