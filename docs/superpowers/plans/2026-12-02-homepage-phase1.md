# 홈페이지 1차 (필수 17개) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 한 페이지짜리 홈페이지(`/`)를 메인·소개·커리큘럼·문의 4페이지(`/`, `/about`, `/curriculum`, `/contact`)로 다시 구성하고, 이메일 문의 안내를 붙인다.

**Architecture:** `App.jsx`에 레이아웃 라우트(`HomeLayout`: home-mode, 헤더, `<Outlet/>`, 푸터)를 두고 그 아래에 4개 페이지를 lazy로 붙인다. 문구·사진은 `src/features/homepage/content/*.js`에 데이터로 두고 컴포넌트는 props로만 받는다. 서버 코드는 바꾸지 않는다.

**Tech Stack:** React 18, react-router-dom 7, CSS Modules, Vitest + Testing Library (jsdom)

**설계서:** `docs/superpowers/specs/2026-12-02-homepage-phase1-design.md`

**공통 규칙**
- 테스트 실행: `npx vitest run <경로>` (전체는 `npm test -- --run`이 아니라 `npx vitest run`)
- 커밋 메시지 끝에 항상 아래 줄을 붙인다.
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  ```
- 작업 트리에 이번 작업과 무관한 수정 파일(`src/components/*`, `.omc/*` 등)이 있다. **`git add`는 반드시 파일 경로를 지정**하고 `git add -A`/`git add .`는 쓰지 않는다.
- CUR-06: 회차별 인물·장소·경제용어, 보드게임(부스) 이름은 문구·코드·이미지 파일명 어디에도 넣지 않는다. 문구 초안을 고칠 때도 마찬가지다.

---

## 파일 구조

```
src/features/homepage/
  HomeLayout.jsx / HomeLayout.test.jsx          신규 (Task 9)
  homeLayout.module.css                         수정: 디자인 토큰(.page)·버튼·섹션 공용 스타일 (Task 1)
  mailto.js / mailto.test.js                    신규: 문의 메일 제목·본문·링크 생성 (Task 3)
  content/
    common.js    main.js    about.js            신규 (Task 2)
    curriculum.js  curriculum.test.js           신규 (Task 2)
    contact.js   teachers.js                    신규 (Task 2)
  pages/
    MainPage.jsx / .module.css / .test.jsx       신규 (Task 8)
    AboutPage.jsx / .test.jsx                    신규 (Task 8)
    CurriculumPage.jsx / .module.css / .test.jsx 신규 (Task 8)
    ContactPage.jsx / .test.jsx                  신규 (Task 8)
  components/
    HomeSection.jsx / .test.jsx                  신규: 섹션 틀(제목·부제·본문) (Task 1)
    HomeHeader.*                                 수정 (Task 4)
    HomeFooter.*                                 수정 (Task 5)
    HeroSection.*                                수정 (Task 6)
    AboutSection.*                               수정 (Task 6)
    GallerySection.*                             수정: id 제거 (Task 6)
    StageSummary.* AdoptionCards.* EduSteps.*    신규 (Task 7)
    TrustList.* PartnerCard.* StageTable.*       신규 (Task 7)
    EmailInquiry.*                               신규 (Task 7)
    TeacherSection.*                             보존, 테스트 import만 수정 (Task 10)
  삭제 (Task 10): HomePage.jsx, HomePage.module.css, HomePage.test.jsx, homeContent.js,
                  components/GameIntroSection.*, components/CurriculumSection.*
src/App.jsx, src/App.test.jsx                    수정 (Task 9)
src/index.css                                    수정: smooth scroll 규칙 제거 (Task 9)
proposal/20261202_homepage_phase1_status.md      신규: ID별 상태표 (Task 11)
```

---

### Task 1: 공용 스타일 토큰과 `HomeSection`

기존 `HomePage.module.css`의 `.page` 토큰을 `homeLayout.module.css`로 옮기고(새 `HomeLayout`이 쓸 예정), 앵커용 `scroll-margin-top`을 없앤다. 섹션마다 반복되는 "제목·부제·본문" 틀을 `HomeSection`으로 만든다. `HomePage.module.css`는 Task 10에서 지운다.

**Files:**
- Modify: `src/features/homepage/homeLayout.module.css`
- Create: `src/features/homepage/components/HomeSection.jsx`
- Test: `src/features/homepage/components/HomeSection.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/HomeSection.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import HomeSection from './HomeSection'

describe('HomeSection', () => {
  it('제목을 h2로, 부제와 본문을 함께 보여준다', () => {
    render(
      <HomeSection title="교육 방식" subtitle="네 단계로 익혀요.">
        <p>본문</p>
      </HomeSection>
    )
    expect(screen.getByRole('heading', { level: 2, name: '교육 방식' })).toBeInTheDocument()
    expect(screen.getByText('네 단계로 익혀요.')).toBeInTheDocument()
    expect(screen.getByText('본문')).toBeInTheDocument()
  })

  it('headingLevel로 제목 수준을 바꾼다', () => {
    render(<HomeSection title="커리큘럼" headingLevel={1} />)
    expect(screen.getByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
  })

  it('제목·부제가 없으면 그리지 않는다', () => {
    render(<HomeSection><p>본문만</p></HomeSection>)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByText('본문만')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/components/HomeSection.test.jsx`
Expected: FAIL — `Failed to resolve import "./HomeSection"`

- [ ] **Step 3: 구현**

`src/features/homepage/components/HomeSection.jsx`

```jsx
import layout from '../homeLayout.module.css'

/** 홈페이지 섹션 공용 틀. 제목·부제는 있을 때만 그린다. */
export default function HomeSection({ title, subtitle, headingLevel = 2, className = '', children }) {
  const Heading = `h${headingLevel}`
  return (
    <section className={`${layout.section} ${className}`}>
      <div className={layout.container}>
        {title && <Heading className={layout.sectionTitle}>{title}</Heading>}
        {subtitle && <p className={layout.sectionSubtitle}>{subtitle}</p>}
        {children && <div className={title || subtitle ? layout.sectionBody : ''}>{children}</div>}
      </div>
    </section>
  )
}
```

`src/features/homepage/homeLayout.module.css` 전체를 아래로 교체한다.

```css
/* 홈페이지 공용 레이아웃·디자인 토큰. HomeLayout이 .page를 붙이고,
   하위 섹션 CSS 모듈은 --home-* 변수를 상속받아 쓴다. */
.page {
  --home-max: 1200px;
  --home-gutter: clamp(20px, 5vw, 40px);
  --home-header-h: 64px;
  --home-yellow: #ffc629;
  --home-blue: var(--blue-100);
  --home-ink: #111111;
  --home-ink-2: #6b7280;
  --home-line: #e5e7eb;
  --home-soft: #f7f7f8;
  --home-placeholder: #d9d9d9;

  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  color: var(--home-ink);
  font-family: 'Pretendard Variable', Pretendard, system-ui, sans-serif;
}

.main {
  flex: 1;
}

.container {
  width: 100%;
  max-width: var(--home-max);
  margin: 0 auto;
  padding: 0 var(--home-gutter);
}

.section {
  padding: clamp(56px, 8vw, 96px) 0;
}

.sectionTitle {
  font-size: clamp(22px, 2.6vw, 28px);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
}

h1.sectionTitle {
  font-size: clamp(28px, 3.6vw, 40px);
}

.sectionSubtitle {
  margin-top: 8px;
  font-size: clamp(14px, 1.4vw, 16px);
  line-height: 1.6;
  color: var(--home-ink-2);
}

.sectionBody {
  margin-top: clamp(24px, 4vw, 40px);
}

.ctaRow {
  margin-top: 32px;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 180px;
  height: 52px;
  padding: 0 24px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.buttonPrimary {
  background: var(--home-blue);
  color: #ffffff;
}

.buttonSecondary {
  background: #ffffff;
  border-color: var(--home-line);
  color: var(--home-ink);
}

@media (max-width: 767px) {
  .page {
    --home-header-h: 56px;
  }

  .ctaRow {
    flex-direction: column;
  }

  .button {
    width: 100%;
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage`
Expected: PASS (기존 홈페이지 테스트도 모두 통과 — 기존 컴포넌트는 `.container/.section/.sectionTitle/.sectionSubtitle`만 쓰고, 이 클래스는 그대로 있다)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/homeLayout.module.css src/features/homepage/components/HomeSection.jsx src/features/homepage/components/HomeSection.test.jsx
git commit -m "feat: add HomeSection and shared homepage tokens

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: 콘텐츠 데이터 파일과 CUR-06 구조 검사

문구는 의뢰자 확인 전 초안이다. 사진·아이콘은 `src: null`(회색 자리 표시)로 둔다. 기존 `homeContent.js`는 Task 10에서 지운다.

**Files:**
- Create: `src/features/homepage/content/common.js`, `main.js`, `about.js`, `curriculum.js`, `contact.js`, `teachers.js`
- Test: `src/features/homepage/content/curriculum.test.js`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/content/curriculum.test.js`

```js
import { describe, it, expect } from 'vitest'
import { STAGES, OVERVIEW, DETAIL_CTA } from './curriculum'

// CUR-06: 회차별 인물·장소·경제용어와 보드게임 이름은 어디에도 넣지 않는다.
// 금지어 목록 자체도 저장소에 둘 수 없으므로, 데이터 구조를 "4단계 + 단원 이름"으로
// 고정해 회차 단위 데이터가 들어오면 이 테스트가 실패하게 한다.
describe('커리큘럼 데이터 (CUR-06)', () => {
  it('과정은 기본·심화·응용·마스터 정확히 4단계다', () => {
    expect(STAGES.map((s) => s.key)).toEqual(['basic', 'advanced', 'applied', 'master'])
    expect(STAGES.map((s) => s.name)).toEqual(['기본', '심화', '응용', '마스터'])
  })

  it('각 단계는 key·name·summary·units 외의 필드를 갖지 않는다', () => {
    for (const stage of STAGES) {
      expect(Object.keys(stage).sort()).toEqual(['key', 'name', 'summary', 'units'])
    }
  })

  it('units는 비어 있지 않은 문자열 배열이다', () => {
    for (const stage of STAGES) {
      expect(Array.isArray(stage.units)).toBe(true)
      expect(stage.units.length).toBeGreaterThan(0)
      for (const unit of stage.units) {
        expect(typeof unit).toBe('string')
        expect(unit.trim()).not.toBe('')
      }
    }
  })

  it('대상과 운영 4항목을 갖고, 상세 요청 버튼은 커리큘럼 요청 문의로 간다', () => {
    expect(OVERVIEW).toHaveLength(4)
    expect(DETAIL_CTA).toEqual({ label: '회차별 상세 커리큘럼 받기', to: '/contact?type=curriculum' })
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/content/curriculum.test.js`
Expected: FAIL — `Failed to resolve import "./curriculum"`

- [ ] **Step 3: 데이터 파일 작성**

`src/features/homepage/content/common.js`

```js
// 홈페이지 공통 문구. 빈 문자열인 항목은 화면에 나오지 않는다.

export const CONTACT_EMAIL = 'moneyvillageteam@gmail.com'

export const NAV_ITEMS = [
  { label: '머니빌리지 소개', to: '/about' },
  { label: '커리큘럼', to: '/curriculum' },
  { label: '가맹·도입 문의', to: '/contact' },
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
```

`src/features/homepage/content/main.js`

```js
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
```

`src/features/homepage/content/about.js`

```js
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
```

`src/features/homepage/content/curriculum.js`

```js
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
```

`src/features/homepage/content/contact.js`

```js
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
```

`src/features/homepage/content/teachers.js` (ABT-08용 보존 데이터. 1차 화면에서는 쓰지 않는다)

```js
// ABT-08(선택, 출시 후). 선생님 본인 동의를 받은 뒤 화면에 붙인다.
export const TEACHERS = {
  title: '머니빌리지 선생님 소개',
  subtitle: '끊임없이 연구하고 아이들과 함께 호흡하는 열정적인 선생님들이 우리 아이의 첫 경제 모험을 가장 든든하게 지원합니다.',
  items: [
    { name: '선생님1', role: 'Teacher', image: { src: null, alt: '선생님1 사진' }, instagram: null },
    { name: '선생님2', role: 'Teacher', image: { src: null, alt: '선생님2 사진' }, instagram: null },
    { name: '선생님3', role: 'Teacher', image: { src: null, alt: '선생님3 사진' }, instagram: null },
  ],
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/content`
Expected: PASS (4 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/content
git commit -m "feat: add phase 1 homepage content data

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: 문의 메일 생성 (`mailto.js`)

**Files:**
- Create: `src/features/homepage/mailto.js`
- Test: `src/features/homepage/mailto.test.js`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/mailto.test.js`

```js
import { describe, it, expect } from 'vitest'
import { buildInquiryMail, buildMailtoHref } from './mailto'
import { MAIL_TEMPLATE } from './content/contact'

describe('buildInquiryMail', () => {
  it('기본 문의는 [도입 문의] 제목과 문의 유형을 채운다', () => {
    const mail = buildInquiryMail(MAIL_TEMPLATE)
    expect(mail.subject).toBe('[도입 문의]')
    expect(mail.body.split('\r\n')).toEqual([
      '문의 유형: 도입 문의',
      '기관명: ',
      '담당자 이름: ',
      '연락처: ',
      '지역: ',
      '수강생 수: ',
      '희망 시작 시기: ',
      '문의 내용: ',
    ])
  })

  it('type이 curriculum이면 상세 커리큘럼 요청으로 채운다', () => {
    const mail = buildInquiryMail(MAIL_TEMPLATE, 'curriculum')
    expect(mail.subject).toBe('[상세 커리큘럼 요청]')
    expect(mail.body.startsWith('문의 유형: 상세 커리큘럼 요청\r\n')).toBe(true)
  })

  it('모르는 type은 기본 문의로 처리한다', () => {
    expect(buildInquiryMail(MAIL_TEMPLATE, 'unknown').subject).toBe('[도입 문의]')
    expect(buildInquiryMail(MAIL_TEMPLATE, null).subject).toBe('[도입 문의]')
  })
})

describe('buildMailtoHref', () => {
  it('제목과 본문을 인코딩해 mailto 주소를 만든다', () => {
    const href = buildMailtoHref('team@example.com', { subject: '[도입 문의]', body: '기관명: \r\n지역: ' })
    expect(href).toBe(
      'mailto:team@example.com?subject=' + encodeURIComponent('[도입 문의]') +
      '&body=' + encodeURIComponent('기관명: \r\n지역: ')
    )
    const url = new URL(href)
    expect(url.searchParams.get('subject')).toBe('[도입 문의]')
    expect(url.searchParams.get('body')).toBe('기관명: \r\n지역: ')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/mailto.test.js`
Expected: FAIL — `Failed to resolve import "./mailto"`

- [ ] **Step 3: 구현**

`src/features/homepage/mailto.js`

```js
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
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/mailto.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/mailto.js src/features/homepage/mailto.test.js
git commit -m "feat: build prefilled inquiry mailto links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: 헤더 (COM02)

메뉴 3개 + "도입 문의" 버튼. 관리자·보드게임 시작 버튼 제거. 앵커 대신 `NavLink`. 모바일 메뉴는 768px 미만에서 쓰고, 경로가 바뀌면 자동으로 닫힌다. 메뉴를 "연 경로"를 상태로 저장해서, 경로가 바뀌면 effect 없이도 닫힌 상태가 되게 한다.

**Files:**
- Modify: `src/features/homepage/components/HomeHeader.jsx`
- Modify: `src/features/homepage/components/HomeHeader.module.css`
- Test: `src/features/homepage/components/HomeHeader.test.jsx` (전체 교체)

- [ ] **Step 1: 테스트 교체**

`src/features/homepage/components/HomeHeader.test.jsx` 전체를 아래로 교체한다.

```jsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { act } from 'react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import HomeHeader from './HomeHeader'
import { NAV_ITEMS, HEADER_CTA } from '../content/common'

function GoAbout() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate('/about')}>소개로 이동</button>
}

function renderHeader(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <HomeHeader navItems={NAV_ITEMS} cta={HEADER_CTA} />
      <GoAbout />
    </MemoryRouter>
  )
}

afterEach(() => {
  document.body.style.overflow = ''
})

describe('HomeHeader', () => {
  it('메뉴 3개를 각 페이지로 연결한다', () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/about', '/curriculum', '/contact'])
  })

  it('로고는 /, 도입 문의 버튼은 /contact로 연결한다', () => {
    renderHeader()
    expect(screen.getByRole('link', { name: '머니빌리지' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '도입 문의' })).toHaveAttribute('href', '/contact')
  })

  it('관리자·보드게임 시작 버튼을 보여주지 않는다', () => {
    renderHeader()
    expect(screen.queryByRole('link', { name: '관리자' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '보드게임 시작' })).not.toBeInTheDocument()
  })

  it('현재 페이지 메뉴에 aria-current를 붙인다', () => {
    renderHeader('/curriculum')
    expect(screen.getByRole('link', { name: '커리큘럼' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: '머니빌리지 소개' })).not.toHaveAttribute('aria-current')
  })

  it('햄버거 버튼으로 메뉴를 열고 닫으며, 열린 동안 body 스크롤을 잠근다', async () => {
    renderHeader()
    const toggle = screen.getByRole('button', { name: '메뉴 열기' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: '메뉴 닫기' })).toHaveAttribute('aria-expanded', 'true')
    expect(document.body.style.overflow).toBe('hidden')

    await userEvent.click(screen.getByRole('button', { name: '메뉴 닫기' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('ESC 키로 메뉴를 닫는다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴 항목을 누르면 메뉴가 닫힌다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.click(screen.getByRole('link', { name: '커리큘럼' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴 밖에서 경로가 바뀌어도 메뉴가 닫힌다', async () => {
    renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    await userEvent.click(screen.getByRole('button', { name: '소개로 이동' }))
    expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴가 열린 채 언마운트되면 스크롤 잠금을 해제한다', async () => {
    const { unmount } = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('메뉴가 열린 채 태블릿 이상 폭으로 넓어지면 메뉴를 닫는다', async () => {
    let listener
    const original = window.matchMedia
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: (_type, fn) => { listener = fn },
      removeEventListener: vi.fn(),
    }))
    try {
      renderHeader()
      await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
      expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 768px)')
      act(() => listener({ matches: true }))
      expect(screen.getByRole('button', { name: '메뉴 열기' })).toHaveAttribute('aria-expanded', 'false')
      expect(document.body.style.overflow).toBe('')
    } finally {
      if (original) window.matchMedia = original
      else delete window.matchMedia
    }
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/components/HomeHeader.test.jsx`
Expected: FAIL — `../content/common`의 메뉴 href가 다르고, `관리자` 링크가 남아 있으며, `도입 문의` 링크가 없음

- [ ] **Step 3: 구현**

`src/features/homepage/components/HomeHeader.jsx` 전체를 아래로 교체한다.

```jsx
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import styles from './HomeHeader.module.css'

export default function HomeHeader({ navItems, cta }) {
  const { pathname } = useLocation()
  // 메뉴를 연 경로를 기억한다. 경로가 바뀌면 값이 달라져 자동으로 닫힌 상태가 된다.
  const [openedAt, setOpenedAt] = useState(null)
  const menuOpen = openedAt === pathname

  const closeMenu = () => setOpenedAt(null)
  const toggleMenu = () => setOpenedAt(menuOpen ? null : pathname)

  // 모바일 메뉴가 열려 있는 동안만 배경 스크롤을 잠그고 ESC로 닫을 수 있게 한다.
  useEffect(() => {
    if (!menuOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event) {
      if (event.key === 'Escape') setOpenedAt(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    // 화면이 태블릿 폭 이상으로 넓어지면 햄버거가 사라지므로 메뉴도 닫는다.
    let wide = null
    function handleWideChange(event) {
      if (event.matches) setOpenedAt(null)
    }
    if (typeof window.matchMedia === 'function') {
      wide = window.matchMedia('(min-width: 768px)')
      wide.addEventListener('change', handleWideChange)
    }
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', handleKeyDown)
      if (wide) wide.removeEventListener('change', handleWideChange)
    }
  }, [menuOpen])

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.logo} onClick={closeMenu}>
          <img src="/icons/logo-dice.svg" alt="" className={styles.logoIcon} />
          <span>머니빌리지</span>
        </Link>

        <button
          type="button"
          className={styles.menuToggle}
          aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'}
          aria-expanded={menuOpen}
          aria-controls="home-menu"
          onClick={toggleMenu}
        >
          <span className={styles.bar} />
          <span className={styles.bar} />
          <span className={styles.bar} />
        </button>

        <div id="home-menu" className={`${styles.menu} ${menuOpen ? styles.menuOpen : ''}`}>
          <nav aria-label="주요 메뉴">
            <ul className={styles.navList}>
              {navItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) => `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`}
                    onClick={closeMenu}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <Link to={cta.to} className={styles.ctaBtn} onClick={closeMenu}>
            {cta.label}
          </Link>
        </div>
      </div>
    </header>
  )
}
```

`src/features/homepage/components/HomeHeader.module.css` 전체를 아래로 교체한다.

```css
/* 주의: .header에 backdrop-filter/transform을 걸면 모바일 메뉴(position: fixed)의
   기준이 헤더 박스로 바뀌어 메뉴가 헤더 높이 안에 갇힌다. 불투명 배경만 쓴다. */
.header {
  position: sticky;
  top: 0;
  z-index: 100;
  height: var(--home-header-h);
  background: #ffffff;
  border-bottom: 1px solid var(--home-line);
}

.inner {
  max-width: var(--home-max);
  height: 100%;
  margin: 0 auto;
  padding: 0 var(--home-gutter);
  display: flex;
  align-items: center;
  gap: 32px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  font-size: 18px;
  font-weight: 800;
  color: var(--home-ink);
  text-decoration: none;
}

.logoIcon {
  width: 28px;
  height: 28px;
}

.menu {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

.navList {
  display: flex;
  gap: clamp(16px, 2.4vw, 32px);
  list-style: none;
}

.navLink {
  font-size: 15px;
  font-weight: 500;
  color: var(--home-ink);
  text-decoration: none;
  white-space: nowrap;
}

.navLink:hover,
.navLinkActive {
  color: var(--home-blue);
}

.navLinkActive {
  font-weight: 700;
}

.ctaBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 18px;
  border-radius: 8px;
  background: var(--home-blue);
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
}

.menuToggle {
  display: none;
  margin-left: auto;
  width: 40px;
  height: 40px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border-radius: 8px;
  background: transparent;
}

.bar {
  width: 22px;
  height: 2px;
  border-radius: 1px;
  background: var(--home-ink);
}

@media (max-width: 767px) {
  .menuToggle {
    display: flex;
  }

  .menu {
    display: none;
    position: fixed;
    top: var(--home-header-h);
    left: 0;
    right: 0;
    bottom: 0;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: 24px;
    padding: 24px var(--home-gutter);
    background: #ffffff;
    overflow-y: auto;
  }

  .menuOpen {
    display: flex;
  }

  .navList {
    flex-direction: column;
    gap: 0;
  }

  .navLink {
    display: block;
    padding: 16px 0;
    font-size: 17px;
    border-bottom: 1px solid var(--home-line);
  }

  .ctaBtn {
    height: 48px;
    font-size: 16px;
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/components/HomeHeader.test.jsx`
Expected: PASS (10 tests)

`HomePage.test.jsx`는 이 시점에 `HomeHeader`에 옛 props(`actions`)를 넘기므로 깨진다. Task 10에서 지우므로 여기서는 고치지 않는다. 대신 Task 4~9 동안 `npx vitest run src/features/homepage/components src/features/homepage/content src/features/homepage/mailto.test.js`처럼 경로를 지정해 확인한다.

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/components/HomeHeader.jsx src/features/homepage/components/HomeHeader.module.css src/features/homepage/components/HomeHeader.test.jsx
git commit -m "feat: rebuild homepage header with page menu and inquiry CTA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: 푸터 (COM03)

**Files:**
- Modify: `src/features/homepage/components/HomeFooter.jsx`
- Modify: `src/features/homepage/components/HomeFooter.module.css`
- Test: `src/features/homepage/components/HomeFooter.test.jsx` (전체 교체)

- [ ] **Step 1: 테스트 교체**

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import HomeFooter from './HomeFooter'
import { FOOTER, CONTACT_EMAIL } from '../content/common'

const FULL = {
  companyName: '머니빌리지',
  ceo: '홍길동',
  businessNumber: '000-00-00000',
  address: '서울시 어딘가',
  phone: '02-000-0000',
  patent: '특허 제10-****123호',
  copyright: '© 2026 머니빌리지',
}

describe('HomeFooter', () => {
  it('사업자 정보·이메일·특허 표기·저작권을 보여준다', () => {
    render(<HomeFooter footer={FULL} email={CONTACT_EMAIL} />)
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByText('머니빌리지')).toBeInTheDocument()
    for (const label of ['대표자', '사업자등록번호', '주소', '전화', '이메일']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText('000-00-00000')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: CONTACT_EMAIL })).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`)
    expect(screen.getByText('특허 제10-****123호')).toBeInTheDocument()
    expect(screen.getByText('© 2026 머니빌리지')).toBeInTheDocument()
  })

  it('빈 항목은 숨긴다', () => {
    render(<HomeFooter footer={FOOTER} email={CONTACT_EMAIL} />)
    expect(screen.queryByText('대표자')).not.toBeInTheDocument()
    expect(screen.queryByText('사업자등록번호')).not.toBeInTheDocument()
    expect(screen.queryByText('주소')).not.toBeInTheDocument()
    expect(screen.queryByText('전화')).not.toBeInTheDocument()
    expect(screen.queryByText(/특허/)).not.toBeInTheDocument()
    expect(screen.getByText('이메일')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/components/HomeFooter.test.jsx`
Expected: FAIL — `HomeFooter`가 `contact` prop을 기대해 `Cannot read properties of undefined`

- [ ] **Step 3: 구현**

`src/features/homepage/components/HomeFooter.jsx`

```jsx
import layout from '../homeLayout.module.css'
import styles from './HomeFooter.module.css'

export default function HomeFooter({ footer, email }) {
  const details = [
    { label: '대표자', value: footer.ceo },
    { label: '사업자등록번호', value: footer.businessNumber },
    { label: '주소', value: footer.address },
    { label: '전화', value: footer.phone },
    { label: '이메일', value: email, href: `mailto:${email}` },
  ].filter((detail) => detail.value)

  return (
    <footer className={styles.footer}>
      <div className={layout.container}>
        <p className={styles.name}>{footer.companyName}</p>
        {details.length > 0 && (
          <dl className={styles.details}>
            {details.map((detail) => (
              <div key={detail.label} className={styles.detail}>
                <dt>{detail.label}</dt>
                <dd>{detail.href ? <a href={detail.href}>{detail.value}</a> : detail.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {footer.patent && <p className={styles.patent}>{footer.patent}</p>}
        <p className={styles.copyright}>{footer.copyright}</p>
      </div>
    </footer>
  )
}
```

`src/features/homepage/components/HomeFooter.module.css`에서 `.footer`의 `scroll-margin-top` 줄을 지우고, `.inquiry` 블록을 아래로 바꾼다.

```css
.patent {
  margin-top: 12px;
  font-size: 13px;
  color: var(--home-ink-2);
}

.detail a {
  color: inherit;
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/components/HomeFooter.test.jsx`
Expected: PASS (2 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/components/HomeFooter.jsx src/features/homepage/components/HomeFooter.module.css src/features/homepage/components/HomeFooter.test.jsx
git commit -m "feat: show business info, email and patent in homepage footer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: 히어로·소개·갤러리 섹션 수정 (MAIN01, ABT-01, ABT-07)

**Files:**
- Modify: `src/features/homepage/components/HeroSection.jsx`, `HeroSection.module.css`, `HeroSection.test.jsx`
- Modify: `src/features/homepage/components/AboutSection.jsx`, `AboutSection.module.css`, `AboutSection.test.jsx`
- Modify: `src/features/homepage/components/GallerySection.jsx`, `GallerySection.test.jsx`

- [ ] **Step 1: 테스트 교체**

`HeroSection.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import HeroSection from './HeroSection'
import { HERO } from '../content/main'

function renderHero() {
  return render(<MemoryRouter><HeroSection hero={HERO} /></MemoryRouter>)
}

describe('HeroSection', () => {
  it('한국어 메인 문구를 h1로, 영문 보조 문구를 함께 보여준다', () => {
    renderHero()
    expect(screen.getByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
    expect(screen.getByText('Play the Game, Learn the World.')).toBeInTheDocument()
  })

  it('커리큘럼 보기는 /curriculum, 도입 문의하기는 /contact로 연결한다', () => {
    renderHero()
    expect(screen.getByRole('link', { name: '커리큘럼 보기' })).toHaveAttribute('href', '/curriculum')
    expect(screen.getByRole('link', { name: '도입 문의하기' })).toHaveAttribute('href', '/contact')
  })
})
```

`AboutSection.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AboutSection from './AboutSection'
import { WHAT_IS } from '../content/about'

describe('AboutSection', () => {
  it('머니빌리지란? 제목을 h1로, 소개 문단을 모두 보여준다', () => {
    render(<AboutSection whatIs={WHAT_IS} />)
    expect(screen.getByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
    for (const paragraph of WHAT_IS.body) {
      expect(screen.getByText(paragraph)).toBeInTheDocument()
    }
  })

  it('게임 전체 사진이 없으면 대체 텍스트가 있는 자리 표시를 그린다', () => {
    render(<AboutSection whatIs={WHAT_IS} />)
    expect(screen.getByRole('img', { name: WHAT_IS.image.alt })).toHaveAttribute('data-testid', 'image-placeholder')
  })
})
```

`GallerySection.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import GallerySection from './GallerySection'
import { GALLERY } from '../content/about'

describe('GallerySection', () => {
  it('제목과 사진 7칸을 보여준다', () => {
    render(<GallerySection gallery={GALLERY} />)
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 갤러리' })).toBeInTheDocument()
    expect(screen.getAllByTestId('image-placeholder')).toHaveLength(7)
  })

  it('featured 칸은 하나만 표시한다', () => {
    const { container } = render(<GallerySection gallery={GALLERY} />)
    expect(container.querySelectorAll('[data-featured="true"]')).toHaveLength(1)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/components/HeroSection.test.jsx src/features/homepage/components/AboutSection.test.jsx src/features/homepage/components/GallerySection.test.jsx`
Expected: HeroSection FAIL(영문 보조 문구 없음), AboutSection FAIL(`whatIs` prop 미지원). GallerySection은 PASS여도 된다.

- [ ] **Step 3: 구현**

`HeroSection.jsx` — 공용 버튼 스타일을 쓰고 보조 문구를 추가한다.

```jsx
import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import styles from './HeroSection.module.css'

const VARIANT_CLASS = { primary: layout.buttonPrimary, secondary: layout.buttonSecondary }

export default function HeroSection({ hero }) {
  return (
    <section className={styles.hero}>
      <div className={`${styles.blob} ${styles.blobA}`} aria-hidden="true" />
      <div className={`${styles.blob} ${styles.blobB}`} aria-hidden="true" />
      <div className={`${layout.container} ${styles.content}`}>
        <h1 className={styles.title}>{hero.title}</h1>
        <p className={styles.subtitle} lang="en">{hero.subtitle}</p>
        <div className={layout.ctaRow}>
          {hero.ctas.map((cta) => (
            <Link key={cta.to} to={cta.to} className={`${layout.button} ${VARIANT_CLASS[cta.variant] ?? ''}`}>
              {cta.label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
```

`HeroSection.module.css` — `.title`부터 파일 끝까지(`.title`, `.ctas`, `.cta`, `.primary`, `.secondary`, 미디어쿼리)를 아래로 교체한다. `.hero`, `.blob*`, `.content`는 그대로 둔다.

```css
.title {
  max-width: 14em;
  font-size: clamp(30px, 4.6vw, 52px);
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.03em;
  word-break: keep-all;
  color: #111111;
}

.subtitle {
  margin-top: 12px;
  font-size: clamp(14px, 1.6vw, 18px);
  font-weight: 600;
  color: rgba(17, 17, 17, 0.6);
}
```

`AboutSection.jsx`

```jsx
import HomeSection from './HomeSection'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './AboutSection.module.css'

/** ABT-01 머니빌리지란? — 소개 페이지 첫 섹션이라 제목이 h1이다. */
export default function AboutSection({ whatIs }) {
  return (
    <HomeSection title={whatIs.title} headingLevel={1}>
      <div className={styles.grid}>
        <div className={styles.photo}>
          <ImageOrPlaceholder image={whatIs.image} loading="eager" />
        </div>
        <div className={styles.body}>
          {whatIs.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </div>
    </HomeSection>
  )
}
```

`AboutSection.module.css` 전체를 교체한다.

```css
.grid {
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  gap: clamp(24px, 4vw, 48px);
  align-items: center;
}

.photo {
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
}

.body p {
  font-size: 16px;
  line-height: 1.75;
  word-break: keep-all;
}

.body p + p {
  margin-top: 12px;
}

@media (max-width: 1023px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
```

`GallerySection.jsx` — `<section id="gallery" ...>`를 `<section className={layout.section}>`로 바꾼다(앵커 id 제거). 나머지는 그대로.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/components/HeroSection.test.jsx src/features/homepage/components/AboutSection.test.jsx src/features/homepage/components/GallerySection.test.jsx`
Expected: PASS (6 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/components/HeroSection.jsx src/features/homepage/components/HeroSection.module.css src/features/homepage/components/HeroSection.test.jsx src/features/homepage/components/AboutSection.jsx src/features/homepage/components/AboutSection.module.css src/features/homepage/components/AboutSection.test.jsx src/features/homepage/components/GallerySection.jsx src/features/homepage/components/GallerySection.test.jsx
git commit -m "feat: update hero, about and gallery sections for phase 1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: 신규 콘텐츠 컴포넌트

각 컴포넌트는 데이터만 그리는 블록이다(섹션 틀은 페이지에서 `HomeSection`으로 감싼다). 하위 단계별로 테스트 → 구현 → 확인 순서로 진행하고, 마지막에 한 번 커밋한다.

**Files (모두 `src/features/homepage/components/`):**
- Create: `StageSummary.jsx/.module.css/.test.jsx`
- Create: `AdoptionCards.jsx/.module.css/.test.jsx`
- Create: `EduSteps.jsx/.module.css/.test.jsx`
- Create: `TrustList.jsx/.module.css/.test.jsx`
- Create: `PartnerCard.jsx/.module.css/.test.jsx`
- Create: `StageTable.jsx/.module.css/.test.jsx`
- Create: `EmailInquiry.jsx/.module.css/.test.jsx`

- [ ] **Step 1: StageSummary (MAIN04) 테스트**

`StageSummary.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import StageSummary from './StageSummary'
import { STAGES } from '../content/curriculum'

describe('StageSummary', () => {
  it('4단계 이름과 요약을 순서대로 보여주고 각 칸을 /curriculum으로 연결한다', () => {
    render(<MemoryRouter><StageSummary stages={STAGES} to="/curriculum" /></MemoryRouter>)
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    items.forEach((item, i) => {
      expect(within(item).getByText(STAGES[i].name)).toBeInTheDocument()
      expect(within(item).getByText(STAGES[i].summary)).toBeInTheDocument()
      expect(within(item).getByRole('link')).toHaveAttribute('href', '/curriculum')
    })
  })

  it('단원 이름은 보여주지 않는다', () => {
    render(<MemoryRouter><StageSummary stages={STAGES} to="/curriculum" /></MemoryRouter>)
    expect(screen.queryByText(STAGES[0].units[0])).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: StageSummary 구현**

`StageSummary.jsx`

```jsx
import { Link } from 'react-router-dom'
import styles from './StageSummary.module.css'

/** MAIN04 과정 요약 4칸. 단원 이름은 커리큘럼 페이지에서만 보여준다. */
export default function StageSummary({ stages, to }) {
  return (
    <ol className={styles.list}>
      {stages.map((stage, i) => (
        <li key={stage.key}>
          <Link to={to} className={styles.card}>
            <span className={styles.step}>STEP {i + 1}</span>
            <strong className={styles.name}>{stage.name}</strong>
            <span className={styles.summary}>{stage.summary}</span>
          </Link>
        </li>
      ))}
    </ol>
  )
}
```

`StageSummary.module.css`

```css
.list {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  list-style: none;
}

.card {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 24px;
  border: 1px solid var(--home-line);
  border-radius: 12px;
  background: #ffffff;
  color: var(--home-ink);
  text-decoration: none;
}

.card:hover {
  border-color: var(--home-blue);
}

.step {
  font-size: 12px;
  font-weight: 700;
  color: var(--home-blue);
}

.name {
  font-size: 20px;
}

.summary {
  font-size: 14px;
  line-height: 1.6;
  color: var(--home-ink-2);
  word-break: keep-all;
}

@media (max-width: 1023px) {
  .list {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 479px) {
  .list {
    grid-template-columns: 1fr;
  }
}
```

Run: `npx vitest run src/features/homepage/components/StageSummary.test.jsx` → Expected: PASS (2 tests)

- [ ] **Step 3: AdoptionCards (MAIN05, CON-01) 테스트**

`AdoptionCards.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AdoptionCards from './AdoptionCards'
import { ADOPTION_TYPES } from '../content/contact'

const PRICE = /₩|\d[\d,]*\s*(원|만원)/

describe('AdoptionCards', () => {
  it('요약형은 카드 3장에 제목과 요약만 보여준다', () => {
    render(<AdoptionCards items={ADOPTION_TYPES} />)
    const cards = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(cards).toHaveLength(3)
    expect(within(cards[0]).getByRole('heading', { level: 3, name: ADOPTION_TYPES[0].title })).toBeInTheDocument()
    expect(screen.queryByText(ADOPTION_TYPES[0].details[0])).not.toBeInTheDocument()
  })

  it('상세형은 세부 항목까지 보여준다', () => {
    render(<AdoptionCards items={ADOPTION_TYPES} variant="detail" />)
    for (const type of ADOPTION_TYPES) {
      for (const detail of type.details) {
        expect(screen.getByText(detail)).toBeInTheDocument()
      }
    }
  })

  it('가격을 표기하지 않는다 (CON-01)', () => {
    const { container } = render(<AdoptionCards items={ADOPTION_TYPES} variant="detail" />)
    expect(container.textContent).not.toMatch(PRICE)
  })
})
```

- [ ] **Step 4: AdoptionCards 구현**

`AdoptionCards.jsx`

```jsx
import styles from './AdoptionCards.module.css'

/** 도입 방식 카드 3장. summary: 메인 요약(MAIN05), detail: 문의 페이지(CON-01). 가격은 쓰지 않는다. */
export default function AdoptionCards({ items, variant = 'summary' }) {
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.key} className={styles.card}>
          <h3 className={styles.title}>{item.title}</h3>
          <p className={styles.summary}>{item.summary}</p>
          {variant === 'detail' && (
            <ul className={styles.details}>
              {item.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}
```

`AdoptionCards.module.css`

```css
.list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  list-style: none;
}

.card {
  padding: 28px 24px;
  border-radius: 12px;
  background: var(--home-soft);
}

.title {
  font-size: 19px;
  font-weight: 700;
}

.summary {
  margin-top: 8px;
  font-size: 15px;
  line-height: 1.6;
  color: var(--home-ink-2);
  word-break: keep-all;
}

.details {
  margin-top: 16px;
  padding-left: 18px;
  font-size: 14px;
  line-height: 1.8;
}

@media (max-width: 1023px) {
  .list {
    grid-template-columns: 1fr;
  }
}
```

Run: `npx vitest run src/features/homepage/components/AdoptionCards.test.jsx` → Expected: PASS (3 tests)

- [ ] **Step 5: EduSteps (ABT-02) 테스트**

`EduSteps.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import EduSteps from './EduSteps'
import { EDU_STEPS } from '../content/about'

describe('EduSteps', () => {
  it('4단계를 순서대로 아이콘 자리·제목·설명과 함께 보여준다', () => {
    render(<EduSteps steps={EDU_STEPS.steps} />)
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    items.forEach((item, i) => {
      expect(within(item).getByRole('heading', { level: 3, name: EDU_STEPS.steps[i].title })).toBeInTheDocument()
      expect(within(item).getByText(EDU_STEPS.steps[i].description)).toBeInTheDocument()
      expect(within(item).getByTestId('image-placeholder')).toBeInTheDocument()
    })
  })
})
```

- [ ] **Step 6: EduSteps 구현**

`EduSteps.jsx`

```jsx
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './EduSteps.module.css'

/** ABT-02 교육 방식 4단계. 아이콘은 content/about.js의 icon.src만 바꾸면 된다. */
export default function EduSteps({ steps }) {
  return (
    <ol className={styles.list}>
      {steps.map((step) => (
        <li key={step.title} className={styles.step}>
          <div className={styles.icon}>
            <ImageOrPlaceholder image={step.icon} />
          </div>
          <h3 className={styles.title}>{step.title}</h3>
          <p className={styles.description}>{step.description}</p>
        </li>
      ))}
    </ol>
  )
}
```

`EduSteps.module.css`

```css
.list {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 24px;
  list-style: none;
  counter-reset: edu-step;
}

.step {
  text-align: center;
}

.icon {
  width: 88px;
  height: 88px;
  margin: 0 auto;
  border-radius: 50%;
  overflow: hidden;
}

.title {
  margin-top: 16px;
  font-size: 17px;
  font-weight: 700;
}

.title::before {
  counter-increment: edu-step;
  content: counter(edu-step) '. ';
  color: var(--home-blue);
}

.description {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--home-ink-2);
  word-break: keep-all;
}

@media (max-width: 767px) {
  .list {
    grid-template-columns: repeat(2, 1fr);
  }
}
```

Run: `npx vitest run src/features/homepage/components/EduSteps.test.jsx` → Expected: PASS (1 test)

- [ ] **Step 7: TrustList (ABT-05) 테스트**

`TrustList.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import TrustList from './TrustList'
import { TRUST } from '../content/about'

describe('TrustList', () => {
  it('특허와 진행 이력을 나눠 보여준다', () => {
    render(<TrustList patents={TRUST.patents} history={TRUST.history} />)
    expect(screen.getByRole('heading', { level: 3, name: '특허' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '진행 이력' })).toBeInTheDocument()
    for (const text of [...TRUST.patents, ...TRUST.history]) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
  })

  it('빈 목록은 제목까지 숨긴다', () => {
    render(<TrustList patents={[]} history={['정규 수업 운영']} />)
    expect(screen.queryByRole('heading', { name: '특허' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '진행 이력' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 8: TrustList 구현**

`TrustList.jsx`

```jsx
import styles from './TrustList.module.css'

/** ABT-05 신뢰 근거. 특허 번호는 가린 문자열 그대로, 진행 이력에는 기관 이름을 쓰지 않는다. */
export default function TrustList({ patents, history }) {
  const groups = [
    { title: '특허', items: patents },
    { title: '진행 이력', items: history },
  ].filter((group) => group.items.length > 0)

  return (
    <div className={styles.groups}>
      {groups.map((group) => (
        <div key={group.title} className={styles.group}>
          <h3 className={styles.title}>{group.title}</h3>
          <ul className={styles.items}>
            {group.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
```

`TrustList.module.css`

```css
.groups {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

.group {
  padding: 24px;
  border: 1px solid var(--home-line);
  border-radius: 12px;
}

.title {
  font-size: 17px;
  font-weight: 700;
}

.items {
  margin-top: 12px;
  padding-left: 18px;
  font-size: 15px;
  line-height: 1.8;
}

@media (max-width: 767px) {
  .groups {
    grid-template-columns: 1fr;
  }
}
```

Run: `npx vitest run src/features/homepage/components/TrustList.test.jsx` → Expected: PASS (2 tests)

- [ ] **Step 9: PartnerCard (ABT-06) 테스트**

`PartnerCard.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import PartnerCard from './PartnerCard'
import { PARTNER } from '../content/about'

describe('PartnerCard', () => {
  it('파트너 이름과 소개를 보여준다', () => {
    render(<PartnerCard partner={PARTNER} />)
    expect(screen.getByRole('heading', { level: 3, name: '코드코드영재학원' })).toBeInTheDocument()
    expect(screen.getByText(PARTNER.description)).toBeInTheDocument()
  })

  it('로고가 없으면 로고 자리를 그리지 않는다', () => {
    render(<PartnerCard partner={PARTNER} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.queryByTestId('image-placeholder')).not.toBeInTheDocument()
  })

  it('로고가 있으면 대체 텍스트와 함께 보여준다', () => {
    const partner = { ...PARTNER, logo: { src: '/homepage/partner-logo.png', alt: '코드코드영재학원 로고' } }
    render(<PartnerCard partner={partner} />)
    expect(screen.getByRole('img', { name: '코드코드영재학원 로고' })).toHaveAttribute('src', '/homepage/partner-logo.png')
  })
})
```

- [ ] **Step 10: PartnerCard 구현**

`PartnerCard.jsx`

```jsx
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './PartnerCard.module.css'

/** ABT-06 운영 파트너. 로고가 아직 없으면 로고 자리 자체를 숨긴다. */
export default function PartnerCard({ partner }) {
  return (
    <div className={styles.card}>
      {partner.logo?.src && (
        <div className={styles.logo}>
          <ImageOrPlaceholder image={partner.logo} />
        </div>
      )}
      <div>
        <h3 className={styles.name}>{partner.name}</h3>
        <p className={styles.description}>{partner.description}</p>
      </div>
    </div>
  )
}
```

`PartnerCard.module.css`

```css
.card {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 28px;
  border-radius: 12px;
  background: var(--home-soft);
}

.logo {
  flex-shrink: 0;
  width: 120px;
  height: 120px;
  border-radius: 12px;
  overflow: hidden;
  background: #ffffff;
}

.logo img {
  object-fit: contain;
}

.name {
  font-size: 20px;
  font-weight: 700;
}

.description {
  margin-top: 8px;
  font-size: 15px;
  line-height: 1.7;
  word-break: keep-all;
}

@media (max-width: 767px) {
  .card {
    flex-direction: column;
    align-items: flex-start;
  }
}
```

Run: `npx vitest run src/features/homepage/components/PartnerCard.test.jsx` → Expected: PASS (3 tests)

- [ ] **Step 11: StageTable (CUR-02) 테스트**

`StageTable.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect } from 'vitest'
import StageTable from './StageTable'
import { STAGES } from '../content/curriculum'

describe('StageTable', () => {
  it('PC용 표에 4단계와 단원 이름을 보여준다', () => {
    render(<StageTable stages={STAGES} />)
    const table = screen.getByRole('table')
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(5) // 머리글 1 + 단계 4
    expect(within(rows[1]).getByText('기본')).toBeInTheDocument()
    expect(within(rows[1]).getByText(STAGES[0].units.join(' · '))).toBeInTheDocument()
  })

  it('좁은 화면용 카드 4장은 접혀 있고, 누르면 단원 이름을 펼친다', async () => {
    render(<StageTable stages={STAGES} />)
    const toggles = screen.getAllByRole('button')
    expect(toggles).toHaveLength(4)
    toggles.forEach((t) => expect(t).toHaveAttribute('aria-expanded', 'false'))

    await userEvent.click(toggles[0])
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'true')
    const panel = document.getElementById(toggles[0].getAttribute('aria-controls'))
    expect(panel).not.toBeNull()
    expect(within(panel).getAllByRole('listitem')).toHaveLength(STAGES[0].units.length)

    await userEvent.click(toggles[1])
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'true') // 여러 장 동시에 펼침
    expect(toggles[1]).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(toggles[0])
    expect(toggles[0]).toHaveAttribute('aria-expanded', 'false')
  })
})
```

- [ ] **Step 12: StageTable 구현**

`StageTable.jsx`

```jsx
import { useState } from 'react'
import styles from './StageTable.module.css'

/**
 * CUR-02 4단계 과정. PC(≥1024px)는 표, 그보다 좁으면 펼침 카드.
 * 두 형태를 모두 그리고 CSS 미디어쿼리로 하나만 보여 준다.
 */
export default function StageTable({ stages }) {
  const [openKeys, setOpenKeys] = useState(() => new Set())

  function toggle(key) {
    setOpenKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">단계</th>
            <th scope="col">과정</th>
            <th scope="col">내용</th>
            <th scope="col">단원</th>
          </tr>
        </thead>
        <tbody>
          {stages.map((stage, i) => (
            <tr key={stage.key}>
              <td>{i + 1}단계</td>
              <th scope="row">{stage.name}</th>
              <td>{stage.summary}</td>
              <td>{stage.units.join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className={styles.cards}>
        {stages.map((stage, i) => {
          const open = openKeys.has(stage.key)
          const panelId = `stage-units-${stage.key}`
          return (
            <li key={stage.key} className={styles.card}>
              <button
                type="button"
                className={styles.cardHead}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggle(stage.key)}
              >
                <span className={styles.cardStep}>{i + 1}단계</span>
                <strong className={styles.cardName}>{stage.name}</strong>
                <span className={styles.cardSummary}>{stage.summary}</span>
                <span className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} aria-hidden="true" />
              </button>
              {open && (
                <ul id={panelId} className={styles.units}>
                  {stage.units.map((unit) => (
                    <li key={unit}>{unit}</li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
```

`StageTable.module.css`

```css
.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;
}

.table th,
.table td {
  padding: 16px;
  border-bottom: 1px solid var(--home-line);
  text-align: left;
  vertical-align: top;
  line-height: 1.6;
  word-break: keep-all;
}

.table thead th {
  background: var(--home-soft);
  font-size: 14px;
  color: var(--home-ink-2);
}

.table tbody th {
  font-weight: 700;
  white-space: nowrap;
}

.cards {
  display: none;
  list-style: none;
}

.card {
  border: 1px solid var(--home-line);
  border-radius: 12px;
  overflow: hidden;
}

.card + .card {
  margin-top: 12px;
}

.cardHead {
  position: relative;
  width: 100%;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 12px;
  padding: 18px 48px 18px 18px;
  background: #ffffff;
  text-align: left;
  color: var(--home-ink);
}

.cardStep {
  font-size: 12px;
  font-weight: 700;
  color: var(--home-blue);
  align-self: center;
}

.cardName {
  font-size: 18px;
}

.cardSummary {
  grid-column: 1 / -1;
  font-size: 14px;
  color: var(--home-ink-2);
}

.chevron {
  position: absolute;
  top: 24px;
  right: 20px;
  width: 10px;
  height: 10px;
  border-right: 2px solid var(--home-ink-2);
  border-bottom: 2px solid var(--home-ink-2);
  transform: rotate(45deg);
  transition: transform 0.2s;
}

.chevronOpen {
  transform: rotate(-135deg);
}

.units {
  padding: 0 18px 18px 36px;
  font-size: 15px;
  line-height: 1.8;
}

@media (max-width: 1023px) {
  .table {
    display: none;
  }

  .cards {
    display: block;
  }
}
```

Run: `npx vitest run src/features/homepage/components/StageTable.test.jsx` → Expected: PASS (2 tests)

- [ ] **Step 13: EmailInquiry 테스트**

`EmailInquiry.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import EmailInquiry from './EmailInquiry'
import { MAIL_TEMPLATE, REPLY_NOTICE } from '../content/contact'
import { CONTACT_EMAIL } from '../content/common'
import { toast } from '../../../utils/toast'

vi.mock('../../../utils/toast', () => ({ toast: vi.fn() }))

function renderInquiry(type) {
  return render(
    <EmailInquiry email={CONTACT_EMAIL} template={MAIL_TEMPLATE} type={type} notice={REPLY_NOTICE} />
  )
}

function mailtoParams() {
  const href = screen.getByRole('link', { name: '메일 보내기' }).getAttribute('href')
  expect(href.startsWith(`mailto:${CONTACT_EMAIL}?`)).toBe(true)
  return new URL(href).searchParams
}

const originalClipboard = navigator.clipboard

beforeEach(() => {
  toast.mockClear()
})

afterEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: originalClipboard, configurable: true })
})

describe('EmailInquiry', () => {
  it('이메일 주소와 답장 안내를 보여준다', () => {
    renderInquiry()
    expect(screen.getByText(CONTACT_EMAIL)).toBeInTheDocument()
    expect(screen.getByText(REPLY_NOTICE)).toBeInTheDocument()
  })

  it('기본 문의 메일은 [도입 문의] 제목과 8개 항목 양식을 채운다', () => {
    renderInquiry()
    const params = mailtoParams()
    expect(params.get('subject')).toBe('[도입 문의]')
    const lines = params.get('body').split('\r\n')
    expect(lines).toHaveLength(8)
    expect(lines[0]).toBe('문의 유형: 도입 문의')
  })

  it('커리큘럼 요청이면 [상세 커리큘럼 요청] 제목으로 채운다', () => {
    renderInquiry('curriculum')
    const params = mailtoParams()
    expect(params.get('subject')).toBe('[상세 커리큘럼 요청]')
    expect(params.get('body').split('\r\n')[0]).toBe('문의 유형: 상세 커리큘럼 요청')
  })

  it('주소 복사에 성공하면 복사 완료 토스트를 띄운다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderInquiry()
    await userEvent.click(screen.getByRole('button', { name: '주소 복사' }))
    expect(writeText).toHaveBeenCalledWith(CONTACT_EMAIL)
    expect(toast).toHaveBeenCalledWith('이메일 주소를 복사했어요.')
  })

  it('복사에 실패하면 직접 복사 안내 토스트를 띄운다', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderInquiry()
    await userEvent.click(screen.getByRole('button', { name: '주소 복사' }))
    expect(toast).toHaveBeenCalledWith('주소를 길게 눌러 복사해 주세요.')
  })

  it('클립보드 API가 없으면 직접 복사 안내 토스트를 띄운다', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    renderInquiry()
    await userEvent.click(screen.getByRole('button', { name: '주소 복사' }))
    expect(toast).toHaveBeenCalledWith('주소를 길게 눌러 복사해 주세요.')
  })
})
```

주의: `userEvent.click`은 기본 설정에서 자체 클립보드 스텁을 `navigator.clipboard`에 붙일 수 있다. 위 테스트는 `renderInquiry()` 이후가 아니라 **이전에** `defineProperty`를 하고, `userEvent.setup()`을 쓰지 않으므로 스텁이 덮어쓰지 않는다. 만약 실행 시 `writeText`가 호출되지 않았다고 나오면 각 테스트에서 `const user = userEvent.setup()`을 먼저 호출한 **다음에** `defineProperty`를 하고 `user.click(...)`을 쓴다.

- [ ] **Step 14: EmailInquiry 구현**

`EmailInquiry.jsx`

```jsx
import { toast } from '../../../utils/toast'
import { buildInquiryMail, buildMailtoHref } from '../mailto'
import layout from '../homeLayout.module.css'
import styles from './EmailInquiry.module.css'

const COPIED = '이메일 주소를 복사했어요.'
const COPY_MANUALLY = '주소를 길게 눌러 복사해 주세요.'

/** 문의 이메일 안내. type이 'curriculum'이면 상세 커리큘럼 요청 양식으로 채운다. */
export default function EmailInquiry({ email, template, type, notice }) {
  const href = buildMailtoHref(email, buildInquiryMail(template, type))

  async function copyAddress() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(email)
      toast(COPIED)
    } catch {
      toast(COPY_MANUALLY)
    }
  }

  return (
    <div className={styles.box}>
      <p className={styles.label}>문의 메일</p>
      <p className={styles.email}>{email}</p>
      <div className={layout.ctaRow}>
        <a href={href} className={`${layout.button} ${layout.buttonPrimary}`}>메일 보내기</a>
        <button type="button" className={`${layout.button} ${layout.buttonSecondary}`} onClick={copyAddress}>
          주소 복사
        </button>
      </div>
      <p className={styles.notice}>{notice}</p>
    </div>
  )
}
```

`EmailInquiry.module.css`

```css
.box {
  padding: clamp(28px, 5vw, 48px);
  border-radius: 16px;
  background: var(--home-soft);
  text-align: center;
}

.label {
  font-size: 14px;
  font-weight: 600;
  color: var(--home-ink-2);
}

.email {
  margin-top: 8px;
  font-size: clamp(20px, 3.4vw, 32px);
  font-weight: 800;
  letter-spacing: -0.01em;
  word-break: break-all;
  user-select: all;
}

.box > div {
  justify-content: center;
}

.notice {
  margin-top: 20px;
  font-size: 14px;
  color: var(--home-ink-2);
}
```

Run: `npx vitest run src/features/homepage/components/EmailInquiry.test.jsx` → Expected: PASS (6 tests)

- [ ] **Step 15: 전체 컴포넌트 확인 후 커밋**

Run: `npx vitest run src/features/homepage/components/StageSummary.test.jsx src/features/homepage/components/AdoptionCards.test.jsx src/features/homepage/components/EduSteps.test.jsx src/features/homepage/components/TrustList.test.jsx src/features/homepage/components/PartnerCard.test.jsx src/features/homepage/components/StageTable.test.jsx src/features/homepage/components/EmailInquiry.test.jsx`
Expected: PASS (19 tests)

```bash
git add src/features/homepage/components/StageSummary.* src/features/homepage/components/AdoptionCards.* src/features/homepage/components/EduSteps.* src/features/homepage/components/TrustList.* src/features/homepage/components/PartnerCard.* src/features/homepage/components/StageTable.* src/features/homepage/components/EmailInquiry.*
git commit -m "feat: add phase 1 homepage content components

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: 페이지 4개

**Files (모두 `src/features/homepage/pages/`):**
- Create: `MainPage.jsx`, `MainPage.module.css`, `MainPage.test.jsx`
- Create: `AboutPage.jsx`, `AboutPage.test.jsx`
- Create: `CurriculumPage.jsx`, `CurriculumPage.module.css`, `CurriculumPage.test.jsx`
- Create: `ContactPage.jsx`, `ContactPage.test.jsx`

- [ ] **Step 1: 페이지 테스트 작성**

`MainPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import MainPage from './MainPage'
import { HERO, INTRO, STAGE_SUMMARY, ADOPTION_SUMMARY } from '../content/main'
import { ADOPTION_TYPES } from '../content/contact'

function renderMain() {
  return render(<MemoryRouter><MainPage /></MemoryRouter>)
}

describe('MainPage', () => {
  it('메인 문구와 버튼 2개를 보여준다 (MAIN01)', () => {
    renderMain()
    expect(screen.getByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '커리큘럼 보기' })).toHaveAttribute('href', '/curriculum')
    expect(screen.getAllByRole('link', { name: '도입 문의하기' })[0]).toHaveAttribute('href', '/contact')
  })

  it('한 줄 소개와 수업 사진을 보여준다 (MAIN02)', () => {
    renderMain()
    expect(screen.getByText(INTRO.text)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: INTRO.image.alt })).toBeInTheDocument()
  })

  it('과정 요약 4칸과 커리큘럼 링크를 보여준다 (MAIN04)', () => {
    renderMain()
    expect(screen.getByRole('heading', { level: 2, name: STAGE_SUMMARY.title })).toBeInTheDocument()
    for (const name of ['기본', '심화', '응용', '마스터']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: STAGE_SUMMARY.cta.label })).toHaveAttribute('href', '/curriculum')
  })

  it('도입 방식 3가지 요약과 문의 버튼을 보여준다 (MAIN05)', () => {
    renderMain()
    expect(screen.getByRole('heading', { level: 2, name: ADOPTION_SUMMARY.title })).toBeInTheDocument()
    for (const type of ADOPTION_TYPES) {
      expect(screen.getByRole('heading', { level: 3, name: type.title })).toBeInTheDocument()
    }
    const inquiryLinks = screen.getAllByRole('link', { name: '도입 문의하기' })
    expect(inquiryLinks).toHaveLength(2)
    inquiryLinks.forEach((link) => expect(link).toHaveAttribute('href', '/contact'))
  })
})
```

`AboutPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import AboutPage from './AboutPage'

describe('AboutPage', () => {
  it('소개·교육 방식·신뢰 근거·운영 파트너·갤러리 섹션을 순서대로 보여준다', () => {
    render(<MemoryRouter><AboutPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(h2).toEqual(['교육 방식', '믿을 수 있는 교육', '운영 파트너', '머니빌리지 갤러리'])
    expect(screen.getByRole('heading', { level: 3, name: '코드코드영재학원' })).toBeInTheDocument()
  })
})
```

`CurriculumPage.test.jsx`

```jsx
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import CurriculumPage from './CurriculumPage'
import { OVERVIEW } from '../content/curriculum'

function renderCurriculum() {
  return render(<MemoryRouter><CurriculumPage /></MemoryRouter>)
}

describe('CurriculumPage', () => {
  it('제목과 대상·운영 4항목을 보여준다 (CUR-01)', () => {
    renderCurriculum()
    expect(screen.getByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
    const overview = screen.getByRole('list', { name: '대상과 운영' })
    for (const item of OVERVIEW) {
      expect(within(overview).getByText(item.label)).toBeInTheDocument()
      expect(within(overview).getByText(item.value)).toBeInTheDocument()
    }
  })

  it('4단계 과정 표와 카드를 보여준다 (CUR-02)', () => {
    renderCurriculum()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(4)
  })

  it('상세 커리큘럼 요청 버튼은 커리큘럼 요청 문의로 간다 (CUR-05)', () => {
    renderCurriculum()
    expect(screen.getByRole('link', { name: '회차별 상세 커리큘럼 받기' }))
      .toHaveAttribute('href', '/contact?type=curriculum')
  })
})
```

`ContactPage.test.jsx`

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import ContactPage from './ContactPage'
import { ADOPTION_TYPES } from '../content/contact'

function renderContact(path = '/contact') {
  return render(<MemoryRouter initialEntries={[path]}><ContactPage /></MemoryRouter>)
}

function mailSubject() {
  const href = screen.getByRole('link', { name: '메일 보내기' }).getAttribute('href')
  return new URL(href).searchParams.get('subject')
}

describe('ContactPage', () => {
  it('제목과 도입 방식 카드 3장(상세형)을 보여준다 (CON-01)', () => {
    renderContact()
    expect(screen.getByRole('heading', { level: 1, name: '가맹·도입 문의' })).toBeInTheDocument()
    for (const type of ADOPTION_TYPES) {
      expect(screen.getByRole('heading', { level: 3, name: type.title })).toBeInTheDocument()
      expect(screen.getByText(type.details[0])).toBeInTheDocument()
    }
  })

  it('쿼리가 없으면 [도입 문의] 메일을 연다', () => {
    renderContact()
    expect(mailSubject()).toBe('[도입 문의]')
  })

  it('?type=curriculum이면 [상세 커리큘럼 요청] 메일을 연다', () => {
    renderContact('/contact?type=curriculum')
    expect(mailSubject()).toBe('[상세 커리큘럼 요청]')
  })

  it('모르는 type이면 기본 문의로 처리한다', () => {
    renderContact('/contact?type=hack')
    expect(mailSubject()).toBe('[도입 문의]')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/pages`
Expected: FAIL — 4개 파일 모두 `Failed to resolve import`

- [ ] **Step 3: 페이지 구현**

`MainPage.jsx`

```jsx
import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import HeroSection from '../components/HeroSection'
import HomeSection from '../components/HomeSection'
import ImageOrPlaceholder from '../components/ImageOrPlaceholder'
import StageSummary from '../components/StageSummary'
import AdoptionCards from '../components/AdoptionCards'
import { HERO, INTRO, STAGE_SUMMARY, ADOPTION_SUMMARY } from '../content/main'
import { STAGES } from '../content/curriculum'
import { ADOPTION_TYPES } from '../content/contact'
import styles from './MainPage.module.css'

export default function MainPage() {
  return (
    <>
      <HeroSection hero={HERO} />

      <HomeSection>
        <div className={styles.intro}>
          <p className={styles.introText}>{INTRO.text}</p>
          <div className={styles.introPhoto}>
            <ImageOrPlaceholder image={INTRO.image} />
          </div>
        </div>
      </HomeSection>

      <HomeSection title={STAGE_SUMMARY.title} subtitle={STAGE_SUMMARY.subtitle} className={styles.soft}>
        <StageSummary stages={STAGES} to={STAGE_SUMMARY.cta.to} />
        <div className={layout.ctaRow}>
          <Link to={STAGE_SUMMARY.cta.to} className={`${layout.button} ${layout.buttonSecondary}`}>
            {STAGE_SUMMARY.cta.label}
          </Link>
        </div>
      </HomeSection>

      <HomeSection title={ADOPTION_SUMMARY.title} subtitle={ADOPTION_SUMMARY.subtitle}>
        <AdoptionCards items={ADOPTION_TYPES} />
        <div className={layout.ctaRow}>
          <Link to={ADOPTION_SUMMARY.cta.to} className={`${layout.button} ${layout.buttonPrimary}`}>
            {ADOPTION_SUMMARY.cta.label}
          </Link>
        </div>
      </HomeSection>
    </>
  )
}
```

`MainPage.module.css`

```css
.intro {
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: clamp(24px, 4vw, 56px);
  align-items: center;
}

.introText {
  font-size: clamp(18px, 2.2vw, 24px);
  font-weight: 700;
  line-height: 1.6;
  word-break: keep-all;
}

.introPhoto {
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
}

.soft {
  background: var(--home-soft);
}

@media (max-width: 1023px) {
  .intro {
    grid-template-columns: 1fr;
  }
}
```

`AboutPage.jsx`

```jsx
import AboutSection from '../components/AboutSection'
import HomeSection from '../components/HomeSection'
import EduSteps from '../components/EduSteps'
import TrustList from '../components/TrustList'
import PartnerCard from '../components/PartnerCard'
import GallerySection from '../components/GallerySection'
import { WHAT_IS, EDU_STEPS, TRUST, PARTNER, GALLERY } from '../content/about'

export default function AboutPage() {
  return (
    <>
      <AboutSection whatIs={WHAT_IS} />
      <HomeSection title={EDU_STEPS.title} subtitle={EDU_STEPS.subtitle}>
        <EduSteps steps={EDU_STEPS.steps} />
      </HomeSection>
      <HomeSection title={TRUST.title}>
        <TrustList patents={TRUST.patents} history={TRUST.history} />
      </HomeSection>
      <HomeSection title={PARTNER.title}>
        <PartnerCard partner={PARTNER} />
      </HomeSection>
      <GallerySection gallery={GALLERY} />
    </>
  )
}
```

`CurriculumPage.jsx`

```jsx
import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import HomeSection from '../components/HomeSection'
import StageTable from '../components/StageTable'
import { CURRICULUM_INTRO, OVERVIEW, STAGES, DETAIL_CTA } from '../content/curriculum'
import styles from './CurriculumPage.module.css'

export default function CurriculumPage() {
  return (
    <HomeSection title={CURRICULUM_INTRO.title} subtitle={CURRICULUM_INTRO.subtitle} headingLevel={1}>
      <ul className={styles.overview} aria-label="대상과 운영">
        {OVERVIEW.map((item) => (
          <li key={item.label} className={styles.overviewItem}>
            <span className={styles.overviewLabel}>{item.label}</span>
            <strong className={styles.overviewValue}>{item.value}</strong>
          </li>
        ))}
      </ul>

      <div className={styles.stages}>
        <StageTable stages={STAGES} />
      </div>

      <div className={`${layout.ctaRow} ${styles.cta}`}>
        <Link to={DETAIL_CTA.to} className={`${layout.button} ${layout.buttonPrimary}`}>
          {DETAIL_CTA.label}
        </Link>
      </div>
    </HomeSection>
  )
}
```

`CurriculumPage.module.css`

```css
.overview {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  list-style: none;
}

.overviewItem {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 20px;
  border-radius: 12px;
  background: var(--home-soft);
}

.overviewLabel {
  font-size: 13px;
  color: var(--home-ink-2);
}

.overviewValue {
  font-size: 17px;
}

.stages {
  margin-top: clamp(32px, 5vw, 56px);
}

.cta {
  justify-content: center;
  margin-top: 40px;
}

@media (max-width: 1023px) {
  .overview {
    grid-template-columns: repeat(2, 1fr);
  }
}
```

`ContactPage.jsx`

```jsx
import { useSearchParams } from 'react-router-dom'
import HomeSection from '../components/HomeSection'
import AdoptionCards from '../components/AdoptionCards'
import EmailInquiry from '../components/EmailInquiry'
import { CONTACT_INTRO, ADOPTION_TYPES, MAIL_TEMPLATE, REPLY_NOTICE } from '../content/contact'
import { CONTACT_EMAIL } from '../content/common'

export default function ContactPage() {
  const [searchParams] = useSearchParams()
  const type = searchParams.get('type')

  return (
    <>
      <HomeSection title={CONTACT_INTRO.title} subtitle={CONTACT_INTRO.subtitle} headingLevel={1}>
        <AdoptionCards items={ADOPTION_TYPES} variant="detail" />
      </HomeSection>
      <HomeSection>
        <EmailInquiry email={CONTACT_EMAIL} template={MAIL_TEMPLATE} type={type} notice={REPLY_NOTICE} />
      </HomeSection>
    </>
  )
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/pages`
Expected: PASS (12 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/pages
git commit -m "feat: add main, about, curriculum and contact homepage pages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: `HomeLayout`과 라우팅

`HomeLayout`이 home-mode, 헤더, 푸터를 한 번만 그리고 경로가 바뀌면 맨 위로 스크롤한다. 하위 페이지는 lazy이므로 `<Outlet/>`을 자체 `Suspense`로 감싸 헤더가 사라지지 않게 한다. smooth scroll 규칙이 있으면 페이지 이동 시 맨 위로 미끄러지듯 올라가므로 `index.css`에서 지운다.

**Files:**
- Create: `src/features/homepage/HomeLayout.jsx`
- Test: `src/features/homepage/HomeLayout.test.jsx`
- Modify: `src/App.jsx`
- Modify: `src/App.test.jsx`
- Modify: `src/index.css` (`html:has(body.home-mode) { scroll-behavior: smooth; }` 블록 삭제)

- [ ] **Step 1: 테스트 작성**

`src/features/homepage/HomeLayout.test.jsx`

```jsx
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import HomeLayout from './HomeLayout'

function renderLayout(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<HomeLayout />}>
          <Route path="/" element={<p>메인 본문</p>} />
          <Route path="/about" element={<p>소개 본문</p>} />
        </Route>
        <Route path="/game" element={<Link to="/">홈으로</Link>} />
      </Routes>
    </MemoryRouter>
  )
}

let scrollTo
beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  scrollTo.mockRestore()
})

describe('HomeLayout', () => {
  it('헤더·본문·푸터를 함께 그린다', () => {
    renderLayout()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('메인 본문')
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
  })

  it('홈페이지 안에서 이동해도 home-mode를 유지하고 맨 위로 스크롤한다', async () => {
    renderLayout()
    expect(document.body).toHaveClass('home-mode')
    scrollTo.mockClear()
    await userEvent.click(screen.getByRole('link', { name: '머니빌리지 소개' }))
    expect(screen.getByRole('main')).toHaveTextContent('소개 본문')
    expect(document.body).toHaveClass('home-mode')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('홈페이지를 떠나면 home-mode를 제거한다', () => {
    const { unmount } = renderLayout()
    unmount()
    expect(document.body).not.toHaveClass('home-mode')
  })
})

// jsdom은 index.css를 불러오지 않아 레이아웃 누락을 렌더링 테스트로 잡을 수 없다.
// home-mode 클래스가 실제로 폰 프레임을 푸는 규칙을 갖고 있는지 파일 내용으로 확인한다.
describe('home-mode 전역 스타일', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')

  it('index.css에 #root 폰 프레임을 해제하는 규칙이 있다', () => {
    const rule = css.match(/body\.home-mode #root\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule[1]).toMatch(/overflow:\s*visible/)
    expect(rule[1]).toMatch(/contain:\s*none/)
    expect(rule[1]).toMatch(/width:\s*100%/)
  })

  it('페이지 이동 시 맨 위로 바로 가도록 smooth scroll 규칙을 두지 않는다', () => {
    expect(css).not.toMatch(/body\.home-mode\)\s*\{[^}]*scroll-behavior/)
  })
})
```

`src/App.test.jsx`의 첫 번째 `it`(`/ 에서 학원 홈페이지를 렌더링한다`)을 아래 4개로 교체한다. 나머지(`/game`, `/join`, `/admin`)는 그대로 둔다. 파일 상단에 `import { HERO } from './features/homepage/content/main'`를 추가한다.

```jsx
  it('/ 에서 홈페이지 메인을 렌더링한다', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1, name: HERO.title })).toBeInTheDocument()
  })

  it('/about 에서 소개 페이지를 렌더링한다', async () => {
    renderAt('/about')
    expect(await screen.findByRole('heading', { level: 1, name: '머니빌리지란?' })).toBeInTheDocument()
  })

  it('/curriculum 에서 커리큘럼 페이지를 렌더링한다', async () => {
    renderAt('/curriculum')
    expect(await screen.findByRole('heading', { level: 1, name: '커리큘럼' })).toBeInTheDocument()
  })

  it('/contact 에서 문의 페이지를 렌더링한다', async () => {
    renderAt('/contact')
    expect(await screen.findByRole('heading', { level: 1, name: '가맹·도입 문의' })).toBeInTheDocument()
  })
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/features/homepage/HomeLayout.test.jsx src/App.test.jsx`
Expected: FAIL — `./HomeLayout` 없음, `/about` 등 라우트 없음, smooth scroll 규칙 존재

- [ ] **Step 3: 구현**

`src/features/homepage/HomeLayout.jsx`

```jsx
import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import useBodyClass from '../../hooks/useBodyClass'
import HomeHeader from './components/HomeHeader'
import HomeFooter from './components/HomeFooter'
import { NAV_ITEMS, HEADER_CTA, FOOTER, CONTACT_EMAIL } from './content/common'
import layout from './homeLayout.module.css'

/** 홈페이지 4개 페이지의 공통 틀. 페이지를 옮겨도 헤더·푸터·home-mode는 유지된다. */
export default function HomeLayout() {
  // 앱 공통 폰 프레임(#root 430px 카드)을 풀고 일반 웹페이지처럼 스크롤한다.
  useBodyClass('home-mode')
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className={layout.page}>
      <HomeHeader navItems={NAV_ITEMS} cta={HEADER_CTA} />
      <main className={layout.main}>
        {/* 하위 페이지는 lazy라서, 불러오는 동안 헤더·푸터가 사라지지 않도록 여기서 기다린다. */}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
      <HomeFooter footer={FOOTER} email={CONTACT_EMAIL} />
    </div>
  )
}
```

`src/App.jsx` — `const HomePage = lazy(...)` 한 줄을 아래로 교체한다.

```jsx
const HomeLayout = lazy(() => import('./features/homepage/HomeLayout'))
const MainPage = lazy(() => import('./features/homepage/pages/MainPage'))
const AboutPage = lazy(() => import('./features/homepage/pages/AboutPage'))
const CurriculumPage = lazy(() => import('./features/homepage/pages/CurriculumPage'))
const ContactPage = lazy(() => import('./features/homepage/pages/ContactPage'))
```

그리고 `<Route path="/" element={<HomePage />} />` 한 줄을 아래로 교체한다.

```jsx
          <Route element={<HomeLayout />}>
            <Route path="/" element={<MainPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/curriculum" element={<CurriculumPage />} />
            <Route path="/contact" element={<ContactPage />} />
          </Route>
```

`src/index.css` — 아래 블록을 삭제한다.

```css
html:has(body.home-mode) {
  scroll-behavior: smooth;
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/features/homepage/HomeLayout.test.jsx src/App.test.jsx`
Expected: PASS (HomeLayout 5 tests, App 7 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/HomeLayout.jsx src/features/homepage/HomeLayout.test.jsx src/App.jsx src/App.test.jsx src/index.css
git commit -m "feat: route homepage pages through shared HomeLayout

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: 옛 한 페이지 홈페이지 정리

**Files:**
- Delete: `src/features/homepage/HomePage.jsx`, `HomePage.module.css`, `HomePage.test.jsx`, `homeContent.js`
- Delete: `src/features/homepage/components/GameIntroSection.jsx`, `GameIntroSection.module.css`, `GameIntroSection.test.jsx`
- Delete: `src/features/homepage/components/CurriculumSection.jsx`, `CurriculumSection.module.css`, `CurriculumSection.test.jsx`
- Modify: `src/features/homepage/components/TeacherSection.test.jsx` (import 경로)

- [ ] **Step 1: 남은 참조 확인**

Run: `grep -rn "homeContent\|HomePage\|GameIntroSection\|CurriculumSection" src`
Expected: 지울 파일 자신과 `TeacherSection.test.jsx`의 `homeContent` import만 나온다. 다른 파일이 나오면 그 참조부터 새 content 파일로 바꾼다.

- [ ] **Step 2: TeacherSection 테스트 import 수정**

`src/features/homepage/components/TeacherSection.test.jsx`에서

```jsx
import { TEACHERS } from '../homeContent'
```

를 아래로 바꾼다.

```jsx
import { TEACHERS } from '../content/teachers'
```

- [ ] **Step 3: 파일 삭제**

```bash
git rm src/features/homepage/HomePage.jsx src/features/homepage/HomePage.module.css src/features/homepage/HomePage.test.jsx src/features/homepage/homeContent.js src/features/homepage/components/GameIntroSection.jsx src/features/homepage/components/GameIntroSection.module.css src/features/homepage/components/GameIntroSection.test.jsx src/features/homepage/components/CurriculumSection.jsx src/features/homepage/components/CurriculumSection.module.css src/features/homepage/components/CurriculumSection.test.jsx
```

- [ ] **Step 4: 홈페이지 전체 테스트**

Run: `npx vitest run src/features/homepage src/App.test.jsx`
Expected: PASS, 실패 0. `TeacherSection` 테스트 2개 포함.

Run: `grep -rn "homeContent\|HomePage\b\|GameIntroSection\|CurriculumSection" src`
Expected: 출력 없음

- [ ] **Step 5: 커밋**

```bash
git add src/features/homepage/components/TeacherSection.test.jsx
git commit -m "refactor: remove single-page homepage sections replaced in phase 1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: 전체 검증과 ID별 상태표

**Files:**
- Create: `proposal/20261202_homepage_phase1_status.md`

- [ ] **Step 1: 전체 테스트와 빌드**

Run: `npx vitest run`
Expected: 모든 테스트 PASS. 실패가 있으면 홈페이지와 무관한 기존 실패인지 `git stash` 없이 `git log`/실패 파일 경로로 판단하고, 홈페이지 관련이면 고친다.

Run: `npm run build`
Expected: 빌드 성공. `dist/assets/`에 `HomeLayout-*.js`, `MainPage-*.js` 등 별도 청크가 생긴다.

- [ ] **Step 2: 브라우저 확인**

`run` 스킬(또는 `npm run dev`)로 앱을 띄우고 390px, 768px, 1440px 폭에서 확인한다.

- `/`, `/about`, `/curriculum`, `/contact` 레이아웃이 깨지지 않는다.
- 헤더 메뉴 이동 시 현재 메뉴가 강조되고 맨 위에서 시작한다. 390px에서 햄버거 메뉴가 열리고 닫힌다.
- `/curriculum`: 1440px은 표, 390px은 카드(펼침 동작).
- `/curriculum`의 "회차별 상세 커리큘럼 받기" → `/contact?type=curriculum` → "메일 보내기" 링크의 제목이 `[상세 커리큘럼 요청]`.
- "주소 복사"를 누르면 토스트가 뜬다.
- `/game`, `/join?code=TEST`, `/admin`이 기존 화면(폰 프레임)으로 보이고, 홈페이지에서 넘어가도 `home-mode`가 남지 않는다.

- [ ] **Step 3: CUR-06 직접 확인**

Run: `grep -rn "units\|회차" src/features/homepage/content`
Expected: `curriculum.js`의 `'단원 n'` 자리 표시와 `48회차` 표기만 있다. 문구·이미지 파일명(`ls public/homepage`)에 회차별 인물·장소·경제용어나 보드게임(부스) 이름이 없는지 눈으로 확인한다.

- [ ] **Step 4: 상태표 작성**

`proposal/20261202_homepage_phase1_status.md`

```markdown
# 홈페이지 1차 진행 상태 (필수 17개)

- 기준: `proposal/20261202_homepage_phase1.md` 4.1
- 상태: 대기 / 진행 중 / 완료 / 자료 대기

| ID | 요구사항 | 상태 | 남은 일 |
| --- | --- | --- | --- |
| COM01 | 반응형 화면 | 완료 | |
| COM02 | 헤더 | 자료 대기 | 로고 SVG 교체 (`public/icons/logo-dice.svg`) |
| COM03 | 푸터 | 자료 대기 | 사업자 정보·특허 표기 (`content/common.js` FOOTER) |
| MAIN01 | 메인 문구·버튼 | 자료 대기 | 메인 문구 확정본 (`content/main.js` HERO) |
| MAIN02 | 한 줄 소개 | 자료 대기 | 얼굴 가림 사진 확인·교체 (`content/main.js` INTRO) |
| MAIN04 | 과정 요약 | 완료 | |
| MAIN05 | 도입 방식 요약 | 자료 대기 | 도입 방식 3가지 문구 확인 (`content/contact.js`) |
| ABT-01 | 머니빌리지란? | 자료 대기 | 게임 전체 사진 (`content/about.js` WHAT_IS) |
| ABT-02 | 교육 방식 | 자료 대기 | 아이콘 4개, 단계 문구 확인 |
| ABT-05 | 신뢰 근거 | 자료 대기 | 특허 번호(가림), 출원 표기, 진행 이력 문구 |
| ABT-06 | 운영 파트너 | 자료 대기 | 코드코드영재학원 로고 |
| ABT-07 | 갤러리 | 자료 대기 | 얼굴 가림 사진 6~8장 |
| CUR-01 | 대상과 운영 | 완료 | |
| CUR-02 | 4단계 과정 표 | 자료 대기 | 과정별 단원 이름 (`content/curriculum.js` STAGES) |
| CUR-05 | 상세 커리큘럼 요청 버튼 | 완료 | |
| CUR-06 | 공개 제한 | 완료 | 자료 반영할 때마다 다시 확인 |
| CON-01 | 도입 방식 카드 | 자료 대기 | 카드 문구 확인 |
| (추가) | 이메일 문의 안내 | 자료 대기 | 메일 본문 양식 문구 확인 |

자료는 `src/features/homepage/content/*.js`의 문구와 `public/homepage/`의 사진 파일만 바꾸면 반영된다.
```

상태는 Step 1~3 결과에 맞게 고친다(예: 브라우저 확인에서 깨진 항목은 "진행 중").

- [ ] **Step 5: 커밋**

```bash
git add proposal/20261202_homepage_phase1_status.md
git commit -m "docs: add homepage phase 1 requirement status table

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
