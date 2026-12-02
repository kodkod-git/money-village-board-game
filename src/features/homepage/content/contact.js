// 문의(/contact) 문구. 도입 방식 카드와 메일 양식은 의뢰자 확인 전 초안이다.
// CON-01: 카드에 가격을 쓰지 않는다.

export const CONTACT_INTRO = {
  title: '가맹·도입 문의',
  subtitle: '기관에 맞는 도입 방식을 안내해 드릴게요.',
}

export const ADOPTION_TYPES = [
  {
    key: 'franchise',
    title: '가맹 운영',
    summary: '머니빌리지 교실을 직접 운영해요.',
    details: ['교구·교재 일체 제공', '강사 교육과 운영 지원'],
  },
  {
    key: 'regular',
    title: '정규 수업 도입',
    summary: '기존 학원·기관 수업에 머니빌리지 과정을 더해요.',
    details: ['4단계 정규 과정 운영', '수업 자료와 진행 가이드 제공'],
  },
  {
    key: 'special',
    title: '특강·체험 수업',
    summary: '방학 특강이나 행사로 머니빌리지를 경험해요.',
    details: ['단기 일정에 맞춘 구성', '강사 파견 가능 여부 상담'],
  },
]

export const MAIL_TEMPLATE = {
  subjects: { default: '[도입 문의]', curriculum: '[상세 커리큘럼 요청]' },
  inquiryTypes: { default: '도입 문의', curriculum: '상세 커리큘럼 요청' },
  fields: ['문의 유형', '기관명', '담당자 이름', '연락처', '지역', '수강생 수', '희망 시작 시기', '문의 내용'],
}

export const REPLY_NOTICE = '보내주신 메일은 2영업일 안에 답장드릴게요.'
