# 홈페이지 1차 설계 (필수 17개)

- 작성일: 2026-12-02
- 근거: `proposal/20261202_homepage_phase1.md`, 머니빌리지 홈페이지 1차 요구사항 정의서 (2026-11-30)
- 이전 설계: `2026-11-26-academy-homepage-design.md` (한 페이지 구조 → 이번 설계로 대체)

## 1. 목표와 범위

학원·교육기관 담당자가 머니빌리지를 이해하고 이메일로 도입 문의를 할 수 있도록, 기존 한 페이지 홈페이지를 메인·소개·커리큘럼·문의 4페이지로 다시 구성한다.

**이번 범위 (필수 17개):** COM01~03, MAIN01·02·04·05, ABT-01·02·05·06·07, CUR-01·02·05·06, CON-01, 이메일 문의 안내.

**범위 밖:**
- 권장 8개(COM05·06·08, ABT-03·04, CUR-03·04): 별도 설계서로 진행
- 선택 3개(MAIN03, ABT-08, CON09): 출시 후 진행
- 서버 코드 변경, 404 페이지, 문의 폼, 로그인, 게임·EFTI·랭킹 연동

## 2. 결정 사항

| 항목 | 결정 |
| --- | --- |
| 범위 | 필수 17개만. 서버 변경 없음 |
| 구조 | 공통 레이아웃 라우트(`HomeLayout`) + 하위 페이지 4개, 각각 lazy 로딩 |
| 기존 섹션 | `GameIntroSection`, `CurriculumSection`(5가지 경제 활동), `HomePage.jsx` 삭제. `TeacherSection`은 ABT-08용으로 파일·테스트 보존, 화면에서만 제외 |
| CUR-06 | 금지어 목록을 코드에 두지 않는다. 커리큘럼 데이터 구조를 4단계·단원 이름까지만 허용하고 테스트로 검사, 출시 전 점검표로 직접 확인 |
| 상세 커리큘럼 요청 구분 | `/contact?type=curriculum` 쿼리 |
| 특허 번호 | 가린 문자열을 데이터에 그대로 저장 (원래 번호를 저장소에 두지 않음) |

## 3. 라우팅

```
<Route element={<HomeLayout />}>        lazy. home-mode, 헤더, <Outlet/>, 푸터
  /            MainPage
  /about       AboutPage
  /curriculum  CurriculumPage
  /contact     ContactPage
</Route>
/game, /join, /join-code, /select, /lobby, /team/*, /ranking*,
/result/*, /admin, /quiz/*, /synergy/*        변경 없음
```

- `App.jsx`는 `HomeLayout`과 4개 페이지를 각각 `React.lazy`로 불러온다. 게임 화면은 홈페이지 코드를, 홈페이지는 게임 코드를 내려받지 않는다.
- 경로가 바뀌면 `HomeLayout`이 `window.scrollTo(0, 0)`으로 맨 위로 보낸다.
- `home-mode`는 `HomeLayout`에서 `useBodyClass`로 한 번만 붙인다. 홈페이지 안에서 이동할 때는 유지되고, 홈페이지를 떠나면 제거된다.

## 4. 파일 구성

```
src/features/homepage/
  HomeLayout.jsx / .module.css / .test.jsx
  pages/
    MainPage.jsx          MAIN01·02·04·05
    AboutPage.jsx         ABT-01·02·05·06·07
    CurriculumPage.jsx    CUR-01·02·05
    ContactPage.jsx       CON-01 + 이메일 안내
    (각 .module.css, .test.jsx)
  content/                기존 homeContent.js를 나눔
    common.js             NAV_ITEMS, HEADER_CTA, FOOTER, CONTACT_EMAIL
    main.js               HERO, INTRO, (STAGES·ADOPTION은 다른 파일에서 가져옴)
    about.js              WHAT_IS, EDU_STEPS, TRUST, PARTNER, GALLERY
    curriculum.js         OVERVIEW, STAGES, DETAIL_CTA
    contact.js            ADOPTION_TYPES, MAIL_TEMPLATE, REPLY_NOTICE
    curriculum.test.js    STAGES 구조 검사 (CUR-06)
  components/
    HomeHeader            수정: 메뉴 3개 + "도입 문의" 버튼, 관리자·게임 버튼 제거, NavLink
    HomeFooter            수정: 사업자 정보, 이메일, 특허 표기
    HeroSection           수정: 한국어 메인 문구 + 작은 영문 보조 문구, 버튼 2개
    AboutSection          수정: ABT-01 머니빌리지란? (6개 부스 설명 + 게임 전체 사진)
    GallerySection        재사용 (6~8장)
    ImageOrPlaceholder    재사용
    TeacherSection        보존 (화면 미사용)
    StageSummary          신규: 과정 4칸 → /curriculum (MAIN04)
    AdoptionCards         신규: 도입 방식 카드 3장 (MAIN05 요약형, CON-01 상세형)
    EduSteps              신규: 교육 방식 4단계 아이콘 (ABT-02)
    TrustSection          신규: 특허·진행 이력 (ABT-05)
    PartnerSection        신규: 운영 파트너 (ABT-06)
    StageTable            신규: PC 표 / 좁은 화면 펼침 카드 (CUR-02)
    EmailInquiry          신규: 이메일 안내
삭제: HomePage.jsx·.module.css·.test.jsx, homeContent.js,
      GameIntroSection·CurriculumSection (+ css, test)
```

컴포넌트는 `content/`의 데이터를 props로만 받는다. 문구·사진을 바꿀 때 컴포넌트 코드는 고치지 않는다. 이미지 파일은 `public/homepage/`에 둔다.

## 5. 페이지 구성

| 페이지 | 섹션 (순서대로) |
| --- | --- |
| `/` | HeroSection(MAIN01: 버튼 "커리큘럼 보기" → `/curriculum`, "도입 문의하기" → `/contact`) · 한 줄 소개 + 수업 사진(MAIN02) · StageSummary(MAIN04) · AdoptionCards 요약형 + "도입 문의하기"(MAIN05) |
| `/about` | AboutSection(ABT-01) · EduSteps(ABT-02) · TrustSection(ABT-05) · PartnerSection(ABT-06) · GallerySection(ABT-07) |
| `/curriculum` | 대상과 운영 4항목(CUR-01) · StageTable(CUR-02) · "회차별 상세 커리큘럼 받기" → `/contact?type=curriculum`(CUR-05) |
| `/contact` | AdoptionCards 상세형(CON-01, 가격 표기 없음) · EmailInquiry |

## 6. 헤더·푸터·반응형

- **헤더 (COM02):** 로고(→ `/`), 메뉴 3개(머니빌리지 소개 `/about`, 커리큘럼 `/curriculum`, 가맹·도입 문의 `/contact`), 강조 버튼 "도입 문의"(→ `/contact`). 상단 고정. 현재 페이지 메뉴는 `NavLink`로 강조한다.
- **모바일 메뉴:** 768px 미만에서 햄버거. 기존 동작(ESC·닫기 버튼·메뉴 선택으로 닫기, 열려 있는 동안 body 스크롤 잠금, 닫히거나 언마운트되면 해제)을 유지하고, 경로가 바뀌면 자동으로 닫는다.
- **푸터 (COM03):** 상호, 대표자, 사업자등록번호, 주소, 연락처, 이메일, 특허 표기, ©. 값이 빈 항목은 렌더링하지 않는다.
- **반응형 (COM01):** 모바일 `<768px`, 태블릿 `768–1023px`, PC `≥1024px`. 콘텐츠 최대 폭 1200px. 기존 `body.home-mode` 전역 규칙을 그대로 쓴다.
- 앵커 메뉴를 쓰지 않으므로 섹션 id와 `scroll-margin-top`, `html { scroll-behavior: smooth }` 의존성은 없앤다.

## 7. 데이터 형태

```js
// image = { src, alt } — src가 null이면 회색 플레이스홀더

// common.js
export const CONTACT_EMAIL = 'moneyvillageteam@gmail.com'
export const NAV_ITEMS = [{ label, to }]                          // 3개
export const HEADER_CTA = { label: '도입 문의', to: '/contact' }
export const FOOTER = { companyName, ceo, businessNumber, address, phone, patent, copyright }
// 빈 문자열이면 숨김. patent는 가린 문자열 그대로 (예: '특허 제10-****123호')

// main.js
export const HERO = { title, subtitle /* 영문 보조 */, ctas: [{ label, to, variant }] }
export const INTRO = { text, image }

// about.js
export const WHAT_IS = { title, body: [string], image }
export const EDU_STEPS = { title, steps: [{ icon, title, description }] }        // 4개
export const TRUST = { title, patents: [string], history: [string] }             // 기관 이름 없이
export const PARTNER = { name, logo /* image */, description }
export const GALLERY = { title, subtitle, items: [{ image, featured }] }          // 6~8개

// curriculum.js
export const OVERVIEW = [{ label, value }]                                        // 대상·운영·기간·전체
export const STAGES = [{ key, name, summary, units: [string] }]                   // 정확히 4개
export const DETAIL_CTA = { label: '회차별 상세 커리큘럼 받기', to: '/contact?type=curriculum' }

// contact.js
export const ADOPTION_TYPES = [{ key, title, summary, details: [string] }]       // 3개, 가격 없음
export const MAIL_TEMPLATE = {
  subjects: { default: '[도입 문의]', curriculum: '[상세 커리큘럼 요청]' },
  inquiryTypes: { default: '도입 문의', curriculum: '상세 커리큘럼 요청' },
  fields: ['문의 유형', '기관명', '담당자 이름', '연락처', '지역', '수강생 수', '희망 시작 시기', '문의 내용'],
}
export const REPLY_NOTICE = '보내주신 메일은 2영업일 안에 답장드릴게요.'
```

`STAGES`의 `key`는 `basic`, `advanced`, `applied`, `master` 네 가지다. 단원 이름은 자료를 받기 전까지 `'단원 1'` 같은 자리 표시 문구로 둔다. 문의 본문 양식은 의뢰자 확인 전까지 초안이다.

## 8. 동작 상세

### 8.1 이메일 안내 (`EmailInquiry`)

- `CONTACT_EMAIL`을 크게 보여 주고 선택 가능한 텍스트로 둔다.
- **메일 보내기:** `mailto:${CONTACT_EMAIL}?subject=…&body=…`. 제목과 본문은 `encodeURIComponent`로 인코딩하고, 줄바꿈은 `\r\n`을 쓴다. 본문은 `fields`를 `항목: ` 한 줄씩 나열하며, `문의 유형:` 줄에는 값을 미리 채운다.
- **주소 복사:** `navigator.clipboard.writeText` 성공 시 "복사했어요" 토스트(기존 `Toaster`). API가 없거나 실패하면 "주소를 길게 눌러 복사해 주세요" 토스트.
- `REPLY_NOTICE`를 표시한다.

### 8.2 문의 유형 구분

- `ContactPage`는 `useSearchParams`로 `type`을 읽는다. `curriculum`이면 커리큘럼 요청용 제목과 문의 유형을, 그 외(없음·모르는 값)는 기본값을 쓴다.
- 커리큘럼 페이지의 상세 요청 버튼만 `?type=curriculum`을 붙인다. 다른 "도입 문의" 버튼은 모두 `/contact`.

### 8.3 과정 표 (`StageTable`)

- 표와 카드 목록을 모두 렌더링하고 CSS 미디어쿼리로 하나만 보여 준다. PC(≥1024px)는 표, 그 아래는 카드 4장.
- 카드 머리는 `<button aria-expanded aria-controls>`이고, 누르면 단원 목록을 펼친다. 여러 장을 동시에 펼칠 수 있다.

### 8.4 오류 처리·엣지 케이스

- 이미지가 `null`이거나 로드에 실패하면 `ImageOrPlaceholder`가 회색 박스를 그려 레이아웃을 유지한다.
- `FOOTER`, `PARTNER.logo`, `TRUST.patents`의 빈 값은 해당 줄을 숨긴다.
- 히어로 아래 이미지는 `loading="lazy"`.
- 내부 이동은 react-router `Link`/`NavLink`를 쓴다.

## 9. CUR-06 공개 제한

- 회차별 인물·장소·경제용어와 보드게임 이름은 화면·코드·이미지 어디에도 넣지 않는다.
- 금지어 목록 자체도 저장소에 두지 않는다.
- `curriculum.test.js`가 `STAGES`의 길이가 4인지, 각 항목의 키가 정확히 `key·name·summary·units`인지, `units`가 문자열 배열인지 검사한다. 회차 단위 데이터를 추가하면 테스트가 실패한다.
- 출시 전 점검표에서 홈페이지 문구, 단원 이름, 이미지(파일 이름 포함)를 직접 확인한다.

## 10. 테스트

Vitest와 Testing Library로 기존 패턴을 따른다.

- `HomeLayout.test.jsx`: 4개 경로 렌더링, 홈페이지 안에서 이동해도 `body.home-mode` 유지, 떠나면 제거, 경로 변경 시 `scrollTo(0, 0)` 호출
- `HomeHeader.test.jsx`: 메뉴 3개 경로, "도입 문의" → `/contact`, "관리자"·"보드게임 시작"이 없음, 모바일 메뉴 열기·닫기(버튼, ESC, 메뉴 선택)와 스크롤 잠금 해제, 경로 변경 시 닫힘
- `HomeFooter.test.jsx`: 빈 항목 숨김, 이메일·특허 표기 렌더링
- `MainPage.test.jsx`: 히어로 버튼 2개 목적지, 과정 4칸 → `/curriculum`, 도입 방식 요약 3개와 → `/contact`
- `AboutPage.test.jsx`: 5개 섹션 제목, 교육 방식 4단계, 갤러리 칸 수
- `CurriculumPage.test.jsx`: 대상과 운영 4항목, 표·카드 모두 렌더링, 카드 펼침(`aria-expanded`), 상세 요청 버튼 → `/contact?type=curriculum`
- `curriculum.test.js`: 9장 구조 검사
- `ContactPage.test.jsx`: 카드 3장에 가격 표기(`₩`, 숫자+`원`) 없음, mailto 받는 주소·기본 제목·`?type=curriculum` 제목·본문 항목 8개, 주소 복사 성공·실패 토스트
- `App.test.jsx`: `/about`·`/curriculum`·`/contact` 라우트, `/game`·`/join`·`/admin` 기존 화면 유지
- 삭제한 컴포넌트의 테스트 파일 제거, `index.css` home-mode 규칙 테스트는 유지
- 최종 확인: `npm test` 전체 통과, `npm run build` 성공, 브라우저에서 390px·1440px로 4페이지 확인

## 11. 완료 기준

1. 필수 17개가 휴대폰·PC에서 동작한다. 자료가 오지 않은 항목은 자리 표시로 두고 ID별 상태표에 "자료 대기"로 적는다.
2. "메일 보내기"로 양식이 채워진 메일이 `moneyvillageteam@gmail.com` 앞으로 열린다.
3. 기존 QR 참여(`/join?…`), 게임 진행, 결과 조회, 관리자 기능이 그대로 동작한다. 서버 코드는 바꾸지 않는다.
4. 출시 전 점검표에서 CUR-06을 직접 확인한다.

## 12. 배포 참고

게임방 상태가 서버 메모리에 있으므로 배포는 수업 외 시간에 한다. 이번 변경은 프론트엔드만 바꾼다.
