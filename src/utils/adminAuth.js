import { AUTH_EXPIRED_EVENT } from '../auth/AuthProvider'

// 관리자 API 호출. 로그인은 HttpOnly 쿠키로 유지되므로 쿠키만 보낸다.
// 401(로그인 풀림)이면 AuthProvider가 로그아웃 상태로 바꾸도록 알린다.
export async function adminFetch(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options })
  if (res.status === 401) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
  return res
}
