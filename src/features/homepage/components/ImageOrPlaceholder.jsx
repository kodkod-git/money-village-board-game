import { useState } from 'react'
import styles from './ImageOrPlaceholder.module.css'

/**
 * 홈페이지 사진 슬롯. 사진이 아직 정해지지 않았거나(src: null) 로드에 실패하면
 * 같은 크기의 회색 박스를 그려 레이아웃이 무너지지 않게 한다.
 */
export default function ImageOrPlaceholder({ image, className = '', loading = 'lazy' }) {
  const [failed, setFailed] = useState(false)
  const alt = image?.alt ?? ''

  if (!image?.src || failed) {
    const a11y = alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': 'true' }
    return (
      <div
        {...a11y}
        data-testid="image-placeholder"
        className={`${styles.placeholder} ${className}`}
      />
    )
  }

  return (
    <img
      src={image.src}
      alt={alt}
      loading={loading}
      className={`${styles.image} ${className}`}
      onError={() => setFailed(true)}
    />
  )
}
