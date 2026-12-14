import styles from './Legal.module.css'

// 운영자가 채워야 하는 빈칸. 이 문구가 남아 있으면 가입을 열 수 없다 (legal.test.jsx).
export const BLANK_MARK = '운영자 입력 필요'

export default function Blank({ children }) {
  return <mark className={styles.blank}>【{BLANK_MARK}: {children}】</mark>
}
