// 커리큘럼(/curriculum) 문구.
// CUR-06: 회차별 인물·장소·경제용어와 보드게임 이름은 넣지 않는다.
// STAGES에는 key·name·summary·units만 둔다 (curriculum.test.js가 검사한다).
// 단원 이름은 의뢰자 자료를 받으면 교체한다.

export const CURRICULUM_INTRO = {
  title: '커리큘럼',
  subtitle: '초등 3~6학년이 1년 동안 4단계로 경제 감각을 키우는 과정입니다.',
}

export const OVERVIEW = [
  { label: '대상', value: '초등 3~6학년' },
  { label: '수업', value: '주 1회 60분' },
  { label: '1단계 기간', value: '약 6개월' },
  { label: '전체 과정', value: '48회차 · 약 1년' },
]

export const STAGES = [
  { key: 'basic', name: '기본', summary: '돈과 경제 활동의 기초를 익혀요.', units: ['단원 1', '단원 2', '단원 3'] },
  { key: 'advanced', name: '심화', summary: '경제 개념을 넓히고 서로 연결해요.', units: ['단원 1', '단원 2', '단원 3'] },
  { key: 'applied', name: '응용', summary: '배운 개념을 상황에 적용해 판단해요.', units: ['단원 1', '단원 2', '단원 3'] },
  { key: 'master', name: '마스터', summary: '스스로 계획하고 결과를 설명해요.', units: ['단원 1', '단원 2', '단원 3'] },
]

export const DETAIL_CTA = { label: '회차별 상세 커리큘럼 받기', to: '/contact?type=curriculum' }
