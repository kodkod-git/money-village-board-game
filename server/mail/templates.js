// 메일 5종의 제목·본문. 한국어 짧은 본문, 추적 픽셀·외부 이미지 없음.
const SIGNATURE = '머니빌리지'

export function buildEmailLink(appOrigin, path, token) {
  return `${appOrigin}${path}?token=${encodeURIComponent(token)}`
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function compose(subject, lines, link = null) {
  const text = [...lines, ...(link ? ['', link] : []), '', SIGNATURE].join('\n')
  const paragraphs = lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')
  const anchor = link ? `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` : ''
  const html = `<!doctype html><html><body>${paragraphs}${anchor}<p>${SIGNATURE}</p></body></html>`
  return { subject, text, html }
}

export function verifyEmailMail({ link }) {
  return compose('[머니빌리지] 이메일 인증', [
    '아래 링크를 눌러 이메일 주소를 인증해 주세요.',
    '링크는 24시간 동안 쓸 수 있어요.',
  ], link)
}

export function changeEmailMail({ link }) {
  return compose('[머니빌리지] 새 이메일 주소 인증', [
    '머니빌리지 계정의 이메일을 이 주소로 바꾸려고 해요.',
    '아래 링크를 눌러 인증하면 이메일이 바뀌어요. 링크는 24시간 동안 쓸 수 있어요.',
    '요청하지 않았다면 이 메일을 무시해 주세요.',
  ], link)
}

export function emailChangeNoticeMail({ newEmail }) {
  return compose('[머니빌리지] 이메일 변경 요청 알림', [
    `머니빌리지 계정의 이메일을 ${newEmail}(으)로 바꾸는 요청이 있었어요.`,
    '새 주소에서 인증해야 실제로 바뀌어요.',
    '본인이 요청하지 않았다면 비밀번호를 바꿔 주세요.',
  ])
}

export function resetPasswordMail({ link }) {
  return compose('[머니빌리지] 비밀번호 재설정', [
    '아래 링크를 눌러 새 비밀번호를 정해 주세요.',
    '링크는 30분 동안 쓸 수 있어요.',
    '요청하지 않았다면 이 메일을 무시해 주세요. 비밀번호는 바뀌지 않아요.',
  ], link)
}

// 이미 쓰는 주소로 가입을 시도했을 때. 가입 여부를 화면으로 알 수 없게, 안내는 메일로만 한다.
export function signupExistingMail({ link }) {
  return compose('[머니빌리지] 이미 가입된 이메일', [
    '이 주소로 머니빌리지 회원가입 요청이 있었지만, 이미 가입된 주소예요.',
    '비밀번호를 잊었다면 아래 링크에서 재설정할 수 있어요.',
    '본인이 요청하지 않았다면 이 메일을 무시해 주세요.',
  ], link)
}
