import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

// url을 주면 그대로, 팀 코드를 주면 서버가 만든 입장 주소(당일 입장권 토큰 포함)로 QR을 그린다.
function useJoinLink(code, url) {
  const [joinUrl, setJoinUrl] = useState(null)
  useEffect(() => {
    if (url || !code) return
    let cancelled = false
    fetch(`/api/rooms/${encodeURIComponent(code)}/join-link`, { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(data => { if (!cancelled) setJoinUrl(data.url) })
      .catch(() => { if (!cancelled) setJoinUrl(null) })
    return () => { cancelled = true }
  }, [code, url])
  return url ?? joinUrl
}

export default function QRCodeImage({ code, url, className }) {
  const target = useJoinLink(code, url)
  const [src, setSrc] = useState('')

  useEffect(() => {
    if (!target) return
    let cancelled = false
    QRCode.toDataURL(target, { margin: 1, width: 220 })
      .then(dataUrl => { if (!cancelled) setSrc(dataUrl) })
      .catch(() => { if (!cancelled) setSrc('') })
    return () => { cancelled = true }
  }, [target])

  return <img src={src} alt="QR 코드" className={className} />
}
