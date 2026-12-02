// 문의 메일 양식을 만든다. 메일 앱마다 줄바꿈 처리가 달라 \r\n을 쓴다.

const INQUIRY_TYPE_FIELD = '문의 유형'

/** type이 'curriculum'이면 상세 커리큘럼 요청, 그 외에는 기본 도입 문의. */
export function buildInquiryMail(template, type) {
  const kind = type === 'curriculum' ? 'curriculum' : 'default'
  const lines = template.fields.map((field) =>
    field === INQUIRY_TYPE_FIELD ? `${field}: ${template.inquiryTypes[kind]}` : `${field}: `
  )
  return { subject: template.subjects[kind], body: lines.join('\r\n') }
}

// URLSearchParams는 공백을 +로 바꿔 일부 메일 앱에서 그대로 보이므로 encodeURIComponent를 쓴다.
export function buildMailtoHref(email, { subject, body }) {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
