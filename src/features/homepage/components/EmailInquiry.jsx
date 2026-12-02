import { toast } from '../../../utils/toast'
import { buildInquiryMail, buildMailtoHref } from '../mailto'
import layout from '../homeLayout.module.css'
import styles from './EmailInquiry.module.css'

const COPIED = '이메일 주소를 복사했어요.'
const COPY_MANUALLY = '주소를 길게 눌러 복사해 주세요.'

/** 문의 이메일 안내. type이 'curriculum'이면 상세 커리큘럼 요청 양식으로 채운다. */
export default function EmailInquiry({ email, template, type, notice }) {
  const href = buildMailtoHref(email, buildInquiryMail(template, type))

  async function copyAddress() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(email)
      toast(COPIED)
    } catch {
      toast(COPY_MANUALLY)
    }
  }

  return (
    <div className={styles.box}>
      <p className={styles.label}>문의 메일</p>
      <p className={styles.email}>{email}</p>
      <div className={layout.ctaRow}>
        <a href={href} className={`${layout.button} ${layout.buttonPrimary}`}>메일 보내기</a>
        <button type="button" className={`${layout.button} ${layout.buttonSecondary}`} onClick={copyAddress}>
          주소 복사
        </button>
      </div>
      <p className={styles.notice}>{notice}</p>
    </div>
  )
}
