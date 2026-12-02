// 소개(/about) 문구. 문구는 의뢰자 확인 전 초안이다.
// image/icon = { src, alt } — src가 null이면 회색 자리 표시.

// ABT-01. 부스 이름은 공개하지 않는다 (CUR-06).
export const WHAT_IS = {
  title: '머니빌리지란?',
  body: [
    '머니빌리지는 6개의 부스로 이루어진 특허 보드게임으로 진행하는 초등 경제 교육 프로그램입니다.',
    '아이들은 마을의 시민이 되어 부스를 오가며 일하고, 모으고, 투자하고, 거래합니다.',
    '정답을 외우는 대신 직접 선택하고 결과를 확인하며 경제가 움직이는 원리를 스스로 깨닫습니다.',
    '선생님·친구들과 얼굴을 맞대고 협상하며 사회성까지 기르는 오프라인 수업입니다.',
  ],
  image: { src: null, alt: '머니빌리지 보드게임 전체 모습' },
}

// ABT-02. 아이콘 4개를 받으면 icon.src만 바꾼다.
export const EDU_STEPS = {
  title: '교육 방식',
  subtitle: '하나의 개념을 네 단계로 익혀요.',
  steps: [
    { icon: { src: null, alt: '' }, title: '개념 만나기', description: '오늘 배울 경제 개념을 이야기로 만나요.' },
    { icon: { src: null, alt: '' }, title: '게임으로 체험', description: '보드게임 속에서 직접 선택하고 거래해요.' },
    { icon: { src: null, alt: '' }, title: '함께 이야기', description: '결과를 친구들과 비교하며 이유를 찾아요.' },
    { icon: { src: null, alt: '' }, title: '기록하고 정리', description: '배운 내용을 기록표에 남겨요.' },
  ],
}

// ABT-05. 진행 이력에는 기관 이름을 쓰지 않는다.
export const TRUST = {
  title: '믿을 수 있는 교육',
  patents: ['등록 특허 1건', '특허 출원 1건 진행 중'],
  history: ['초등 정규 경제 수업 운영', '방과 후·특강 프로그램 진행'],
}

// ABT-06. 로고를 받으면 logo.src를 채운다. src가 null이면 로고 자리를 숨긴다.
export const PARTNER = {
  title: '운영 파트너',
  name: '코드코드영재학원',
  logo: { src: null, alt: '코드코드영재학원 로고' },
  description: '코드코드영재학원에서 머니빌리지 정규 수업을 운영하고 있습니다.',
}

// ABT-07. 사진 파일을 public/homepage/에 넣고 src만 바꾼다.
// featured: PC 그리드에서 세로 2칸을 차지하는 큰 칸 (7장 + 큰 칸 1개 = 4×2 격자)
export const GALLERY = {
  title: '머니빌리지 갤러리',
  subtitle: '수업 속 아이들의 생생한 모습을 확인해 보세요.',
  items: Array.from({ length: 7 }, (_, i) => ({
    image: { src: null, alt: `수업 활동 사진 ${i + 1}` },
    featured: i === 1,
  })),
}
