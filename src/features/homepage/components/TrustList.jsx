import styles from './TrustList.module.css'

/** ABT-05 신뢰 근거. 특허 번호는 가린 문자열 그대로, 진행 이력에는 기관 이름을 쓰지 않는다. */
export default function TrustList({ patents, history }) {
  const groups = [
    { title: '특허', items: patents },
    { title: '진행 이력', items: history },
  ].filter((group) => group.items.length > 0)

  return (
    <div className={styles.groups}>
      {groups.map((group) => (
        <div key={group.title} className={styles.group}>
          <h3 className={styles.title}>{group.title}</h3>
          <ul className={styles.items}>
            {group.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
