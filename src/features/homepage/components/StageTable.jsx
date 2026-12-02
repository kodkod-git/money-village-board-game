import { useState } from 'react'
import styles from './StageTable.module.css'

/**
 * CUR-02 4단계 과정. PC(≥1024px)는 표, 그보다 좁으면 펼침 카드.
 * 두 형태를 모두 그리고 CSS 미디어쿼리로 하나만 보여 준다.
 */
export default function StageTable({ stages }) {
  const [openKeys, setOpenKeys] = useState(() => new Set())

  function toggle(key) {
    setOpenKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">단계</th>
            <th scope="col">과정</th>
            <th scope="col">내용</th>
            <th scope="col">단원</th>
          </tr>
        </thead>
        <tbody>
          {stages.map((stage, i) => (
            <tr key={stage.key}>
              <td>{i + 1}단계</td>
              <th scope="row">{stage.name}</th>
              <td>{stage.summary}</td>
              <td>{stage.units.join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className={styles.cards}>
        {stages.map((stage, i) => {
          const open = openKeys.has(stage.key)
          const panelId = `stage-units-${stage.key}`
          return (
            <li key={stage.key} className={styles.card}>
              <button
                type="button"
                className={styles.cardHead}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggle(stage.key)}
              >
                <span className={styles.cardStep}>{i + 1}단계</span>
                <strong className={styles.cardName}>{stage.name}</strong>
                <span className={styles.cardSummary}>{stage.summary}</span>
                <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true" />
              </button>
              {open && (
                <ul id={panelId} className={styles.units}>
                  {stage.units.map((unit) => (
                    <li key={unit}>{unit}</li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
