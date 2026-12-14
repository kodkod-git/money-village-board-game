// 약관·처리방침·마케팅 동의의 현재 버전. 서버와 화면이 함께 쓴다. 내용을 바꾸면 버전도 바꾼다.
export const LEGAL_VERSIONS = Object.freeze({ terms: '2026-12-21', privacy: '2026-12-21', marketing: '2026-12-21' })

// 약관·처리방침의 운영자 빈칸을 채우고 전문가 검토를 마친 뒤 true로 바꾼다.
// false면 SIGNUP_ENABLED 환경변수가 있어도 가입이 열리지 않는다.
export const SIGNUP_READY = false
