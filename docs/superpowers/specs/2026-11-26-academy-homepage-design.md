# 학원 홈페이지 설계

- 작성일: 2026-11-26
- 근거: `proposal/20261126_academy_homepage.md`, `proposal/Desktop - 3.pdf`
- 범위: PDF 기반 홈페이지 UI/UX 구성 + 보드게임 웹앱으로의 자유로운 이동

## 1. 목표와 범위

`/`에 PDF 시안 흐름을 따른 반응형 학원 홈페이지를 만들고, 홈페이지에서 기존 보드게임·EFTI(퀴즈)·관리자 기능으로 이동할 수 있게 한다. 기존 게임 흐름과 QR 접속은 그대로 유지한다.

**범위 밖:** 로그인·회원가입, 문의 접수 폼, 콘텐츠 편집용 관리자 기능, 학부모별 기록 조회, 서버·배포 설정 변경.

## 2. 결정 사항

| 항목 | 결정 |
| --- | --- |
| 기존 시작 화면 | `LandingPage`를 `/` → `/game`으로 이동 |
| 메뉴 구조 | `/` 한 페이지에 섹션을 배치하고, 메뉴는 앵커 스크롤로 이동 |
| 히어로 버튼 | [보드게임 시작 → `/game`], [경제 잠재력 테스트 → `/quiz`] |
| 헤더 우측 | PDF의 로그인·회원가입 자리에 [관리자](텍스트 링크 → `/admin`), [보드게임 시작](파란 버튼 → `/game`) |
| 콘텐츠 | `homeContent.js` 한 파일에 데이터로 관리. 미확정 사진은 회색 플레이스홀더로 표시. About 수업 사진은 PDF에서 추출. 로고는 `logo-dice.svg`와 "머니빌리지" 글자 |
| 구현 방식 | 기존 React SPA 안에 `HomePage` 추가 (`React.lazy`로 코드 분할) |

## 3. 라우팅

```
/            → HomePage (lazy)            신규
/game        → LandingPage                기존 화면, 경로만 변경
그 외 기존 경로 (/join, /join-code, /select, /lobby, /team/*, /ranking*,
/result/*, /admin, /quiz/*, /synergy/*)       변경 없음
```

- 수업 QR은 `/join?code=…`, `/join?classId=…`를 가리키므로 `/` 변경의 영향을 받지 않는다.
- `RankingPage`의 "처음으로"(`navigate('/')`, `BackButton to="/"`)는 `/game`으로 바꾼다. 게임 흐름 중에 홈페이지로 빠지지 않게 하기 위해서다.
- `LandingPage`에 홈페이지(`/`)로 가는 작은 링크를 추가한다.
- `HomePage`와 게임 페이지들을 `React.lazy` + `Suspense`로 나눠 불러온다. 홈 방문자가 게임 코드를, 게임 사용자가 홈 이미지를 미리 내려받지 않게 하기 위해서다.

## 4. 파일 구성

```
src/features/homepage/
  HomePage.jsx            섹션 조립, useBodyClass('home-mode')
  HomePage.module.css
  HomePage.test.jsx
  homeContent.js          문구·이미지 경로·링크·연락처 데이터
  components/
    HomeHeader.jsx        고정 헤더 + 모바일 햄버거 메뉴
    HeroSection.jsx
    AboutSection.jsx      About Us + 머니빌리지란?
    CurriculumSection.jsx
    GameIntroSection.jsx
    TeacherSection.jsx
    GallerySection.jsx
    HomeFooter.jsx        id="contact"
    ImageOrPlaceholder.jsx  image가 null이거나 로드에 실패하면 회색 박스 표시
    (각 컴포넌트별 .module.css)
public/homepage/
  about-class.jpg         PDF에서 추출 후 sharp로 리사이즈 (폭 1600px)
```

섹션 컴포넌트는 `homeContent.js`의 데이터를 props로만 받는다. 문구나 사진을 바꿀 때 컴포넌트 코드는 수정하지 않는다.

## 5. 전역 스타일: `home-mode`

현재 `#root`는 최대 430px 폭의 모바일 프레임이다(`src/index.css`). `body.home-mode` 클래스를 추가하고, 기존 `guide-mode`처럼 다음을 해제한다.

- `#root`의 폭·높이·비율 제한과 `overflow: hidden`
- `body::before`, `body::after` 배경 장식
- 문서 스크롤 허용, `html { scroll-behavior: smooth }`는 home-mode에서만 적용

선택자 특이도는 기존 `#root` 미디어쿼리 규칙보다 항상 높아야 한다(`body.home-mode #root`). `useBodyClass`가 언마운트될 때 클래스를 지우므로 다른 화면에는 영향이 없다.

## 6. 섹션 레이아웃

콘텐츠 최대 폭은 1200px이고 가운데 정렬한다. 브레이크포인트는 모바일 `<768px`, 태블릿 `768–1023px`, PC `≥1024px`이다.

| 섹션 (id) | PC | 모바일 |
| --- | --- | --- |
| 헤더 | 로고 · 메뉴 5개 · [관리자] · [보드게임 시작]. 상단 고정, 흰 배경 | 로고 + 햄버거. 전체 화면 메뉴 패널을 열고, 메뉴 선택·ESC·닫기 버튼으로 닫음 |
| 히어로 | 노랑→주황 배경(#FFB400 계열) + CSS 블롭 장식, "Play the Game, Learn the World.", 버튼 2개 가로 | 문구 축소, 버튼 세로 풀폭 |
| About (`about`) | "About Us" 라벨, 제목 2줄 "교실 안의 작은 세상 / 머니빌리지에 오신 것을 환영합니다.", 부제, 와이드 수업 사진 | 같은 구성, 사진 4:3 |
| 머니빌리지란? (`about` 안) | 좌측 제목, 우측 본문 2단 (PDF 문구) | 1단 |
| 커리큘럼 (`curriculum`) | 은행·주식·저축·노동·부동산 카드 5개 가로, 아이콘 + 한 줄 설명 | 2열 그리드 |
| 게임 소개 (`game`) | 3단계(팀 구성 → 경제 활동 → 결과 리포트) + [보드게임 시작] CTA | 세로 스텝 |
| 선생님 소개 (`teachers`) | 카드 3개: 사진, 이름, "Teacher", INSTAGRAM ↗ | 1열 |
| 갤러리 (`gallery`) | 4열 × 2행 그리드, 두 번째 칸은 세로 2칸 차지, 총 7칸 (PDF와 동일) | 2열, 큰 칸 없음 |
| 푸터 (`contact`) | 회색 배경, 학원명 · 연락처 · 주소 · 상담/가맹 문의 안내 · © | 세로 배치 |

**메뉴 → 앵커:** 머니빌리지 소개 `#about`, 가맹기관 문의 `#contact`, 커리큘럼 `#curriculum`, 게임 소개 `#game`, 갤러리 `#gallery`. 각 섹션에 고정 헤더 높이만큼 `scroll-margin-top`을 둔다.

**스타일:** 폰트는 Pretendard(기존), CTA 색은 `--blue-100` 계열이다. 커리큘럼·게임 소개 문구는 PDF의 "머니빌리지란?" 본문을 바탕으로 초안을 작성하며, 이후 `homeContent.js`에서 수정한다.

## 7. 데이터 형태 (`homeContent.js`)

```js
// image = { src, alt } — src가 null이면 회색 플레이스홀더
export const NAV_ITEMS = [{ label, href }]                       // 앵커 메뉴
export const HEADER_ACTIONS = { admin: { label, to }, start: { label, to } }
export const HERO = { title, ctas: [{ label, to, variant }] }
export const ABOUT = { eyebrow, titleLines, subtitle, image, introTitle, introBody }
export const CURRICULUM = { title, subtitle, items: [{ key, icon, title, description }] }
export const GAME_INTRO = { title, subtitle, steps: [{ title, description }], cta: { label, to } }
export const TEACHERS = { title, subtitle, items: [{ name, role, image, instagram }] }  // instagram은 null 허용
export const GALLERY = { title, subtitle, items: [{ image, featured }] }  // featured: PC에서 세로 2칸
export const CONTACT = { academyName, inquiry, phone, address, copyright }  // 빈 값이면 해당 항목 숨김
```

## 8. 오류 처리·엣지 케이스

- 이미지가 `null`이거나 `onError`가 발생하면 `ImageOrPlaceholder`가 회색 박스를 그려 레이아웃을 유지한다.
- 선생님 `instagram`이 없으면 링크를 숨긴다. 외부 링크는 `target="_blank" rel="noopener noreferrer"`로 연다.
- `CONTACT`의 빈 항목은 렌더링하지 않는다.
- 모바일 메뉴가 열리면 body 스크롤을 잠그고, 닫히거나 언마운트되면 반드시 해제한다.
- 내부 이동(`/game`, `/quiz`, `/admin`)에는 react-router `Link`를 쓰고, 앵커에는 일반 `<a href="#…">`를 쓴다.
- 히어로 아래 이미지는 `loading="lazy"`로 불러온다.

## 9. 테스트

Vitest와 Testing Library로 기존 패턴을 따른다.

- `HomePage.test.jsx`
  - 모든 섹션 제목 렌더링
  - [보드게임 시작] → `/game`, [경제 잠재력 테스트] → `/quiz`, [관리자] → `/admin`
  - 메뉴 앵커 href 5개
  - 모바일 메뉴 열기·닫기(버튼, ESC, 메뉴 선택)와 스크롤 잠금 해제
  - `image: null`이면 플레이스홀더 렌더링, `instagram`이 없으면 링크 숨김
  - 마운트 시 `body.home-mode`가 붙고 언마운트 시 제거됨
- `App.test.jsx`: `/` → 홈페이지, `/game` → 기존 LandingPage
- `RankingPage.test.jsx`: "처음으로" → `/game`
- `LandingPage.test.jsx`: 홈페이지 링크 → `/`
- 최종 확인: `npm test` 전체 통과, `npm run build` 성공, 브라우저에서 1440px·390px 화면 육안 확인

## 10. 완료 기준

1. `/`에서 PDF 흐름의 홈페이지가 PC와 모바일에서 깨짐 없이 보인다.
2. 홈 ↔ 보드게임(`/game`) ↔ 퀴즈(`/quiz`) ↔ 관리자(`/admin`)를 메뉴·버튼으로 오갈 수 있다.
3. 기존 QR 참여(`/join?…`), 게임 진행, 결과 조회, 관리자 기능이 그대로 동작한다.
4. 서버·배포 설정은 바뀌지 않는다.

## 11. 배포 참고

게임방 상태가 서버 메모리에 있으므로 배포는 수업 외 시간에 한다. 이번 변경은 프론트엔드만 바꾼다.
