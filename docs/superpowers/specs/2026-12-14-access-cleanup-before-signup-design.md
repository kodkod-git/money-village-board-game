# 가입 전 권한 정리 설계 (회원가입 제안 A단계)

- 작성일: 2026-12-14
- 근거: `proposal/20261214_signup_and_security_followup.md` 3장, 1-B 설계(`2026-12-10-site-lock-class-pass-1b-design.md`)
- 전제: 1-A(통합 `users`, 세션 쿠키 `mv_session`), 1-B(사이트 잠금, 학생 입장권 `mv_class_pass`, `accessPolicy.js`)가 배포되어 있다.

## 1. 목표와 결정 사항

2단계에서 가입을 열면 누구나 `member`가 된다. 지금 정책은 "로그인한 회원이면 역할과 관계없이 통과"라서, 가입만 하면 방을 만들고, 수업 방 목록·참가자를 보고, 대회 실명 확인(`players/resolve`)을 부를 수 있다. 가입을 열기 전에 게임 기능을 **교사 이상 또는 그 수업의 입장권**으로 좁힌다.

| 항목 | 결정 |
| --- | --- |
| 일반 회원(member) 권한 | 홈페이지 + 랭킹. 게임 진행·방 만들기는 교사 이상, 학생은 입장권 |
| 입장권 즉시 회수(제안서 7장) | 이번 범위에서 뺀다. 피해가 그 수업·그날 하루로 한정되므로, 실제로 QR 유출 문제가 생기면 제안서 7장 설계대로 추가한다 |
| 회원이 상단 메뉴 "보드게임"을 누를 때 | 게임 첫 화면(`/game`)은 열어 둔다. "시작하기" 다음 화면(`/join-code`)부터 막고 안내를 보여 준다 |
| 구현 방식 | 정책 게이트와 `canUseClass`를 함께 바꾼다. 소켓 `join-room`은 게이트를 거치지 않으므로 게이트만 바꾸면 구멍이 남는다 |

DB 변경과 환경변수 추가는 없다.

## 2. 서버 (`server/auth/accessPolicy.js`)

### 2.1 정책 등급

정책 표의 `classOrMember` 8줄을 모두 `classOrTeacher`로 바꾼다.

| 메서드 | 경로 |
| --- | --- |
| POST | `/api/rooms` |
| GET | `/api/rooms` |
| GET | `/api/rooms/:code` |
| GET | `/api/rooms/:code/kind` |
| POST | `/api/rooms/:code/submit` |
| GET | `/api/rooms/:code/join-link` |
| GET | `/api/classes/:classId/kind` |
| POST | `/api/contests/:classId/players/resolve` |

게이트(`createAccessGate`)의 `classOrTeacher` 처리:

1. `req.user`가 교사 이상이면 통과
2. 아니면 `req.classPass`가 있으면 통과 (어느 수업인지는 라우트가 `canUseClass`로 확인)
3. 로그인한 회원인데 입장권이 없으면 403 `FORBIDDEN`
4. 둘 다 없으면 401 `AUTH_REQUIRED`

서버에서 `classOrMember` 등급은 없어진다.

### 2.2 수업 범위 확인

```js
// identity: req 또는 socket.data ({ user, classPass })
export function canUseClass(identity, classId, now = Date.now()) {
  if (identity?.user && roleAtLeast(identity.user.role, 'teacher')) return true
  return passCovers(identity?.classPass, classId, now)
}
```

- 회원(member)은 입장권이 있을 때만, 그 입장권의 수업에서만 통과한다.
- `classId`가 없는 자유 게임 방은 `passCovers`가 항상 `false`이므로 교사 이상만 쓸 수 있다.
- `canWatchClass`는 `canUseClass`와 규칙이 같아지므로 지운다. `server/index.js`의 `watch-class-rooms` 소켓 이벤트는 `canUseClass`를 쓴다.
- `server/index.js`에서 `canUseClass`를 부르는 곳(라우트 8곳, 소켓 `join-room`)은 코드를 바꾸지 않아도 새 규칙을 따른다.

### 2.3 라우트 점검 결과

2026-12-14 기준 `server/index.js`와 하위 라우터를 모두 훑은 결과:

- 정책 표에 없어 기본값 `member`가 걸리는 API는 없다. 모든 라우트가 public, 2.1의 8줄, `/api/admin`(teacher) 가운데 하나에 해당한다.
- `/api/auth/me/password`, `/api/auth/me/email`은 public 접두사(`/api/auth`) 아래에 있지만 라우터 안에서 `requireRole('member')`로 확인한다. 회원 본인 기능이므로 그대로 둔다.
- 소켓 이벤트 `update-player-state`, `update-room-prices`, `kick-player`, `character-preview`는 `join-room`을 통과해 이미 방에 들어간 소켓에서만 동작한다. `join-room`을 막으면 충분하다.

## 3. 화면

### 3.1 잠금 등급 (`src/auth/RouteGate.jsx`)

| 등급 | 통과 조건 | 적용 화면 (`src/App.jsx`) |
| --- | --- | --- |
| `member` (그대로) | 로그인 | 홈페이지(`/`, `/about`, `/curriculum`, `/contact`), `/ranking` |
| `classOrMember` (그대로) | 로그인 또는 입장권 | `/game`, `/ranking/official` |
| `classOrTeacher` (새로) | 교사 이상 또는 입장권 | `/join-code`, `/select`, `/lobby`, `/team/:code`, `/team/:code/individual` |

- `classOrTeacher`도 `classOrMember`처럼 입장권 확인(`passLoading`)이 끝날 때까지 아무것도 그리지 않는다.
- `JoinGate`(`/join`)의 안쪽 잠금을 `classOrTeacher`로 바꾼다. 로그인한 회원이 유효한 QR을 찍으면 입장권이 발급되어 학생처럼 통과한다. 보호자 휴대폰으로 아이가 참여하는 경우가 그대로 된다.
- `JoinGate`의 `if (error && !user)`를 `if (error && !isStaffRole(user?.role))`로 바꾼다. 회원이 만료된 QR을 찍었을 때도 오류 안내가 보이게 하기 위해서다.
- 파일 위쪽 주석의 등급 설명을 세 등급으로 갱신한다.

### 3.2 막혔을 때 보이는 화면

| 상태 | 화면 |
| --- | --- |
| 로그인 안 함, 입장권 없음 | 기존 `JoinRequired` ("수업 QR이 필요해요" + "선생님이신가요? 로그인") |
| 회원(member), 입장권 없음 | 새 `MemberGameNotice` |

`MemberGameNotice` (`RouteGate.jsx` 안, `JoinRequired`와 같은 스타일):

- 제목: "게임은 수업에서 참여해요"
- 본문: "선생님이 보여 주는 QR을 찍으면 게임에 들어갈 수 있어요"
- 버튼: "랭킹 보기"(`/ranking`), "홈으로"(`/`)
- 이미 로그인한 상태이므로 로그인 링크는 넣지 않는다.

### 3.3 바꾸지 않는 것

- `LandingPage`(`/game`): 코드 그대로. "시작하기"를 누르면 `/join-code`로 가고, 회원은 거기서 `MemberGameNotice`를 본다.
- 랭킹 이름 마스킹: 지금처럼 `isStaff` 기준. 회원에게는 가린 이름이 보인다.

## 4. 테스트

### 4.1 서버 (`server/auth/accessPolicy.test.js`)

- **전체 라우트 기대 등급 표**: 2.3에서 확인한 모든 `/api` 라우트의 (메서드, 예시 경로, 기대 등급)을 표로 두고 `accessLevelFor` 결과와 비교한다. 새 라우트를 추가할 때 이 표에도 넣게 해서, 등록하지 않은 라우트가 기본값 `member`로 떨어지는 일을 리뷰에서 드러낸다.
- `canUseClass`:
  - 교사·마스터 → `true` (입장권 없어도, `classId`가 없어도)
  - 회원 + 입장권 없음 → `false`
  - 회원 + 그 수업 입장권 → `true`, 다른 수업 입장권 → `false`
  - 입장권만 있음, `classId` 없음(자유 게임 방) → `false`
  - 만료된 입장권 → `false`
- 게이트(`classOrTeacher`): 교사 → 통과, 회원 → 403, 회원 + 입장권 → 통과, 입장권만 → 통과, 아무것도 없음 → 401.
- 소켓 `join-room`, `watch-class-rooms`는 `server/index.js` 안에 있고 따로 된 소켓 테스트가 없다. 두 이벤트 모두 `canUseClass`만으로 판단하므로 위 `canUseClass` 테스트로 확인한다.

### 4.2 화면

- `src/auth/RouteGate.test.jsx`: `classOrTeacher` 등급에서 교사 → 내용, 회원 → `MemberGameNotice`, 회원 + 입장권 → 내용, 입장권만 → 내용, 비로그인 → `JoinRequired`. `JoinGate`에서 회원이 만료 QR을 찍으면 오류 안내.
- `src/App.test.jsx`: 회원이 `/join-code`에 들어가면 `MemberGameNotice`, `/game`과 `/ranking`은 원래 화면.

## 5. 배포

- 지금 회원은 모두 마스터가 만든 교사 이상이므로 기존 사용자에게 바뀌는 점은 없다. 2단계(가입 공개)보다 먼저 배포한다.
- 배포 후 확인:
  1. 교사 로그인 → 방 만들기 → 게임 한 판 → 결과 제출
  2. 학생 QR(수업·팀)로 입장 → 게임 진행
  3. 교사 화면의 수업 방 목록이 실시간으로 갱신되는지(`watch-class-rooms`)
  4. 대회 수업에서 학생 실명 입력(`players/resolve`)

## 6. 범위 밖

- 입장권 즉시 회수(제안서 7장): 1장 결정대로 미룬다.
- 1-C 이메일 인증·비밀번호 재설정(제안서 4장), 2단계 회원가입(5장), CSP(6장): 각각 따로 설계한다.
- 교사 신청 표시 등 회원 관리 화면 변경: 2단계에서 다룬다.
