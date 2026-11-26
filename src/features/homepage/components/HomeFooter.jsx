import layout from '../homeLayout.module.css'
import styles from './HomeFooter.module.css'

export default function HomeFooter({ contact }) {
  const details = [
    { label: '전화', value: contact.phone },
    { label: '주소', value: contact.address },
  ].filter((detail) => detail.value)

  return (
    <footer id="contact" className={styles.footer}>
      <div className={layout.container}>
        <p className={styles.name}>{contact.academyName}</p>
        {contact.inquiry && <p className={styles.inquiry}>{contact.inquiry}</p>}
        {details.length > 0 && (
          <dl className={styles.details}>
            {details.map((detail) => (
              <div key={detail.label} className={styles.detail}>
                <dt>{detail.label}</dt>
                <dd>{detail.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className={styles.copyright}>{contact.copyright}</p>
      </div>
    </footer>
  )
}
