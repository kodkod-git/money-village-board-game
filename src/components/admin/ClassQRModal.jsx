import { useEffect, useState } from 'react'
import QRCodeImage from '../QRCodeImage'
import { adminFetch } from '../../utils/adminAuth'
import styles from './ClassQRModal.module.css'

// 수업 QR 주소에는 서버가 서명한 당일 입장권 토큰이 들어간다 (한국 시간 자정까지 유효).
export default function ClassQRModal({ classId, name, onClose }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    adminFetch(`/api/admin/classes/${encodeURIComponent(classId)}/join-link`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(data => { if (!cancelled) setUrl(data.url) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [classId])

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <button className={styles.close} onClick={onClose} aria-label="닫기">×</button>
        <h2>{name} 수업 QR 코드</h2>
        <div className={styles.divider} />
        <p className={styles.subtitle}>스캔하면 이름만 입력하고 바로 참가할 수 있어요</p>
        {failed && <p className={styles.subtitle} role="alert">QR을 만들지 못했어요. 다시 시도해 주세요</p>}
        {url && (
          <>
            <QRCodeImage url={url} className={styles.qr} />
            <p className={styles.subtitle}>오늘 자정까지 쓸 수 있어요</p>
          </>
        )}
      </div>
    </div>
  )
}
