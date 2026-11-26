// 홈페이지의 모든 문구·사진·링크를 모아 둔다. 사진이 정해지면 public/homepage/에
// 파일을 넣고 src만 바꾸면 된다. src가 null이면 회색 플레이스홀더가 그려진다.

export const NAV_ITEMS = [
  { label: '머니빌리지 소개', href: '#about' },
  { label: '가맹기관 문의', href: '#contact' },
  { label: '커리큘럼', href: '#curriculum' },
  { label: '게임 소개', href: '#game' },
  { label: '머니빌리지 갤러리', href: '#gallery' },
]

export const HEADER_ACTIONS = {
  admin: { label: '관리자', to: '/admin' },
  start: { label: '보드게임 시작', to: '/game' },
}

export const HERO = {
  title: 'Play the Game, Learn the World.',
  ctas: [
    { label: '보드게임 시작', to: '/game', variant: 'primary' },
    { label: '경제 잠재력 테스트', to: '/quiz', variant: 'secondary' },
  ],
}

export const ABOUT = {
  eyebrow: 'About Us',
  titleLines: ['교실 안의 작은 세상', '머니빌리지에 오신 것을 환영합니다.'],
  subtitle: "우리 아이의 첫 경제 공부, 주입식 교육이 아닌 '경험'이어야 합니다.",
  image: {
    src: '/homepage/about-class.jpg',
    alt: '머니빌리지 수업에서 선생님이 화면을 가리키며 설명하고 학생들이 듣는 모습',
  },
  introTitle: '머니빌리지란?',
  introBody: [
    '머니빌리지는 초등학생 눈높이에 맞춘 보드게임 형식의 경제 교육 프로그램입니다.',
    '은행, 주식, 저축, 노동, 부동산 등 복잡한 경제 개념을 게임의 규칙으로 녹여내 생생한 체험을 돕습니다.',
    "코드코드 학원만의 체계적인 접근법으로 아이들이 스스로 '왜?'라는 질문을 던지게 하여 논리적 사고를 기릅니다.",
    '머니빌리지는 선생님·친구들과 얼굴을 맞대고 협상하며 사회성까지 기르는 오프라인 활동입니다.',
  ],
}

export const CURRICULUM = {
  title: '커리큘럼',
  subtitle: '게임 속 다섯 가지 경제 활동으로 생활 속 경제 개념을 익힙니다.',
  items: [
    { key: 'bank', icon: '🏦', title: '은행', description: '예금과 대출, 이자의 원리를 직접 경험해요.' },
    { key: 'stock', icon: '📈', title: '주식', description: '회사의 가치가 오르내리는 이유를 거래하며 배워요.' },
    { key: 'saving', icon: '🐷', title: '저축', description: '목표를 세우고 꾸준히 모으는 습관을 길러요.' },
    { key: 'labor', icon: '🛠️', title: '노동', description: '직업을 고르고 일한 만큼 소득을 얻어요.' },
    { key: 'realEstate', icon: '🏠', title: '부동산', description: '땅과 건물의 가치, 임대 수익을 이해해요.' },
  ],
}

export const GAME_INTRO = {
  title: '게임 소개',
  subtitle: '선생님·친구들과 함께하는 머니빌리지 보드게임은 이렇게 진행돼요.',
  steps: [
    { title: '팀 구성', description: 'QR로 접속해 이름을 입력하고 캐릭터와 팀을 정해요.' },
    { title: '경제 활동', description: '직업, 저축, 주식, 부동산으로 자산을 불려 나가요.' },
    { title: '결과 리포트', description: '게임이 끝나면 내 자산과 경제 성향을 리포트로 확인해요.' },
  ],
  cta: { label: '보드게임 시작', to: '/game' },
}

export const TEACHERS = {
  title: '머니빌리지 선생님 소개',
  subtitle: '끊임없이 연구하고 아이들과 함께 호흡하는 열정적인 선생님들이 우리 아이의 첫 경제 모험을 가장 든든하게 지원합니다.',
  items: [
    { name: '선생님1', role: 'Teacher', image: { src: null, alt: '선생님1 사진' }, instagram: null },
    { name: '선생님2', role: 'Teacher', image: { src: null, alt: '선생님2 사진' }, instagram: null },
    { name: '선생님3', role: 'Teacher', image: { src: null, alt: '선생님3 사진' }, instagram: null },
  ],
}

export const GALLERY = {
  title: '머니빌리지 갤러리',
  subtitle: '코드코드 선생님들이 정성껏 담아낸 우리 아이들의 생생한 성장 기록을 확인해 보세요.',
  // featured: PC 그리드에서 세로 2칸을 차지하는 큰 칸 (PDF의 두 번째 칸)
  items: Array.from({ length: 7 }, (_, i) => ({
    image: { src: null, alt: `수업 활동 사진 ${i + 1}` },
    featured: i === 1,
  })),
}

export const CONTACT = {
  academyName: '코드코드 학원',
  inquiry: '수업 상담과 가맹 문의를 기다립니다.',
  phone: '',
  address: '',
  copyright: '© 2026 머니빌리지',
}
