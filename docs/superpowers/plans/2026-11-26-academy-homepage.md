# 학원 홈페이지 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/`에 PDF 시안(`proposal/Desktop - 3.pdf`) 흐름의 반응형 학원 홈페이지를 만들고, 기존 시작 화면은 `/game`으로 옮겨 홈 ↔ 보드게임 ↔ 퀴즈 ↔ 관리자를 자유롭게 오가게 한다.

**Architecture:** 기존 React SPA 안에 `src/features/homepage/`를 추가한다. 섹션 컴포넌트는 `homeContent.js` 데이터를 props로만 받는다. `body.home-mode` 클래스로 기존 430px 폰 프레임(`#root`) 제약을 홈에서만 푼다. `App.jsx`의 모든 페이지는 `React.lazy`로 코드 분할한다.

**Tech Stack:** React 18, react-router-dom 7, CSS Modules, Vitest + Testing Library(jsdom), sharp(이미지 리사이즈)

**Spec:** `docs/superpowers/specs/2026-11-26-academy-homepage-design.md`

---

## File Structure

| 파일 | 역할 |
| --- | --- |
| Create `src/features/homepage/homeContent.js` | 모든 문구·이미지 경로·링크·연락처 데이터 |
| Create `src/features/homepage/homeLayout.module.css` | 섹션 공용 레이아웃(container, section, 제목) |
| Create `src/features/homepage/components/ImageOrPlaceholder.jsx` (+css, test) | src가 없거나 로드에 실패하면 회색 박스 |
| Create `src/features/homepage/components/HomeHeader.jsx` (+css, test) | 상단 고정 헤더, 모바일 햄버거 메뉴 |
| Create `src/features/homepage/components/HeroSection.jsx` (+css, test) | 노란 히어로 + CTA 2개 |
| Create `src/features/homepage/components/AboutSection.jsx` (+css, test) | About Us + 머니빌리지란? |
| Create `src/features/homepage/components/CurriculumSection.jsx` (+css, test) | 커리큘럼 카드 5개 |
| Create `src/features/homepage/components/GameIntroSection.jsx` (+css, test) | 게임 진행 3단계 + CTA |
| Create `src/features/homepage/components/TeacherSection.jsx` (+css, test) | 선생님 카드 3개 |
| Create `src/features/homepage/components/GallerySection.jsx` (+css, test) | 갤러리 그리드 8칸 |
| Create `src/features/homepage/components/HomeFooter.jsx` (+css, test) | 하단 정보(`#contact`) |
| Create `src/features/homepage/HomePage.jsx` (+css, test) | 섹션 조립, `home-mode` 적용 |
| Modify `src/index.css` | `body.home-mode` 규칙 추가 |
| Modify `src/App.jsx`, `src/App.test.jsx` | `/` → HomePage, `/game` → LandingPage, lazy 로딩 |
| Modify `src/pages/RankingPage.jsx`, `RankingPage.test.jsx` | "처음으로"·비참가자 이동 → `/game` |
| Modify `src/pages/LandingPage.jsx`, `.module.css`, `.test.jsx` | 홈페이지(`/`) 링크 추가 |
| Create `public/homepage/about-class.jpg` | PDF에서 추출한 수업 사진(폭 1600px) |

테스트 실행 명령: `npx vitest run <경로>` (watch 모드를 피하려고 `run` 사용)

---

### Task 1: 콘텐츠 데이터, 공용 레이아웃, ImageOrPlaceholder

**Files:**
- Create: `src/features/homepage/homeContent.js`
- Create: `src/features/homepage/homeLayout.module.css`
- Create: `src/features/homepage/components/ImageOrPlaceholder.jsx`
- Create: `src/features/homepage/components/ImageOrPlaceholder.module.css`
- Test: `src/features/homepage/components/ImageOrPlaceholder.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/ImageOrPlaceholder.test.jsx`:

```jsx
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import ImageOrPlaceholder from './ImageOrPlaceholder'

describe('ImageOrPlaceholder', () => {
  it('src가 있으면 img를 lazy 로딩으로 렌더링한다', () => {
    render(<ImageOrPlaceholder image={{ src: '/a.jpg', alt: '수업 사진' }} />)
    const img = screen.getByRole('img', { name: '수업 사진' })
    expect(img.tagName).toBe('IMG')
    expect(img).toHaveAttribute('src', '/a.jpg')
    expect(img).toHaveAttribute('loading', 'lazy')
  })

  it('src가 null이면 회색 플레이스홀더를 렌더링한다', () => {
    render(<ImageOrPlaceholder image={{ src: null, alt: '선생님1 사진' }} />)
    const placeholder = screen.getByTestId('image-placeholder')
    expect(placeholder).toHaveAttribute('aria-label', '선생님1 사진')
    expect(screen.queryByRole('img', { name: '선생님1 사진' }).tagName).toBe('DIV')
  })

  it('image 자체가 null이어도 플레이스홀더를 렌더링한다', () => {
    render(<ImageOrPlaceholder image={null} />)
    expect(screen.getByTestId('image-placeholder')).toBeInTheDocument()
  })

  it('이미지 로드에 실패하면 플레이스홀더로 바뀐다', () => {
    render(<ImageOrPlaceholder image={{ src: '/broken.jpg', alt: '깨진 사진' }} />)
    fireEvent.error(screen.getByRole('img', { name: '깨진 사진' }))
    expect(screen.getByTestId('image-placeholder')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/components/ImageOrPlaceholder.test.jsx`
Expected: FAIL (`Failed to resolve import "./ImageOrPlaceholder"`)

- [ ] **Step 3: ImageOrPlaceholder 구현**

`src/features/homepage/components/ImageOrPlaceholder.jsx`:

```jsx
import { useState } from 'react'
import styles from './ImageOrPlaceholder.module.css'

/**
 * 홈페이지 사진 슬롯. 사진이 아직 정해지지 않았거나(src: null) 로드에 실패하면
 * 같은 크기의 회색 박스를 그려 레이아웃이 무너지지 않게 한다.
 */
export default function ImageOrPlaceholder({ image, className = '', loading = 'lazy' }) {
  const [failed, setFailed] = useState(false)
  const alt = image?.alt ?? ''

  if (!image?.src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        data-testid="image-placeholder"
        className={`${styles.placeholder} ${className}`}
      />
    )
  }

  return (
    <img
      src={image.src}
      alt={alt}
      loading={loading}
      className={`${styles.image} ${className}`}
      onError={() => setFailed(true)}
    />
  )
}
```

`src/features/homepage/components/ImageOrPlaceholder.module.css`:

```css
.image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.placeholder {
  width: 100%;
  height: 100%;
  background: var(--home-placeholder, #d9d9d9);
}
```

- [ ] **Step 4: 콘텐츠 데이터 작성**

`src/features/homepage/homeContent.js`:

```js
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
  items: Array.from({ length: 8 }, (_, i) => ({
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
```

`src/features/homepage/homeLayout.module.css`:

```css
/* 홈페이지 섹션 공용 레이아웃. 각 섹션 컴포넌트가 import해서 쓴다.
   --home-* 변수는 HomePage.module.css의 .page에서 정의한다. */
.container {
  width: 100%;
  max-width: var(--home-max);
  margin: 0 auto;
  padding: 0 var(--home-gutter);
}

.section {
  padding: clamp(56px, 8vw, 96px) 0;
  scroll-margin-top: var(--home-header-h);
}

.sectionTitle {
  font-size: clamp(22px, 2.6vw, 28px);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
}

.sectionSubtitle {
  margin-top: 8px;
  font-size: clamp(14px, 1.4vw, 16px);
  line-height: 1.6;
  color: var(--home-ink-2);
}
```

- [ ] **Step 5: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage/components/ImageOrPlaceholder.test.jsx`
Expected: PASS (4 tests)

- [ ] **Step 6: Commit**

```bash
git add src/features/homepage/homeContent.js src/features/homepage/homeLayout.module.css src/features/homepage/components/ImageOrPlaceholder.*
git commit -m "feat: add homepage content data and image placeholder"
```

---

### Task 2: HomeHeader (고정 헤더 + 모바일 메뉴)

**Files:**
- Create: `src/features/homepage/components/HomeHeader.jsx`
- Create: `src/features/homepage/components/HomeHeader.module.css`
- Test: `src/features/homepage/components/HomeHeader.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/HomeHeader.test.jsx`:

```jsx
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, afterEach } from 'vitest'
import HomeHeader from './HomeHeader'
import { NAV_ITEMS, HEADER_ACTIONS } from '../homeContent'

function renderHeader() {
  return render(
    <MemoryRouter>
      <HomeHeader navItems={NAV_ITEMS} actions={HEADER_ACTIONS} />
    </MemoryRouter>
  )
}

afterEach(() => {
  document.body.style.overflow = ''
})

describe('HomeHeader', () => {
  it('메뉴 5개를 섹션 앵커로 연결한다', () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: '주요 메뉴' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '#about', '#contact', '#curriculum', '#game', '#gallery',
    ])
  })

  it('관리자는 /admin, 보드게임 시작은 /game으로 연결한다', () => {
    renderHeader()
    expect(screen.getByRole('link', { name: '관리자' })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: '보드게임 시작' })).toHaveAttribute('href', '/game')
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
  })

  it('메뉴가 열린 채 언마운트되면 스크롤 잠금을 해제한다', async () => {
    const { unmount } = renderHeader()
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }))
    unmount()
    expect(document.body.style.overflow).toBe('')
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/components/HomeHeader.test.jsx`
Expected: FAIL (`Failed to resolve import "./HomeHeader"`)

- [ ] **Step 3: 구현**

`src/features/homepage/components/HomeHeader.jsx`:

```jsx
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import styles from './HomeHeader.module.css'

export default function HomeHeader({ navItems, actions }) {
  const [menuOpen, setMenuOpen] = useState(false)

  // 모바일 메뉴가 열려 있는 동안만 배경 스크롤을 잠그고 ESC로 닫을 수 있게 한다.
  useEffect(() => {
    if (!menuOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a href="#top" className={styles.logo} onClick={closeMenu}>
          <img src="/icons/logo-dice.svg" alt="" className={styles.logoIcon} />
          <span>머니빌리지</span>
        </a>

        <button
          type="button"
          className={styles.menuToggle}
          aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'}
          aria-expanded={menuOpen}
          aria-controls="home-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className={styles.bar} />
          <span className={styles.bar} />
          <span className={styles.bar} />
        </button>

        <div id="home-menu" className={`${styles.menu} ${menuOpen ? styles.menuOpen : ''}`}>
          <nav aria-label="주요 메뉴">
            <ul className={styles.navList}>
              {navItems.map((item) => (
                <li key={item.href}>
                  <a href={item.href} className={styles.navLink} onClick={closeMenu}>
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className={styles.actions}>
            <Link to={actions.admin.to} className={styles.adminLink}>
              {actions.admin.label}
            </Link>
            <Link to={actions.start.to} className={styles.startBtn}>
              {actions.start.label}
            </Link>
          </div>
        </div>
      </div>
    </header>
  )
}
```

`src/features/homepage/components/HomeHeader.module.css`:

```css
/* 주의: .header에 backdrop-filter/transform을 걸면 모바일 메뉴(position: fixed)의
   기준이 헤더 박스로 바뀌어 메뉴가 64px 안에 갇힌다. 불투명 배경만 쓴다. */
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

.navLink:hover {
  color: var(--home-blue);
}

.actions {
  display: flex;
  align-items: center;
  gap: 16px;
}

.adminLink {
  font-size: 14px;
  color: var(--home-ink-2);
  text-decoration: none;
}

.startBtn {
  display: inline-flex;
  align-items: center;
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

@media (max-width: 1023px) {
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

  .actions {
    flex-direction: column;
    align-items: stretch;
  }

  .adminLink {
    padding: 12px 0;
    text-align: center;
  }

  .startBtn {
    justify-content: center;
    height: 48px;
    font-size: 16px;
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage/components/HomeHeader.test.jsx`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/features/homepage/components/HomeHeader.*
git commit -m "feat: add homepage header with mobile menu"
```

---

### Task 3: HeroSection, AboutSection

**Files:**
- Create: `src/features/homepage/components/HeroSection.jsx`, `HeroSection.module.css`, `HeroSection.test.jsx`
- Create: `src/features/homepage/components/AboutSection.jsx`, `AboutSection.module.css`, `AboutSection.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/HeroSection.test.jsx`:

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import HeroSection from './HeroSection'
import { HERO } from '../homeContent'

describe('HeroSection', () => {
  it('대표 문구를 h1로 보여준다', () => {
    render(<MemoryRouter><HeroSection hero={HERO} /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Play the Game, Learn the World.' })).toBeInTheDocument()
  })

  it('보드게임 시작은 /game, 경제 잠재력 테스트는 /quiz로 연결한다', () => {
    render(<MemoryRouter><HeroSection hero={HERO} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '보드게임 시작' })).toHaveAttribute('href', '/game')
    expect(screen.getByRole('link', { name: '경제 잠재력 테스트' })).toHaveAttribute('href', '/quiz')
  })
})
```

`src/features/homepage/components/AboutSection.test.jsx`:

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AboutSection from './AboutSection'
import { ABOUT } from '../homeContent'

describe('AboutSection', () => {
  it('id가 about인 섹션에 제목·부제·소개 문단을 보여준다', () => {
    const { container } = render(<AboutSection about={ABOUT} />)
    expect(container.querySelector('section#about')).not.toBeNull()
    expect(screen.getByText('About Us')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('교실 안의 작은 세상')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('머니빌리지에 오신 것을 환영합니다.')
    expect(screen.getByRole('heading', { level: 3, name: '머니빌리지란?' })).toBeInTheDocument()
    expect(screen.getByText(ABOUT.introBody[0])).toBeInTheDocument()
  })

  it('수업 사진을 대체 텍스트와 함께 보여준다', () => {
    render(<AboutSection about={ABOUT} />)
    expect(screen.getByRole('img', { name: ABOUT.image.alt })).toHaveAttribute('src', '/homepage/about-class.jpg')
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/components/HeroSection.test.jsx src/features/homepage/components/AboutSection.test.jsx`
Expected: FAIL (모듈을 찾지 못함)

- [ ] **Step 3: 구현**

`src/features/homepage/components/HeroSection.jsx`:

```jsx
import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import styles from './HeroSection.module.css'

export default function HeroSection({ hero }) {
  return (
    <section className={styles.hero}>
      <div className={`${styles.blob} ${styles.blobA}`} aria-hidden="true" />
      <div className={`${styles.blob} ${styles.blobB}`} aria-hidden="true" />
      <div className={`${layout.container} ${styles.content}`}>
        <h1 className={styles.title}>{hero.title}</h1>
        <div className={styles.ctas}>
          {hero.ctas.map((cta) => (
            <Link key={cta.to} to={cta.to} className={`${styles.cta} ${styles[cta.variant]}`}>
              {cta.label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
```

`src/features/homepage/components/HeroSection.module.css`:

```css
.hero {
  position: relative;
  display: flex;
  align-items: center;
  min-height: clamp(420px, 60vw, 640px);
  overflow: hidden;
  background: linear-gradient(135deg, #ffc629 0%, #ffa51f 100%);
}

/* PDF의 물결 모양 배경을 CSS 블롭으로 흉내 낸다. */
.blob {
  position: absolute;
  border-radius: 42% 58% 63% 37% / 45% 40% 60% 55%;
}

.blobA {
  width: 70vw;
  height: 70vw;
  max-width: 900px;
  max-height: 900px;
  top: -20vw;
  right: -18vw;
  background: rgba(255, 214, 77, 0.55);
}

.blobB {
  width: 50vw;
  height: 50vw;
  max-width: 640px;
  max-height: 640px;
  bottom: -26vw;
  left: -16vw;
  background: rgba(255, 186, 40, 0.6);
}

.content {
  position: relative;
  z-index: 1;
}

.title {
  font-size: clamp(32px, 5vw, 56px);
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.02em;
  color: #111111;
}

.ctas {
  margin-top: 32px;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 180px;
  height: 52px;
  padding: 0 24px;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 700;
  text-decoration: none;
}

.primary {
  background: var(--home-blue);
  color: #ffffff;
}

.secondary {
  background: #ffffff;
  color: var(--home-ink);
}

@media (max-width: 767px) {
  .ctas {
    flex-direction: column;
  }

  .cta {
    width: 100%;
  }
}
```

`src/features/homepage/components/AboutSection.jsx`:

```jsx
import layout from '../homeLayout.module.css'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './AboutSection.module.css'

export default function AboutSection({ about }) {
  return (
    <section id="about" className={layout.section}>
      <div className={layout.container}>
        <p className={styles.eyebrow}>{about.eyebrow}</p>
        <h2 className={styles.title}>
          {about.titleLines.map((line, i) => (
            <span key={line} className={styles.titleLine}>
              {line}
              {i < about.titleLines.length - 1 && <br />}
            </span>
          ))}
        </h2>
        <p className={layout.sectionSubtitle}>{about.subtitle}</p>

        <div className={styles.photo}>
          <ImageOrPlaceholder image={about.image} />
        </div>

        <div className={styles.intro}>
          <h3 className={styles.introTitle}>{about.introTitle}</h3>
          <div className={styles.introBody}>
            {about.introBody.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
```

`src/features/homepage/components/AboutSection.module.css`:

```css
.eyebrow {
  font-size: 15px;
  font-weight: 600;
  color: var(--home-ink-2);
}

.title {
  margin-top: 12px;
  font-size: clamp(26px, 3.6vw, 40px);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
}

.titleLine {
  display: inline;
}

.photo {
  margin-top: 40px;
  aspect-ratio: 2.75 / 1;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
}

.intro {
  margin-top: clamp(40px, 6vw, 72px);
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 32px;
  align-items: start;
}

.introTitle {
  font-size: clamp(22px, 2.6vw, 28px);
  font-weight: 700;
}

.introBody p {
  font-size: 15px;
  line-height: 1.75;
  color: var(--home-ink);
}

@media (max-width: 767px) {
  .photo {
    aspect-ratio: 4 / 3;
  }

  .intro {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage/components/HeroSection.test.jsx src/features/homepage/components/AboutSection.test.jsx`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/features/homepage/components/HeroSection.* src/features/homepage/components/AboutSection.*
git commit -m "feat: add homepage hero and about sections"
```

---

### Task 4: CurriculumSection, GameIntroSection

**Files:**
- Create: `src/features/homepage/components/CurriculumSection.jsx`, `CurriculumSection.module.css`, `CurriculumSection.test.jsx`
- Create: `src/features/homepage/components/GameIntroSection.jsx`, `GameIntroSection.module.css`, `GameIntroSection.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/CurriculumSection.test.jsx`:

```jsx
import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import CurriculumSection from './CurriculumSection'
import { CURRICULUM } from '../homeContent'

describe('CurriculumSection', () => {
  it('id가 curriculum인 섹션에 다섯 가지 경제 활동 카드를 보여준다', () => {
    const { container } = render(<CurriculumSection curriculum={CURRICULUM} />)
    expect(container.querySelector('section#curriculum')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: '커리큘럼' })).toBeInTheDocument()
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(5)
    expect(screen.getByRole('heading', { level: 3, name: '부동산' })).toBeInTheDocument()
  })
})
```

`src/features/homepage/components/GameIntroSection.test.jsx`:

```jsx
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import GameIntroSection from './GameIntroSection'
import { GAME_INTRO } from '../homeContent'

describe('GameIntroSection', () => {
  it('id가 game인 섹션에 진행 3단계를 순서대로 보여준다', () => {
    const { container } = render(<MemoryRouter><GameIntroSection gameIntro={GAME_INTRO} /></MemoryRouter>)
    expect(container.querySelector('section#game')).not.toBeNull()
    const steps = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(steps.map((li) => within(li).getByRole('heading').textContent)).toEqual([
      '팀 구성', '경제 활동', '결과 리포트',
    ])
  })

  it('보드게임 시작 버튼이 /game으로 연결된다', () => {
    render(<MemoryRouter><GameIntroSection gameIntro={GAME_INTRO} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '보드게임 시작' })).toHaveAttribute('href', '/game')
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/components/CurriculumSection.test.jsx src/features/homepage/components/GameIntroSection.test.jsx`
Expected: FAIL (모듈을 찾지 못함)

- [ ] **Step 3: 구현**

`src/features/homepage/components/CurriculumSection.jsx`:

```jsx
import layout from '../homeLayout.module.css'
import styles from './CurriculumSection.module.css'

export default function CurriculumSection({ curriculum }) {
  return (
    <section id="curriculum" className={`${layout.section} ${styles.section}`}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{curriculum.title}</h2>
        <p className={layout.sectionSubtitle}>{curriculum.subtitle}</p>
        <ul className={styles.grid}>
          {curriculum.items.map((item) => (
            <li key={item.key} className={styles.card}>
              <span className={styles.icon} aria-hidden="true">{item.icon}</span>
              <h3 className={styles.cardTitle}>{item.title}</h3>
              <p className={styles.cardText}>{item.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
```

`src/features/homepage/components/CurriculumSection.module.css`:

```css
.section {
  background: #fffaf0;
}

.grid {
  margin-top: 32px;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 16px;
  list-style: none;
}

.card {
  padding: 24px 20px;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
}

.icon {
  font-size: 32px;
  line-height: 1;
}

.cardTitle {
  margin-top: 16px;
  font-size: 18px;
  font-weight: 700;
}

.cardText {
  margin-top: 8px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--home-ink-2);
}

@media (max-width: 1023px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (max-width: 767px) {
  .grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }

  .card {
    padding: 20px 16px;
  }
}
```

`src/features/homepage/components/GameIntroSection.jsx`:

```jsx
import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import styles from './GameIntroSection.module.css'

export default function GameIntroSection({ gameIntro }) {
  return (
    <section id="game" className={layout.section}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{gameIntro.title}</h2>
        <p className={layout.sectionSubtitle}>{gameIntro.subtitle}</p>
        <ol className={styles.steps}>
          {gameIntro.steps.map((step, i) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.number} aria-hidden="true">{i + 1}</span>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepText}>{step.description}</p>
            </li>
          ))}
        </ol>
        <Link to={gameIntro.cta.to} className={styles.cta}>
          {gameIntro.cta.label}
        </Link>
      </div>
    </section>
  )
}
```

`src/features/homepage/components/GameIntroSection.module.css`:

```css
.steps {
  margin-top: 32px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  list-style: none;
}

.step {
  padding: 28px 24px;
  border: 1px solid var(--home-line);
  border-radius: 12px;
}

.number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--home-yellow);
  font-size: 16px;
  font-weight: 800;
}

.stepTitle {
  margin-top: 16px;
  font-size: 18px;
  font-weight: 700;
}

.stepText {
  margin-top: 8px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--home-ink-2);
}

.cta {
  margin-top: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 52px;
  padding: 0 28px;
  border-radius: 10px;
  background: var(--home-blue);
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  text-decoration: none;
}

@media (max-width: 767px) {
  .steps {
    grid-template-columns: 1fr;
  }

  .cta {
    width: 100%;
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage/components/CurriculumSection.test.jsx src/features/homepage/components/GameIntroSection.test.jsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/features/homepage/components/CurriculumSection.* src/features/homepage/components/GameIntroSection.*
git commit -m "feat: add homepage curriculum and game intro sections"
```

---

### Task 5: TeacherSection, GallerySection

**Files:**
- Create: `src/features/homepage/components/TeacherSection.jsx`, `TeacherSection.module.css`, `TeacherSection.test.jsx`
- Create: `src/features/homepage/components/GallerySection.jsx`, `GallerySection.module.css`, `GallerySection.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/TeacherSection.test.jsx`:

```jsx
import { render, screen, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import TeacherSection from './TeacherSection'
import { TEACHERS } from '../homeContent'

describe('TeacherSection', () => {
  it('선생님 카드 3개를 이름·역할·사진 자리와 함께 보여준다', () => {
    const { container } = render(<TeacherSection teachers={TEACHERS} />)
    expect(container.querySelector('section#teachers')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 선생님 소개' })).toBeInTheDocument()
    const cards = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(cards).toHaveLength(3)
    expect(within(cards[0]).getByRole('heading', { level: 3, name: '선생님1' })).toBeInTheDocument()
    expect(within(cards[0]).getByText('Teacher')).toBeInTheDocument()
    expect(within(cards[0]).getByTestId('image-placeholder')).toBeInTheDocument()
  })

  it('instagram이 있으면 새 창 링크를, 없으면 링크를 숨긴다', () => {
    const teachers = {
      ...TEACHERS,
      items: [
        { name: '김선생', role: 'Teacher', image: { src: null, alt: '김선생 사진' }, instagram: 'https://instagram.com/kim' },
        { name: '이선생', role: 'Teacher', image: { src: null, alt: '이선생 사진' }, instagram: null },
      ],
    }
    render(<TeacherSection teachers={teachers} />)
    const links = screen.getAllByRole('link', { name: /INSTAGRAM/ })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', 'https://instagram.com/kim')
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
  })
})
```

`src/features/homepage/components/GallerySection.test.jsx`:

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import GallerySection from './GallerySection'
import { GALLERY } from '../homeContent'

describe('GallerySection', () => {
  it('id가 gallery인 섹션에 사진 8칸을 보여준다', () => {
    const { container } = render(<GallerySection gallery={GALLERY} />)
    expect(container.querySelector('section#gallery')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 갤러리' })).toBeInTheDocument()
    expect(screen.getAllByTestId('image-placeholder')).toHaveLength(8)
  })

  it('featured 칸은 하나만 표시한다', () => {
    const { container } = render(<GallerySection gallery={GALLERY} />)
    expect(container.querySelectorAll('[data-featured="true"]')).toHaveLength(1)
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/components/TeacherSection.test.jsx src/features/homepage/components/GallerySection.test.jsx`
Expected: FAIL (모듈을 찾지 못함)

- [ ] **Step 3: 구현**

`src/features/homepage/components/TeacherSection.jsx`:

```jsx
import layout from '../homeLayout.module.css'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './TeacherSection.module.css'

export default function TeacherSection({ teachers }) {
  return (
    <section id="teachers" className={layout.section}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{teachers.title}</h2>
        <p className={layout.sectionSubtitle}>{teachers.subtitle}</p>
        <ul className={styles.grid}>
          {teachers.items.map((teacher) => (
            <li key={teacher.name} className={styles.card}>
              <div className={styles.photo}>
                <ImageOrPlaceholder image={teacher.image} />
              </div>
              <h3 className={styles.name}>{teacher.name}</h3>
              <p className={styles.role}>{teacher.role}</p>
              {teacher.instagram && (
                <a
                  href={teacher.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.instagram}
                >
                  INSTAGRAM ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
```

`src/features/homepage/components/TeacherSection.module.css`:

```css
.grid {
  margin-top: 32px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: clamp(16px, 2.4vw, 32px);
  list-style: none;
}

.card {
  padding: 12px 12px 20px;
  border: 1px solid var(--home-line);
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.photo {
  aspect-ratio: 1 / 0.95;
  overflow: hidden;
}

.name {
  margin-top: 20px;
  font-size: 18px;
  font-weight: 600;
}

.role {
  margin-top: 4px;
  font-size: 13px;
  color: var(--home-ink-2);
}

.instagram {
  display: inline-block;
  margin-top: 20px;
  font-size: 12px;
  color: var(--home-ink-2);
  text-decoration: none;
}

@media (max-width: 767px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
```

`src/features/homepage/components/GallerySection.jsx`:

```jsx
import layout from '../homeLayout.module.css'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './GallerySection.module.css'

export default function GallerySection({ gallery }) {
  return (
    <section id="gallery" className={layout.section}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{gallery.title}</h2>
        <p className={layout.sectionSubtitle}>{gallery.subtitle}</p>
        <div className={styles.grid}>
          {gallery.items.map((item) => (
            <div
              key={item.image.alt}
              data-featured={item.featured ? 'true' : 'false'}
              className={`${styles.cell} ${item.featured ? styles.featured : ''}`}
            >
              <ImageOrPlaceholder image={item.image} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
```

`src/features/homepage/components/GallerySection.module.css`:

```css
.grid {
  margin-top: 32px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-auto-rows: clamp(140px, 18vw, 220px);
  grid-auto-flow: dense;
  gap: 4px;
}

.cell {
  overflow: hidden;
}

.featured {
  grid-row: span 2;
}

@media (max-width: 767px) {
  .grid {
    grid-template-columns: repeat(2, 1fr);
    grid-auto-rows: 40vw;
  }

  .featured {
    grid-row: span 1;
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage/components/TeacherSection.test.jsx src/features/homepage/components/GallerySection.test.jsx`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/features/homepage/components/TeacherSection.* src/features/homepage/components/GallerySection.*
git commit -m "feat: add homepage teacher and gallery sections"
```

---

### Task 6: HomeFooter

**Files:**
- Create: `src/features/homepage/components/HomeFooter.jsx`, `HomeFooter.module.css`, `HomeFooter.test.jsx`

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/components/HomeFooter.test.jsx`:

```jsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import HomeFooter from './HomeFooter'
import { CONTACT } from '../homeContent'

describe('HomeFooter', () => {
  it('id가 contact인 footer에 학원명·문의 안내·저작권을 보여준다', () => {
    const { container } = render(<HomeFooter contact={CONTACT} />)
    expect(container.querySelector('footer#contact')).not.toBeNull()
    expect(screen.getByText('코드코드 학원')).toBeInTheDocument()
    expect(screen.getByText(CONTACT.inquiry)).toBeInTheDocument()
    expect(screen.getByText('© 2026 머니빌리지')).toBeInTheDocument()
  })

  it('비어 있는 연락처 항목은 숨긴다', () => {
    render(<HomeFooter contact={{ ...CONTACT, phone: '02-000-0000', address: '' }} />)
    expect(screen.getByText('전화')).toBeInTheDocument()
    expect(screen.getByText('02-000-0000')).toBeInTheDocument()
    expect(screen.queryByText('주소')).not.toBeInTheDocument()
  })

  it('연락처가 모두 비어 있으면 연락처 목록을 그리지 않는다', () => {
    const { container } = render(<HomeFooter contact={CONTACT} />)
    expect(container.querySelector('dl')).toBeNull()
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/components/HomeFooter.test.jsx`
Expected: FAIL (모듈을 찾지 못함)

- [ ] **Step 3: 구현**

`src/features/homepage/components/HomeFooter.jsx`:

```jsx
import layout from '../homeLayout.module.css'
import styles from './HomeFooter.module.css'

export default function HomeFooter({ contact }) {
  const details = [
    { label: '전화', value: contact.phone },
    { label: '주소', value: contact.address },
  ].filter((detail) => detail.value)

  return (
    <footer id="contact" className={styles.footer}>
      <div className={layout.container}>
        <p className={styles.name}>{contact.academyName}</p>
        {contact.inquiry && <p className={styles.inquiry}>{contact.inquiry}</p>}
        {details.length > 0 && (
          <dl className={styles.details}>
            {details.map((detail) => (
              <div key={detail.label} className={styles.detail}>
                <dt>{detail.label}</dt>
                <dd>{detail.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className={styles.copyright}>{contact.copyright}</p>
      </div>
    </footer>
  )
}
```

`src/features/homepage/components/HomeFooter.module.css`:

```css
.footer {
  padding: clamp(40px, 6vw, 64px) 0;
  background: #e5e5e5;
  scroll-margin-top: var(--home-header-h);
  color: var(--home-ink);
}

.name {
  font-size: 18px;
  font-weight: 700;
}

.inquiry {
  margin-top: 8px;
  font-size: 14px;
  color: var(--home-ink-2);
}

.details {
  margin-top: 16px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
  font-size: 14px;
}

.detail {
  display: flex;
  gap: 8px;
}

.detail dt {
  font-weight: 600;
}

.copyright {
  margin-top: 24px;
  font-size: 12px;
  color: var(--home-ink-2);
}

@media (max-width: 767px) {
  .details {
    flex-direction: column;
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage/components/HomeFooter.test.jsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/features/homepage/components/HomeFooter.*
git commit -m "feat: add homepage footer"
```

---

### Task 7: HomePage 조립 + `home-mode` 전역 스타일

**Files:**
- Create: `src/features/homepage/HomePage.jsx`, `HomePage.module.css`, `HomePage.test.jsx`
- Modify: `src/index.css` (`guide-mode` 블록의 `@media print { ... }` 바로 뒤에 추가)

- [ ] **Step 1: 실패하는 테스트 작성**

`src/features/homepage/HomePage.test.jsx`:

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import HomePage from './HomePage'
import { NAV_ITEMS } from './homeContent'

function renderHome() {
  return render(<MemoryRouter><HomePage /></MemoryRouter>)
}

describe('HomePage', () => {
  it('PDF 순서대로 모든 섹션을 렌더링한다', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Play the Game, Learn the World.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '머니빌리지란?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '커리큘럼' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '게임 소개' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 선생님 소개' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '머니빌리지 갤러리' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toHaveAttribute('id', 'contact')
  })

  it('모든 메뉴 앵커가 페이지 안의 실제 섹션을 가리킨다', () => {
    const { container } = renderHome()
    for (const item of NAV_ITEMS) {
      expect(container.querySelector(item.href)).not.toBeNull()
    }
    expect(container.querySelector('#top')).not.toBeNull()
  })

  it('보드게임 시작 링크는 모두 /game으로 연결된다', () => {
    renderHome()
    const startLinks = screen.getAllByRole('link', { name: '보드게임 시작' })
    expect(startLinks.length).toBeGreaterThanOrEqual(3)
    startLinks.forEach((link) => expect(link).toHaveAttribute('href', '/game'))
  })

  it('마운트 동안 body에 home-mode를 붙이고 언마운트 시 제거한다', () => {
    const { unmount } = renderHome()
    expect(document.body).toHaveClass('home-mode')
    unmount()
    expect(document.body).not.toHaveClass('home-mode')
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/features/homepage/HomePage.test.jsx`
Expected: FAIL (`Failed to resolve import "./HomePage"`)

- [ ] **Step 3: HomePage 구현**

`src/features/homepage/HomePage.jsx`:

```jsx
import useBodyClass from '../../hooks/useBodyClass'
import {
  NAV_ITEMS, HEADER_ACTIONS, HERO, ABOUT, CURRICULUM,
  GAME_INTRO, TEACHERS, GALLERY, CONTACT,
} from './homeContent'
import HomeHeader from './components/HomeHeader'
import HeroSection from './components/HeroSection'
import AboutSection from './components/AboutSection'
import CurriculumSection from './components/CurriculumSection'
import GameIntroSection from './components/GameIntroSection'
import TeacherSection from './components/TeacherSection'
import GallerySection from './components/GallerySection'
import HomeFooter from './components/HomeFooter'
import styles from './HomePage.module.css'

export default function HomePage() {
  // 앱 공통 폰 프레임(#root 430px 카드)을 풀고 일반 웹페이지처럼 스크롤한다.
  useBodyClass('home-mode')

  return (
    <div id="top" className={styles.page}>
      <HomeHeader navItems={NAV_ITEMS} actions={HEADER_ACTIONS} />
      <main>
        <HeroSection hero={HERO} />
        <AboutSection about={ABOUT} />
        <CurriculumSection curriculum={CURRICULUM} />
        <GameIntroSection gameIntro={GAME_INTRO} />
        <TeacherSection teachers={TEACHERS} />
        <GallerySection gallery={GALLERY} />
      </main>
      <HomeFooter contact={CONTACT} />
    </div>
  )
}
```

`src/features/homepage/HomePage.module.css`:

```css
/* 홈페이지 전용 디자인 토큰. 하위 섹션 CSS 모듈이 이 변수를 상속받아 쓴다. */
.page {
  --home-max: 1200px;
  --home-gutter: clamp(20px, 5vw, 40px);
  --home-header-h: 64px;
  --home-yellow: #ffc629;
  --home-blue: var(--blue-100);
  --home-ink: #111111;
  --home-ink-2: #6b7280;
  --home-line: #e5e7eb;
  --home-placeholder: #d9d9d9;

  min-height: 100dvh;
  background: #ffffff;
  color: var(--home-ink);
  font-family: 'Pretendard Variable', Pretendard, system-ui, sans-serif;
  scroll-margin-top: var(--home-header-h);
}

@media (max-width: 767px) {
  .page {
    --home-header-h: 56px;
  }
}
```

- [ ] **Step 4: `src/index.css`에 `home-mode` 추가**

`src/index.css`에서 아래 블록을 찾는다.

```css
@media print {
  body.guide-mode {
    background: none;
  }
}
```

그 바로 뒤에 추가한다.

```css

/* 학원 홈페이지(/) 전용 모드. 앱 공통 폰 프레임(#root 카드)과 배경 장식을 모두 풀고
   일반 웹페이지처럼 문서 전체를 스크롤한다. contain: layout도 반드시 해제해야 한다 —
   남아 있으면 #root가 position: fixed의 기준이 돼서 모바일 메뉴 패널이 뷰포트가 아니라
   #root 기준으로 붙는다. 선택자 특이도(class+id+element)가 768px/1024px/480px 구간의
   일반 #root 규칙보다 높아서 항상 우선 적용된다. */
body.home-mode {
  display: block;
  height: auto;
  padding: 0;
  background: #ffffff;
}

body.home-mode::before,
body.home-mode::after {
  display: none;
}

body.home-mode #root {
  width: 100%;
  height: auto;
  aspect-ratio: unset;
  max-height: none;
  min-height: 100dvh;
  overflow: visible;
  contain: none;
  container-type: normal;
  border: none;
  border-radius: 0;
  box-shadow: none;
  background: #ffffff;
}

html:has(body.home-mode) {
  scroll-behavior: smooth;
}
```

- [ ] **Step 5: 테스트 통과 확인**

Run: `npx vitest run src/features/homepage`
Expected: PASS (홈페이지 테스트 파일 10개 전체)

- [ ] **Step 6: Commit**

```bash
git add src/features/homepage/HomePage.* src/index.css
git commit -m "feat: assemble academy homepage with home-mode layout"
```

---

### Task 8: 라우팅 변경 (`/` → HomePage, `/game` → LandingPage, lazy 로딩)

**Files:**
- Modify: `src/App.jsx` (전체 교체)
- Modify: `src/App.test.jsx` (전체 교체)

- [ ] **Step 1: 테스트를 새 라우팅 기준으로 수정 (실패 상태)**

`src/App.test.jsx` 전체:

```jsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import App from './App'

function renderAt(path) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

describe('App routing', () => {
  it('/ 에서 학원 홈페이지를 렌더링한다', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Play the Game, Learn the World.' })).toBeInTheDocument()
  })

  it('/game 에서 기존 시작 화면을 렌더링한다', async () => {
    renderAt('/game')
    expect(await screen.findByRole('button', { name: '시작하기' })).toBeInTheDocument()
    expect(screen.getByText('머니빌리지')).toBeInTheDocument()
  })

  it('/join 에서 이름 입력 필드를 렌더링한다', async () => {
    renderAt('/join?code=ABC123')
    expect(await screen.findByPlaceholderText('예) 홍길동')).toBeInTheDocument()
  })

  it('/admin 에서 로그인하지 않은 상태면 로그인 화면을 렌더링한다', async () => {
    renderAt('/admin')
    expect(await screen.findByRole('button', { name: '로그인하기' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/App.test.jsx`
Expected: FAIL — `/`에서 h1 "Play the Game…"을 찾지 못하고, `/game`에서 "시작하기"를 찾지 못함

- [ ] **Step 3: App.jsx 구현**

`src/App.jsx` 전체:

```jsx
import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import Toaster from './components/Toaster'

// 홈페이지 방문자가 게임 코드를, 게임 참가자가 홈페이지 코드를 미리 내려받지 않도록
// 모든 페이지를 라우트 단위로 나눠 불러온다.
const HomePage = lazy(() => import('./features/homepage/HomePage'))
const LandingPage = lazy(() => import('./pages/LandingPage'))
const TeamCodeInput = lazy(() => import('./pages/TeamCodeInput'))
const NameInput = lazy(() => import('./pages/NameInput'))
const CharacterSelect = lazy(() => import('./pages/CharacterSelect'))
const Lobby = lazy(() => import('./pages/Lobby'))
const Team = lazy(() => import('./pages/Team'))
const IndividualPage = lazy(() => import('./pages/IndividualPage'))
const RankingPage = lazy(() => import('./pages/RankingPage'))
const OfficialRankingPage = lazy(() => import('./pages/OfficialRankingPage'))
const EconomicReport = lazy(() => import('./pages/EconomicReport'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const QuizIntro = lazy(() => import('./pages/QuizIntro'))
const QuizPlay = lazy(() => import('./pages/QuizPlay'))
const QuizResult = lazy(() => import('./pages/QuizResult'))
const SynergyIntro = lazy(() => import('./pages/SynergyIntro'))
const SynergyPlay = lazy(() => import('./pages/SynergyPlay'))
const SynergyResult = lazy(() => import('./pages/SynergyResult'))
const ParentGuide = lazy(() => import('./pages/ParentGuide'))

export default function App() {
  return (
    <>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/game" element={<LandingPage />} />
          <Route path="/join-code" element={<TeamCodeInput />} />
          <Route path="/join" element={<NameInput />} />
          <Route path="/select" element={<CharacterSelect />} />
          <Route path="/lobby" element={<Lobby />} />
          <Route path="/team/:code" element={<Team />} />
          <Route path="/team/:code/individual" element={<IndividualPage />} />
          <Route path="/ranking" element={<RankingPage />} />
          <Route path="/ranking/official" element={<OfficialRankingPage />} />
          <Route path="/result/:sessionId" element={<RankingPage />} />
          <Route path="/result/:sessionId/report" element={<EconomicReport />} />
          <Route path="/result/:sessionId/guide" element={<ParentGuide />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/quiz" element={<QuizIntro />} />
          <Route path="/quiz/play" element={<QuizPlay />} />
          <Route path="/quiz/result/:resultId" element={<QuizResult />} />
          <Route path="/synergy/:citizenType" element={<SynergyIntro />} />
          <Route path="/synergy/:citizenType/play" element={<SynergyPlay />} />
          <Route path="/synergy/:citizenType/result/:resultId" element={<SynergyResult />} />
        </Routes>
      </Suspense>
      <Toaster />
    </>
  )
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/App.test.jsx`
Expected: PASS (4 tests). 첫 lazy import가 느려서 `findBy` 기본 타임아웃(1000ms)을 넘으면 해당 `findBy*` 호출에 `{}, { timeout: 5000 }`을 두 번째·세 번째 인자로 넘긴다.

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx src/App.test.jsx
git commit -m "feat: serve homepage at / and move game start to /game"
```

---

### Task 9: RankingPage의 "처음으로"·비참가자 이동을 `/game`으로

**Files:**
- Modify: `src/pages/RankingPage.jsx:161`, `src/pages/RankingPage.jsx:169`
- Modify: `src/pages/RankingPage.test.jsx:16` 및 새 테스트 추가

- [ ] **Step 1: 테스트 수정 (실패 상태)**

`src/pages/RankingPage.test.jsx`의 `renderAt` 안에서 다음 줄을

```jsx
        <Route path="/" element={<div>메인 화면</div>} />
```

아래처럼 바꾼다(기존 "비참가자는 … 메인 화면으로 이동한다" 테스트가 이제 `/game`을 기대하게 된다).

```jsx
        <Route path="/game" element={<div>메인 화면</div>} />
```

그리고 `'결과등록 후 진입(sessionId 있음)에서는 처음으로 버튼이 보인다'` 테스트 바로 뒤에 추가한다.

```jsx
  it('처음으로 버튼을 누르면 게임 시작 화면(/game)으로 이동한다', async () => {
    renderAt('/result/session-1')
    await userEvent.click(await screen.findByRole('button', { name: '처음으로' }))
    expect(screen.getByText('메인 화면')).toBeInTheDocument()
  })
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/pages/RankingPage.test.jsx`
Expected: FAIL — "비참가자는 하단 참여 버튼을 누르면 메인 화면으로 이동한다", "처음으로 버튼을 누르면 게임 시작 화면(/game)으로 이동한다" 두 개가 `메인 화면`을 찾지 못함

- [ ] **Step 3: 구현**

`src/pages/RankingPage.jsx`에서

```jsx
    // 게임에 참여하지 않은 방문자는 메인 화면에서 시작하게 한다.
    if (!row || row.isPlaceholder) {
      navigate('/')
      return
    }
```

를 아래로 바꾼다.

```jsx
    // 게임에 참여하지 않은 방문자는 게임 시작 화면에서 시작하게 한다.
    if (!row || row.isPlaceholder) {
      navigate('/game')
      return
    }
```

그리고

```jsx
      {isV2 ? <BackButton to="/" label="처음으로" /> : <BackButton />}
```

를 아래로 바꾼다.

```jsx
      {isV2 ? <BackButton to="/game" label="처음으로" /> : <BackButton />}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/pages/RankingPage.test.jsx`
Expected: PASS (전체)

- [ ] **Step 5: Commit**

```bash
git add src/pages/RankingPage.jsx src/pages/RankingPage.test.jsx
git commit -m "fix: send ranking page home actions to /game"
```

---

### Task 10: LandingPage에 홈페이지 링크 추가

**Files:**
- Modify: `src/pages/LandingPage.jsx`
- Modify: `src/pages/LandingPage.module.css`
- Modify: `src/pages/LandingPage.test.jsx`

- [ ] **Step 1: 실패하는 테스트 추가**

`src/pages/LandingPage.test.jsx`의 `describe('LandingPage', ...)` 안 마지막에 추가한다.

```jsx
  it('홈페이지로 가기 링크가 /로 연결된다', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '홈페이지로 가기' })).toHaveAttribute('href', '/')
  })
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npx vitest run src/pages/LandingPage.test.jsx`
Expected: FAIL (`Unable to find an accessible element with the role "link" and name "홈페이지로 가기"`)

- [ ] **Step 3: 구현**

`src/pages/LandingPage.jsx`의 import를

```jsx
import { useNavigate } from 'react-router-dom'
```

에서 아래로 바꾼다.

```jsx
import { Link, useNavigate } from 'react-router-dom'
```

그리고

```jsx
      <footer className={styles.footer}>© 2026 머니빌리지</footer>
```

를 아래로 바꾼다.

```jsx
      <footer className={styles.footer}>
        <Link to="/" className={styles.homeLink}>홈페이지로 가기</Link>
        <span>© 2026 머니빌리지</span>
      </footer>
```

`src/pages/LandingPage.module.css`의 `.footer { ... }` 블록을 아래로 바꾸고, 바로 뒤에 `.homeLink`를 추가한다.

```css
.footer {
  margin-top: clamp(20px, calc(46px * var(--sy)), 46px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-size: clamp(10px, calc(12px * min(var(--sx), var(--sy))), 12px);
  font-weight: 400;
  line-height: 1.33;
  color: var(--disabled);
}

.homeLink {
  color: var(--ink-2);
  font-weight: 700;
  text-decoration: underline;
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/pages/LandingPage.test.jsx`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/pages/LandingPage.jsx src/pages/LandingPage.module.css src/pages/LandingPage.test.jsx
git commit -m "feat: link game start screen back to homepage"
```

---

### Task 11: About 수업 사진 추출·최적화

**Files:**
- Create: `public/homepage/about-class.jpg`

PDF 안에 수업 사진이 4000×2252 JPEG(DCTDecode 스트림)로 들어 있다. 스트림 바이트를 그대로 꺼낸 뒤 sharp로 폭 1600px까지 줄인다.

- [ ] **Step 1: 추출·리사이즈 실행**

Run (Bash, 저장소 루트에서):

```bash
node --input-type=module <<'EOF'
import fs from 'node:fs'
import sharp from 'sharp'

const pdf = fs.readFileSync('proposal/Desktop - 3.pdf')
const text = pdf.toString('latin1')
const header = /\/Width\s+4000\s+\/ColorSpace\s+7\s+0\s+R\s+\/Filter\s*\[\s*\/DCTDecode\s*\]\s*>>\s*stream\r?\n/.exec(text)
if (!header) throw new Error('수업 사진 스트림을 찾지 못했습니다')
const start = header.index + header[0].length
const end = text.indexOf('endstream', start)
fs.mkdirSync('public/homepage', { recursive: true })
const info = await sharp(pdf.subarray(start, end))
  .resize({ width: 1600 })
  .jpeg({ quality: 80, mozjpeg: true })
  .toFile('public/homepage/about-class.jpg')
console.log(info.width, info.height, info.size)
EOF
```

Expected: `1600 901 <약 200000~400000>` 형태의 출력

- [ ] **Step 2: 결과 이미지 육안 확인**

`public/homepage/about-class.jpg`를 열어 선생님이 화면을 가리키고 학생들이 앉아 있는 수업 사진인지 확인한다.

- [ ] **Step 3: Commit**

```bash
git add public/homepage/about-class.jpg
git commit -m "feat: add classroom photo for homepage about section"
```

---

### Task 12: 전체 검증

- [ ] **Step 1: 전체 테스트**

Run: `npx vitest run`
Expected: 모든 테스트 PASS. 실패가 있으면 이번 변경과 관련된 것인지 확인하고 고친다. 기존부터 실패하던 테스트는 `git stash`로 변경 전 상태에서도 실패하는지 확인해 따로 보고한다.

- [ ] **Step 2: 프로덕션 빌드**

Run: `npm run build`
Expected: 오류 없이 성공. `dist/assets/`에 `HomePage-*.js`가 별도 청크로 생긴다.

- [ ] **Step 3: 브라우저 확인**

Run: `npm run dev` (백그라운드). 브라우저에서 `http://localhost:5173/`을 연다.

PC(1440px)에서 확인할 항목:
- 헤더 메뉴 5개, [관리자], [보드게임 시작]이 한 줄로 보인다.
- 히어로, About + 수업 사진, 머니빌리지란?(2단), 커리큘럼 5열, 게임 소개 3열, 선생님 3열, 갤러리 4열(2번째 칸이 세로 2칸), 푸터 순서로 보인다.
- 각 메뉴를 누르면 해당 섹션으로 부드럽게 스크롤되고, 섹션 제목이 헤더에 가려지지 않는다.

모바일(390px)에서 확인할 항목:
- 햄버거 메뉴를 열면 전체 화면 패널이 나오고, 메뉴를 누르면 닫히면서 스크롤된다.
- 히어로 버튼이 세로 풀폭으로 보이고, 가로 스크롤이 생기지 않는다.

이동 확인:
- [보드게임 시작] → `/game`에서 기존 폰 프레임 화면이 정상으로 보인다(`home-mode` 해제).
- `/game`의 "홈페이지로 가기" → `/` 홈페이지로 돌아온다.
- [경제 잠재력 테스트] → `/quiz`, [관리자] → `/admin` 로그인 화면이 보인다.
- `/join?code=TEST01`에 직접 접속하면 이름 입력 화면이 보인다(QR 경로 유지).

- [ ] **Step 4: 마무리 커밋(검증 중 수정이 생겼을 때만)**

```bash
git add -A src public
git commit -m "fix: polish homepage after browser verification"
```
