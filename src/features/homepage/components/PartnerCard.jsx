import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './PartnerCard.module.css'

/** ABT-06 운영 파트너. 로고가 아직 없으면 로고 자리 자체를 숨긴다. */
export default function PartnerCard({ partner }) {
  return (
    <div className={styles.card}>
      {partner.logo?.src && (
        <div className={styles.logo}>
          <ImageOrPlaceholder image={partner.logo} />
        </div>
      )}
      <div>
        <h3 className={styles.name}>{partner.name}</h3>
        <p className={styles.description}>{partner.description}</p>
      </div>
    </div>
  )
}
