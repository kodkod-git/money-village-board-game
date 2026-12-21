# 가입이 닫힌 동안의 로그인·회원가입 화면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 가입이 닫혀 있으면 로그인의 회원가입 버튼을 숨기고, 회원가입 화면은 나이 확인을 맨 앞에 둔 내부 확인용 미리보기로 보여 준다.

**Architecture:** 화면 두 개만 고친다. `LoginPage`는 `useSignupConfig().signupEnabled`가 `true`일 때만 회원가입 링크를 그린다 (확인 중에는 `false`이므로 자연히 숨겨진다). `SignupPage`는 나이 확인 `<fieldset>`을 정보 입력 앞으로 옮기고, 닫힘 안내 문구를 미리보기 문구로 바꾼다. 서버, 훅, 스타일은 바꾸지 않는다.

**Tech Stack:** React 18, react-router-dom, Vitest + Testing Library (`npx vitest run <파일>`).

**설계 문서:** `docs/superpowers/specs/2026-12-21-signup-closed-preview-design.md`

---

## 시작 전에 알아둘 것: 커밋하지 않은 개편 작업

작업 폴더에는 인증 화면 개편(`proposal/20261221_auth_pages_redesign.md`)이 **커밋되지 않은 채** 남아 있다. `LoginPage.jsx`, `SignupPage.jsx`와 두 테스트 파일도 그 변경에 포함된다. 이 계획의 변경은 그 위에 얹는다.

- 각 Task 끝에서 **커밋하지 않는다.** `git add src/pages/LoginPage.jsx`를 하면 개편 변경까지 함께 들어간다.
- 커밋은 Task 3이 끝난 뒤 사용자에게 묻는다 (개편 작업과 한 번에 커밋할지, 나눌지).

## 파일 구조

| 파일 | 바뀌는 것 |
| --- | --- |
| `src/pages/LoginPage.jsx` | 회원가입 링크를 `signupEnabled`일 때만 표시 |
| `src/pages/LoginPage.test.jsx` | 닫힘 테스트를 "링크 없음"으로 바꾸고, 확인 중 테스트 추가 |
| `src/pages/SignupPage.jsx` | 나이 확인 구역을 맨 앞으로, 닫힘 안내를 미리보기 문구로 |
| `src/pages/SignupPage.test.jsx` | 미리보기 문구·입력 가능 확인, 구역 순서 테스트 추가 |
| `proposal/20261221_auth_pages_redesign/login_*.png`, `signup_*.png` | 스크린샷 교체 (Git 제외 폴더) |

---

### Task 1: 로그인 — 가입이 열렸을 때만 회원가입 버튼

**Files:**
- Modify: `src/pages/LoginPage.jsx:81-87`
- Test: `src/pages/LoginPage.test.jsx:100-105`

- [ ] **Step 1: 실패하는 테스트로 바꾸기**

`src/pages/LoginPage.test.jsx`의 `describe('LoginPage 가입 링크', ...)` 안에서 두 번째 테스트(`'가입이 닫혀 있어도 회원가입으로 갈 수 있고, 계정 안내가 보인다'`, 100-105행)를 아래 두 테스트로 바꾼다.

```jsx
  it('가입이 닫혀 있으면 회원가입 링크 없이 계정 안내만 보인다', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ signupEnabled: false }) }))
    renderAt('/login')
    expect(await screen.findByText('계정은 마스터 관리자에게 요청해주세요')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull()
  })

  it('가입 여부를 확인하는 동안에는 회원가입 링크도 안내도 없다', () => {
    global.fetch = vi.fn(() => new Promise(() => {}))
    renderAt('/login')
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull()
    expect(screen.queryByText('계정은 마스터 관리자에게 요청해주세요')).toBeNull()
  })
```

첫 번째 테스트(`'가입이 열려 있으면 회원가입 링크, 약관 링크'`)는 그대로 둔다. 열림 상태를 이미 확인한다.

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: 새 두 테스트가 FAIL. 회원가입 링크가 항상 그려지므로 `queryByRole('link', { name: '회원가입' })`가 `null`이 아니다.

- [ ] **Step 3: 구현**

`src/pages/LoginPage.jsx`의 81-84행을 아래로 바꾼다.

```jsx
        <div className={styles.actions}>
          <button type="submit" className={ui.primaryBtn} disabled={busy}>로그인하기</button>
          {/* 가입이 열렸을 때만 보인다. 확인 중에도 signupEnabled는 false라 숨겨진다. */}
          {signupEnabled && <Link to="/signup" className={ui.secondaryBtn}>회원가입</Link>}
        </div>
```

85-87행의 안내(`!configLoading && !signupEnabled`)는 그대로 둔다.

- [ ] **Step 4: 테스트 통과 확인**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: 모든 테스트 PASS.

- [ ] **Step 5: 변경 확인 (커밋하지 않음)**

Run: `git diff --stat -- src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx`
개편 변경과 섞여 있으므로 커밋은 Task 3 뒤에 사용자에게 묻는다.

---

### Task 2: 회원가입 — 나이 확인을 맨 앞으로, 미리보기 안내

**Files:**
- Modify: `src/pages/SignupPage.jsx:52-53, 94-141`
- Test: `src/pages/SignupPage.test.jsx:37-46`, 새 테스트 1개

- [ ] **Step 1: 실패하는 테스트 작성**

`src/pages/SignupPage.test.jsx`의 첫 테스트(37-46행)를 아래로 바꾼다. 문구가 바뀌고, 입력이 실제로 되는지도 확인한다.

```jsx
  it('가입이 닫혀 있으면 미리보기 안내가 뜨고, 입력은 되지만 보낼 수 없다', async () => {
    mockApi({ enabled: false })
    renderPage()
    expect(await screen.findByText('미리보기 화면이에요. 회원가입은 아직 열리지 않았어요.')).toBeInTheDocument()
    await fillAll()
    expect(screen.getByLabelText('이메일')).toHaveValue('kim@x.com')
    const submit = screen.getByRole('button', { name: '준비 중' })
    expect(submit).toBeDisabled()
    fireEvent.submit(submit.closest('form'))
    expect(global.fetch).not.toHaveBeenCalledWith('/api/auth/signup', expect.anything())
  })
```

그리고 `'만 14세 미만이면 가입 대신 안내'` 테스트 바로 위에 아래 테스트를 추가한다.

```jsx
  it('구역 순서는 나이 확인 → 정보 입력 → 동의', async () => {
    renderPage()
    await screen.findByLabelText('만 14세 이상입니다')
    const legends = screen.getAllByRole('group').map(g => g.querySelector('legend').textContent)
    expect(legends).toEqual(['나이 확인', '정보 입력', '동의'])
  })
```

(`<fieldset>`은 `group` 역할이다. 폼 안에 다른 `fieldset`은 없다.)

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `npx vitest run src/pages/SignupPage.test.jsx`
Expected: 두 테스트가 FAIL. 첫 번째는 미리보기 문구를 찾지 못하고, 두 번째는 `['정보 입력', '나이 확인', '동의']`를 받는다.

- [ ] **Step 3: 안내 문구와 주석 바꾸기**

`src/pages/SignupPage.jsx` 52행 주석을 바꾼다.

```jsx
  // 가입이 닫혀 있는 동안은 내부 확인용 미리보기: 입력은 되고 보내기만 막는다. 서버도 닫혀 있으면 요청을 거절한다.
```

94행을 바꾼다.

```jsx
        {closed && <p role="status" className={ui.notice}>미리보기 화면이에요. 회원가입은 아직 열리지 않았어요.</p>}
```

- [ ] **Step 4: 나이 확인 구역을 맨 앞으로 옮기기**

134-141행의 나이 확인 `<fieldset>` 블록을 잘라내어, 안내 문구 줄 바로 다음이자 정보 입력 `<fieldset>`(96행) 바로 앞에 붙인다. 결과는 아래 순서다.

```jsx
        {closed && <p role="status" className={ui.notice}>미리보기 화면이에요. 회원가입은 아직 열리지 않았어요.</p>}

        <fieldset className={styles.section}>
          <legend className={ui.boxTitle}>나이 확인</legend>
          <label className={ui.check}>
            <input type="checkbox" checked={age14} onChange={e => setAge14(e.target.checked)} />
            만 14세 이상입니다
          </label>
          <button type="button" className={ui.linkBtn} onClick={() => setUnder14(true)}>만 14세 미만이에요</button>
        </fieldset>

        <fieldset className={styles.section}>
          <legend className={ui.boxTitle}>정보 입력</legend>
          {/* ... 이메일부터 숨은 칸까지 기존 내용 그대로 ... */}
        </fieldset>

        <fieldset className={styles.section}>
          <legend className={ui.boxTitle}>동의</legend>
          {/* ... 기존 내용 그대로 ... */}
        </fieldset>
```

정보 입력과 동의 구역의 내용, `toggleAll`, 제출 버튼은 바꾸지 않는다. 나이 확인 블록이 파일에 한 번만 있는지 확인한다.

- [ ] **Step 5: 테스트 통과 확인**

Run: `npx vitest run src/pages/SignupPage.test.jsx`
Expected: 모든 테스트 PASS (기존 9개 + 새 1개 = 10개).

- [ ] **Step 6: 변경 확인 (커밋하지 않음)**

Run: `git diff --stat -- src/pages/SignupPage.jsx src/pages/SignupPage.test.jsx`

---

### Task 3: 전체 테스트, 화면 확인, 스크린샷 교체

**Files:**
- Modify: `proposal/20261221_auth_pages_redesign/login_360.png`, `login_1440.png`, `signup_360.png`, `signup_1440.png`

- [ ] **Step 1: 전체 테스트**

Run: `npx vitest run`
Expected: 전부 PASS. 실패하면 Task 1·2에서 바꾼 문구(`회원가입은 준비 중이에요`)나 순서를 기대하는 다른 테스트가 있는지 `grep -rn "회원가입은 준비 중" src`로 찾아 고친다.

- [ ] **Step 2: 개발 서버 실행**

Run (백그라운드): `npm run dev`
로컬에서는 `SIGNUP_ENABLED`가 꺼져 있어 가입이 닫힌 상태로 보인다. Vite가 출력하는 주소(보통 `http://localhost:5173`)를 쓴다.

- [ ] **Step 3: 화면 확인과 스크린샷**

Chrome(claude-in-chrome)으로 아래를 확인하고, 각 화면을 360px·1440px 폭으로 찍어 같은 이름으로 덮어쓴다.

| 주소 | 확인할 것 | 파일 |
| --- | --- | --- |
| `/login` | 회원가입 버튼이 없고 "계정은 마스터 관리자에게 요청해주세요"만 보인다. 가로 스크롤 없음 | `login_360.png`, `login_1440.png` |
| `/signup` | 맨 위 미리보기 안내 → 나이 확인 → 정보 입력 → 동의. 입력 가능, 버튼 "준비 중" 비활성. 가로 스크롤 없음 | `signup_360.png`, `signup_1440.png` |

로그인 화면에서 버튼 하나가 빠져 박스 아래 여백이 어색하면 그 사실만 보고한다 (스타일 변경은 이 계획 범위 밖).

- [ ] **Step 4: 개발 서버 종료**

Step 2에서 띄운 프로세스만 종료한다.

- [ ] **Step 5: 커밋 방식 묻기**

사용자에게 묻는다: 개편 작업 전체와 이 변경을 한 커밋으로 할지, 개편을 먼저 커밋하고 이 변경을 따로 커밋할지. 답을 받기 전에는 커밋하지 않는다.
