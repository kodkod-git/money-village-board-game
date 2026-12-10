const TOKEN_KEY = 'admin_token'
const PROFILE_KEY = 'admin_profile'

export function getAdminToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function getAdminProfile() {
  const raw = sessionStorage.getItem(PROFILE_KEY)
  return raw ? JSON.parse(raw) : null
}

export function setAdminSession(token, profile) {
  sessionStorage.setItem(TOKEN_KEY, token)
  sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
}

export function clearAdminSession() {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(PROFILE_KEY)
}

export function adminFetch(url, options = {}) {
  const token = getAdminToken()
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${token}`,
    },
  })
}

// 관리자 토큰이 있으면 실명 응답을 받도록 붙이고, 없으면(학생 기기) 일반 fetch로 마스킹 응답을 받는다.
export function fetchWithAdminIfAvailable(url, options = {}) {
  return getAdminToken() ? adminFetch(url, options) : fetch(url, options)
}
