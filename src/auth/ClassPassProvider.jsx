import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { reconnectSharedSocket } from '../hooks/useSocket'

// 학생 입장권(HttpOnly 쿠키 mv_class_pass)의 상태. 화면은 /api/class-pass/me로 알아 온다.
const EXPIRED_MESSAGE = 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요'

const DEFAULT_VALUE = {
  classPass: null,
  loading: false,
  refresh: async () => {},
  redeem: async () => ({ ok: false, error: EXPIRED_MESSAGE }),
}

const ClassPassContext = createContext(DEFAULT_VALUE)

export function ClassPassProvider({ children }) {
  const [classPass, setClassPass] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/class-pass/me', { credentials: 'same-origin' })
      setClassPass(res.ok ? await res.json() : null)
    } catch {
      // 네트워크 오류면 지금 상태를 유지한다.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const redeem = useCallback(async token => {
    try {
      const res = await fetch('/api/class-pass', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) return { ok: false, error: data?.error ?? EXPIRED_MESSAGE }
      setClassPass(data)
      reconnectSharedSocket()
      return { ok: true, classPass: data }
    } catch {
      return { ok: false, error: '서버에 연결하지 못했습니다' }
    }
  }, [])

  const value = useMemo(() => ({ classPass, loading, refresh, redeem }), [classPass, loading, refresh, redeem])
  return <ClassPassContext.Provider value={value}>{children}</ClassPassContext.Provider>
}

export function useClassPass() {
  return useContext(ClassPassContext)
}

// 테스트에서 입장권 상태를 직접 정할 때 쓴다.
export function TestClassPassProvider({ classPass = null, loading = false, children, ...overrides }) {
  const value = { ...DEFAULT_VALUE, classPass, loading, ...overrides }
  return <ClassPassContext.Provider value={value}>{children}</ClassPassContext.Provider>
}
