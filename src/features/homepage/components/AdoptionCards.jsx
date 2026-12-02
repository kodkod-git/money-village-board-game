import styles from './AdoptionCards.module.css'

/** 도입 방식 카드 3장. summary: 메인 요약(MAIN05), detail: 문의 페이지(CON-01). 가격은 쓰지 않는다. */
export default function AdoptionCards({ items, variant = 'summary' }) {
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.key} className={styles.card}>
          <h3 className={styles.title}>{item.title}</h3>
          <p className={styles.summary}>{item.summary}</p>
          {variant === 'detail' && (
            <ul className={styles.details}>
              {item.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}
