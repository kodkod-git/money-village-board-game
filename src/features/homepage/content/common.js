// 홈페이지 공통 문구. 빈 문자열인 항목은 화면에 나오지 않는다.

export const CONTACT_EMAIL = 'moneyvillageteam@gmail.com'

export const NAV_ITEMS = [
  { label: '머니빌리지 소개', to: '/about' },
  { label: '커리큘럼', to: '/curriculum' },
  { label: '가맹·도입 문의', to: '/contact' },
  { label: '보드게임', to: '/game' },
]

export const HEADER_CTA = { label: '도입 문의', to: '/contact' }

// COM03. 사업자 정보는 의뢰자 자료를 받으면 채운다.
// patent에는 번호 일부를 가린 문자열을 그대로 넣는다 (예: '특허 제10-****123호').
// 원래 번호는 저장소에 두지 않는다.
export const FOOTER = {
  companyName: '머니빌리지',
  ceo: '',
  businessNumber: '',
  address: '',
  phone: '',
  patent: '',
  copyright: '© 2026 머니빌리지',
}
