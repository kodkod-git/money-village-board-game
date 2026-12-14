import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { reconnectSharedSocket } from '../hooks/useSocket'

// 로그인은 HttpOnly 쿠키(mv_session)로 유지된다. 화면은 /api/auth/me로 상태만 알아 온다.
export const AUTH_EXPIRED_EVENT = 'mv:auth-expired'

const AuthContext = createContext(null)

export function isStaffRole(role) {
  return role === 'teacher' || role === 'master'
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' })
      setUser(res.ok ? (await res.json()).user : null)
    } catch {
      // 네트워크 오류로는 로그인 상태를 바꾸지 않는다. (처음 불러올 때는 초기값 null이 그대로 남는다)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  // adminFetch가 401을 받으면 이 이벤트를 보낸다.
  useEffect(() => {
    const handleExpired = () => setUser(null)
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired)
  }, [])

  const login = useCallback(async ({ login: loginValue, password, remember }) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: loginValue, password, remember }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) return { ok: false, error: data?.error ?? '오류가 발생했습니다' }
      setUser(data.user)
      reconnectSharedSocket()
      return { ok: true, user: data.user }
    } catch {
      return { ok: false, error: '서버에 연결하지 못했습니다' }
    }
  }, [])

  // 로그인 정보를 화면에서 지우고 소켓을 비로그인 상태로 다시 잇는다.
  const clearUser = useCallback(() => {
    setUser(null)
    reconnectSharedSocket()
  }, [])

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
    } catch {
      // 서버에 닿지 않아도 화면에서는 로그아웃한다.
    } finally {
      clearUser()
    }
  }, [clearUser])

  const value = useMemo(() => ({ user, loading, refresh, login, logout, setUser, clearUser }), [user, loading, refresh, login, logout, clearUser])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth는 AuthProvider 안에서만 쓸 수 있습니다')
  return ctx
}

// 테스트에서 로그인 상태를 직접 정할 때 쓴다.
export function TestAuthProvider({ user = null, loading = false, children, ...overrides }) {
  const value = {
    user,
    loading,
    refresh: async () => {},
    login: async () => ({ ok: true, user }),
    logout: async () => {},
    setUser: () => {},
    clearUser: () => {},
    ...overrides,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
