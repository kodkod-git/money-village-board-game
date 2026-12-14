import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

// 메일 링크의 ?token=을 처음 그릴 때 읽어 두고, 주소창(방문 기록)에서는 바로 지운다.
export default function useTokenFromUrl() {
  const location = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => new URLSearchParams(location.search).get('token'))

  useEffect(() => {
    if (new URLSearchParams(location.search).has('token')) navigate(location.pathname, { replace: true })
  }, [location.search, location.pathname, navigate])

  return token
}
