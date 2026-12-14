// 메일 설정. 운영에서는 Resend 키·발신 주소·링크 기준 주소가 모두 있어야 하며, 없으면 서버가 시작하지 않는다.
// 메일 속 링크는 요청의 Host가 아니라 이 APP_ORIGIN으로 만든다 (Host 조작으로 링크를 바꾸는 공격 방지).
const DEV_APP_ORIGIN = 'http://localhost:5173'
const DEV_FROM = '머니빌리지 <no-reply@localhost>'

function clean(value) {
  return (value ?? '').trim()
}

// 링크가 정확히 "origin + 경로"가 되도록 경로·쿼리 없는 https origin만 받는다.
function isHttpsOrigin(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.origin === value
  } catch {
    return false
  }
}

export function resolveMailConfig(env = process.env) {
  const appOrigin = clean(env.APP_ORIGIN).replace(/\/+$/, '')
  if (env.NODE_ENV !== 'production') {
    return { mode: 'memory', apiKey: null, from: clean(env.MAIL_FROM) || DEV_FROM, appOrigin: appOrigin || DEV_APP_ORIGIN }
  }
  const apiKey = clean(env.RESEND_API_KEY)
  const from = clean(env.MAIL_FROM)
  const missing = [['RESEND_API_KEY', apiKey], ['MAIL_FROM', from], ['APP_ORIGIN', appOrigin]]
    .filter(([, value]) => !value)
    .map(([name]) => name)
  if (missing.length > 0) throw new Error(`${missing.join(', ')} must be set in production`)
  if (!isHttpsOrigin(appOrigin)) throw new Error('APP_ORIGIN must be an https origin (https://host) in production')
  return { mode: 'resend', apiKey, from, appOrigin }
}
