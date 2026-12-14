import { useEffect, useState } from 'react'

// 가입이 열려 있는지 서버에 묻는다. 실패하면 닫힌 것으로 본다.
export default function useSignupConfig() {
  const [state, setState] = useState({ loading: true, signupEnabled: false })
  useEffect(() => {
    let alive = true
    fetch('/api/auth/config', { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(data => { if (alive) setState({ loading: false, signupEnabled: data?.signupEnabled === true }) })
    return () => { alive = false }
  }, [])
  return state
}
