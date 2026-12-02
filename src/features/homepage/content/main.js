// 메인(/) 문구. image = { src, alt } — src가 null이면 회색 자리 표시.

export const HERO = {
  title: '놀이로 배우는 첫 경제 교실, 머니빌리지',
  subtitle: 'Play the Game, Learn the World.',
  ctas: [
    { label: '커리큘럼 보기', to: '/curriculum', variant: 'secondary' },
    { label: '도입 문의하기', to: '/contact', variant: 'primary' },
  ],
}

// MAIN02. 사진은 얼굴 가림 처리본을 받으면 교체한다.
export const INTRO = {
  text: '머니빌리지는 초등학생이 보드게임 속 작은 마을에서 일하고, 모으고, 투자하며 경제를 몸으로 익히는 교육 프로그램입니다.',
  image: {
    src: '/homepage/about-class.jpg',
    alt: '머니빌리지 수업에서 선생님이 설명하고 학생들이 듣는 모습',
  },
}

export const STAGE_SUMMARY = {
  title: '4단계 과정',
  subtitle: '기본부터 마스터까지, 단계별로 경제 개념을 넓혀 가요.',
  cta: { label: '커리큘럼 자세히 보기', to: '/curriculum' },
}

export const ADOPTION_SUMMARY = {
  title: '도입 방식',
  subtitle: '기관 상황에 맞는 방식으로 머니빌리지를 시작할 수 있어요.',
  cta: { label: '도입 문의하기', to: '/contact' },
}
