import { render as rtlRender, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import RankingPage from './RankingPage'
import { SURVEY_URL } from '../constants/survey'
import { TestAuthProvider } from '../auth/AuthProvider'
import { TestClassPassProvider } from '../auth/ClassPassProvider'

const MEMBER = { id: 'p1', username: 'p', email: null, displayName: null, role: 'member' }

// 기본은 로그인한 회원. 공식 랭킹 버튼 노출 조건을 볼 때는 wrapper를 직접 준다.
function render(ui, options) {
  return rtlRender(ui, {
    wrapper: ({ children }) => <TestAuthProvider user={MEMBER}>{children}</TestAuthProvider>,
    ...options,
  })
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ranking" element={<RankingPage />} />
        <Route path="/result/:sessionId" element={<RankingPage />} />
        <Route path="/ranking/official" element={<div>공식 랭킹 화면</div>} />
        <Route path="/join-code" element={<div>팀코드 입력 화면</div>} />
        <Route path="/game" element={<div>메인 화면</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  global.fetch = vi.fn((url) => {
    if (url === '/api/rankings?category=stock&boardCount=6') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([
        { rank: 1, name: '정우성', className: '3반', teamCode: 'EF9012', character: 'tiger', stockValue: 172000, totalAssets: 300000, playerUuid: 'p1' },
      ]) })
    }
    if (url === '/api/rankings?category=realEstate&boardCount=6') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([
        { rank: 1, name: '한소희', className: '4반', teamCode: 'GH3456', character: 'toucan', realEstateValue: 90000, totalAssets: 250000, playerUuid: 'p2' },
      ]) })
    }
    if (url === '/api/rankings?category=netWorth&boardCount=6') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([
        { rank: 1, name: '순자산王', className: '2반', teamCode: 'NW0001', character: 'bear', netWorth: 123000, totalAssets: 90000, playerUuid: 'pnw' },
      ]) })
    }
    if (url === '/api/rankings?classId=class-1&category=stock') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([
        { rank: 1, name: '유아인', className: '1반', teamCode: 'IJ3456', character: 'wolf', stockValue: 88000, totalAssets: 150000, playerUuid: 'p5' },
      ]) })
    }
    if (url.startsWith('/api/results/')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({
        teamCode: 'AB1234',
        classId: 'class-1',
        className: '1반',
        // 서버는 항상 total_assets 내림차순으로만 정렬해 내려준다.
        players: [
          { rank: 1, name: '홍길동', className: '1반', teamCode: 'AB1234', character: 'fox', cash: 0, totalAssets: 50000, stockValue: 12000, realEstateValue: 8000, playerUuid: 'p3' },
          { rank: 2, name: '김철수', className: '1반', teamCode: 'AB1234', character: 'wolf', cash: 40000, totalAssets: 30000, stockValue: 99000, realEstateValue: 1000, playerUuid: 'p9' },
        ],
      }) })
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve([
      { rank: 1, name: '김민준', className: '1반', teamCode: 'AB1234', character: 'lion', totalAssets: 200000, playerUuid: 'p4' },
    ]) })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('RankingPage', () => {
  it('카카오톡으로 현재 결과의 고유 링크를 공유한다', async () => {
    vi.stubEnv('VITE_KAKAO_JS_KEY', 'test-kakao-key')
    const kakao = { isInitialized: vi.fn(() => false), init: vi.fn(), Share: { sendDefault: vi.fn() } }
    vi.stubGlobal('Kakao', kakao)
    renderAt('/result/session-1')
    await screen.findByText('홍길동')
    await userEvent.click(screen.getByRole('button', { name: '카카오톡 공유하기' }))
    expect(kakao.init).toHaveBeenCalledWith('test-kakao-key')
    expect(kakao.Share.sendDefault).toHaveBeenCalledWith(expect.objectContaining({
      objectType: 'text',
      link: {
        webUrl: `${window.location.origin}/result/session-1`,
        mobileWebUrl: `${window.location.origin}/result/session-1`,
      },
    }))
  })

  it('SDK가 없으면 공유 불가 안내를 표시한다', async () => {
    vi.stubGlobal('Kakao', undefined)
    renderAt('/result/session-1')
    await screen.findByText('홍길동')
    await userEvent.click(screen.getByRole('button', { name: '카카오톡 공유하기' }))
    expect(screen.getByRole('status')).toHaveTextContent('카카오톡 공유는 준비 중이에요')
  })

  it('일반 랭킹에는 결과 공유 버튼이 없다', async () => {
    renderAt('/ranking')
    await screen.findByText('김민준')
    expect(screen.queryByRole('button', { name: '카카오톡 공유하기' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '링크 복사하기' })).not.toBeInTheDocument()
  })

  it('비참가자는 하단 참여 버튼을 누르면 메인 화면으로 이동한다', async () => {
    sessionStorage.setItem('player_uuid', 'visitor')
    renderAt('/result/session-1')
    await userEvent.click(await screen.findByRole('button', { name: '게임에 참여하러 가기' }))
    expect(screen.getByText('메인 화면')).toBeInTheDocument()
  })

  it('결과 화면 오른쪽 상단에 카카오톡 공유·링크 복사 아이콘 버튼이 나란히 있다', async () => {
    renderAt('/result/session-1')
    await screen.findByText('홍길동')
    const kakao = screen.getByRole('button', { name: '카카오톡 공유하기' })
    const link = screen.getByRole('button', { name: '링크 복사하기' })
    expect(kakao).not.toHaveTextContent('카카오톡 공유하기')
    expect(kakao.parentElement).toBe(link.parentElement)
  })

  it('결과 화면 공유하기 버튼 오른쪽에 만족도 조사 링크가 새 탭으로 열린다', async () => {
    renderAt('/result/session-1')
    await screen.findByText('홍길동')
    const survey = screen.getByRole('link', { name: '만족도 조사' })
    expect(survey).toHaveAttribute('href', SURVEY_URL)
    expect(survey).toHaveAttribute('target', '_blank')
    expect(survey.previousElementSibling).toBe(screen.getByRole('button', { name: '링크 복사하기' }))
  })

  it('내 결과가 있는 결과 화면에서는 만족도 조사 오른쪽에 경제적 잠재력 유형 버튼이 보이고 보고서로 이동한다', async () => {
    sessionStorage.setItem('player_uuid', 'p3')
    render(
      <MemoryRouter initialEntries={['/result/session-1']}>
        <Routes>
          <Route path="/result/:sessionId" element={<RankingPage />} />
          <Route path="/result/:sessionId/report" element={<div>보고서 화면</div>} />
        </Routes>
      </MemoryRouter>
    )
    const btn = await screen.findByRole('button', { name: '경제적 잠재력 유형' })
    expect(btn.previousElementSibling).toBe(screen.getByRole('link', { name: '만족도 조사' }))
    await userEvent.click(btn)
    expect(screen.getByText('보고서 화면')).toBeInTheDocument()
  })

  it('공유 링크로 들어와 내 결과가 없으면 경제적 잠재력 유형 버튼이 없다', async () => {
    sessionStorage.setItem('player_uuid', 'someone-else')
    renderAt('/result/session-1')
    await screen.findByText('홍길동')
    expect(screen.queryByRole('button', { name: '경제적 잠재력 유형' })).not.toBeInTheDocument()
  })

  it('일반 랭킹에는 만족도 조사 버튼이 없다', async () => {
    renderAt('/ranking')
    await screen.findByText('김민준')
    expect(screen.queryByRole('link', { name: '만족도 조사' })).not.toBeInTheDocument()
  })

  it('링크 복사하기를 누르면 결과 페이지 주소를 복사하고, 성공 안내 문구는 띄우지 않는다', async () => {
    const writeText = vi.fn().mockResolvedValue()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderAt('/result/session-1')
    await screen.findByText('홍길동')
    await userEvent.click(screen.getByRole('button', { name: '링크 복사하기' }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/result/session-1`)
    expect(screen.queryByText('링크가 복사됐어요')).not.toBeInTheDocument()
  })

  it('홈 진입(sessionId 없음)에서는 총자산/주식/부동산 3개 탭만 보이고 전체/수업/팀 서브탭은 없다', async () => {
    renderAt('/ranking')
    await screen.findByText('김민준')
    expect(screen.getByText('총자산')).toBeInTheDocument()
    expect(screen.getByText('주식')).toBeInTheDocument()
    expect(screen.getByText('부동산')).toBeInTheDocument()
    expect(screen.getByText('순자산')).toBeInTheDocument()
    expect(screen.queryByText('전체')).toBeNull()
    expect(screen.queryByText('수업')).toBeNull()
    expect(screen.queryByText('팀')).toBeNull()
  })

  it('결과등록 후 진입(sessionId 있음)에서는 총자산/주식/부동산 탭 아래에 전체/수업/팀 서브탭이 보인다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    expect(screen.getByText('총자산')).toBeInTheDocument()
    expect(screen.getByText('주식')).toBeInTheDocument()
    expect(screen.getByText('부동산')).toBeInTheDocument()
    expect(screen.getByText('수업')).toBeInTheDocument()
    expect(screen.getByText('팀')).toBeInTheDocument()
  })

  it('결과등록 후 진입(sessionId 있음)에서는 기본으로 팀 순위를 보여준다', async () => {
    renderAt('/result/session-1')
    expect(await screen.findByText('홍길동')).toBeInTheDocument()
    expect(screen.queryByText('김민준')).toBeNull()
  })

  it('홈 진입(sessionId 없음)에서는 기본으로 전체 순위를 보여준다', async () => {
    renderAt('/ranking')
    expect(await screen.findByText('김민준')).toBeInTheDocument()
  })

  it('주식 탭 선택 시 /api/rankings?category=stock을 호출한다', async () => {
    renderAt('/ranking')
    await userEvent.click(screen.getByText('주식'))
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/rankings?category=stock&boardCount=6')
    })
    expect(await screen.findByText('정우성')).toBeInTheDocument()
  })

  it('부동산 탭 선택 시 /api/rankings?category=realEstate를 호출한다', async () => {
    renderAt('/ranking')
    await userEvent.click(screen.getByText('부동산'))
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/rankings?category=realEstate&boardCount=6')
    })
    expect(await screen.findByText('한소희')).toBeInTheDocument()
  })

  it('홈 진입에서 순자산 탭이 보이고 선택 시 /api/rankings?category=netWorth를 호출한다', async () => {
    renderAt('/ranking')
    await screen.findByText('김민준')
    await userEvent.click(screen.getByText('순자산'))
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/rankings?category=netWorth&boardCount=6')
    })
    expect(await screen.findByText('순자산王')).toBeInTheDocument()
  })

  it('팀 탭에서 순자산을 선택하면 현금+주식+부동산 합 기준으로 재정렬되고 등수도 다시 매겨진다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    await userEvent.click(screen.getByText('팀'))
    await userEvent.click(screen.getByText('순자산'))

    // 홍길동 순자산 20,000 / 김철수 순자산 140,000 → 김철수 1위 (총자산 순서와 반대)
    await waitFor(() => expect(screen.getByText('140,000원')).toBeInTheDocument())
    const rows = [...document.querySelectorAll('[class*="row"]')]
      .map(el => el.textContent)
      .filter(t => t.includes('위'))
    const kimIdx = rows.findIndex(t => t.includes('김철수'))
    const hongIdx = rows.findIndex(t => t.includes('홍길동'))
    expect(kimIdx).toBeGreaterThanOrEqual(0)
    expect(kimIdx).toBeLessThan(hongIdx)
    expect(rows[kimIdx]).toContain('1위')
    expect(rows[hongIdx]).toContain('2위')
  })

  it('수업 탭을 선택하면 내 세션의 classId로 /api/rankings를 호출한다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    await userEvent.click(screen.getByText('수업'))
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/rankings?classId=class-1')
    })
  })

  it('수업 탭 + 주식 탭을 함께 선택하면 classId와 category를 함께 요청한다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    await userEvent.click(screen.getByText('수업'))
    await userEvent.click(screen.getByText('주식'))
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/rankings?classId=class-1&category=stock')
    })
    expect(await screen.findByText('유아인')).toBeInTheDocument()
  })

  it('팀 탭에서 주식을 선택하면 주식 가치 기준으로 행이 재정렬되고 등수도 다시 매겨진다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    await userEvent.click(screen.getByText('팀'))
    await userEvent.click(screen.getByText('주식'))

    await waitFor(() => expect(screen.getByText('99,000원')).toBeInTheDocument())
    const rows = [...document.querySelectorAll('[class*="row"]')]
      .map(el => el.textContent)
      .filter(t => t.includes('위'))
    // 김철수(주식 99,000) 1위, 홍길동(주식 12,000) 2위 — 총자산 순서(홍길동 먼저)와 반대
    const kimIdx = rows.findIndex(t => t.includes('김철수'))
    const hongIdx = rows.findIndex(t => t.includes('홍길동'))
    expect(kimIdx).toBeGreaterThanOrEqual(0)
    expect(kimIdx).toBeLessThan(hongIdx)
    expect(rows[kimIdx]).toContain('1위')
    expect(rows[hongIdx]).toContain('2위')
  })

  it('팀 탭에서는 카테고리와 무관하게 /api/results/:sessionId를 호출하고 선택된 카테고리 값을 보여준다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    await userEvent.click(screen.getByText('팀'))
    await userEvent.click(screen.getByText('주식'))
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/results/session-1')
    })
    expect(await screen.findByText('12,000원')).toBeInTheDocument()
  })

  it('홈 진입(sessionId 없음)에서는 나의 기록(pinned row)이 보이지 않는다', async () => {
    renderAt('/ranking')
    expect(await screen.findByText('김민준')).toBeInTheDocument()
    expect(screen.queryByTestId('pinned-row')).toBeNull()
    expect(screen.queryByTestId('pinned-row-empty')).toBeNull()
  })

  it('홈 진입(sessionId 없음)에서는 뒤로가기 버튼이 보인다', async () => {
    renderAt('/ranking')
    await screen.findByText('김민준')
    expect(screen.getByLabelText('뒤로 가기')).toBeInTheDocument()
  })

  it('결과등록 후 진입(sessionId 있음)에서는 뒤로가기 버튼이 보이지 않는다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    expect(screen.queryByLabelText('뒤로 가기')).not.toBeInTheDocument()
  })

  it('결과등록 후 진입(sessionId 있음)에서는 처음으로 버튼이 보인다', async () => {
    renderAt('/result/session-1')
    await waitFor(() => expect(screen.getByText('전체')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: '처음으로' })).toBeInTheDocument()
  })

  it('처음으로 버튼을 누르면 게임 시작 화면(/game)으로 이동한다', async () => {
    renderAt('/result/session-1')
    await userEvent.click(await screen.findByRole('button', { name: '처음으로' }))
    expect(screen.getByText('메인 화면')).toBeInTheDocument()
  })

  it('플레이어 행 클릭 시 관리자 수정화면과 동일한 읽기전용 상세보기를 연다', async () => {
    renderAt('/ranking')
    await userEvent.click(await screen.findByText('김민준'))
    expect(screen.getByText('‹ 뒤로')).toBeInTheDocument()
    expect(screen.queryByTestId('edit-job')).not.toBeInTheDocument()
    expect(screen.queryByTestId('edit-cash')).not.toBeInTheDocument()
  })

  it('상세보기에서 뒤로 버튼 클릭 시 닫힌다', async () => {
    renderAt('/ranking')
    await userEvent.click(await screen.findByText('김민준'))
    await userEvent.click(screen.getByText('‹ 뒤로'))
    expect(screen.queryByText('‹ 뒤로')).not.toBeInTheDocument()
  })

  it('랭킹 상세 자산 화면 오른쪽 상단의 보고서 버튼을 누르면 그 플레이어의 경제적 잠재력 유형 보고서로 이동한다', async () => {
    // 연결이 끊겨 이 기기에 내 기록이 없는 경우
    sessionStorage.setItem('player_uuid', 'lost-device')
    function ReportProbe() {
      const { search, pathname } = useLocation()
      return <div>보고서 {pathname}{search}</div>
    }
    render(
      <MemoryRouter initialEntries={['/result/session-1']}>
        <Routes>
          <Route path="/result/:sessionId" element={<RankingPage />} />
          <Route path="/result/:sessionId/report" element={<ReportProbe />} />
        </Routes>
      </MemoryRouter>
    )
    await userEvent.click(await screen.findByText('홍길동'))
    await userEvent.click(screen.getByRole('button', { name: '경제적 잠재력 유형 보고서' }))
    expect(screen.getByText('보고서 /result/session-1/report?player=p3')).toBeInTheDocument()
  })
})

describe('공식 랭킹 연결', () => {
  it('회원도 입장권도 없으면 공식 랭킹 버튼을 숨긴다', async () => {
    rtlRender(
      <TestAuthProvider user={null}>
        <TestClassPassProvider classPass={null}>
          <MemoryRouter initialEntries={['/ranking']}>
            <Routes><Route path="/ranking" element={<RankingPage />} /></Routes>
          </MemoryRouter>
        </TestClassPassProvider>
      </TestAuthProvider>
    )
    await screen.findByText('랭킹')
    expect(screen.queryByRole('button', { name: '공식 랭킹 보러가기' })).toBeNull()
  })

  it('입장권만 있어도 공식 랭킹 버튼이 보인다', async () => {
    rtlRender(
      <TestAuthProvider user={null}>
        <TestClassPassProvider classPass={{ classId: 'c1', expiresAt: 'x' }}>
          <MemoryRouter initialEntries={['/ranking']}>
            <Routes><Route path="/ranking" element={<RankingPage />} /></Routes>
          </MemoryRouter>
        </TestClassPassProvider>
      </TestAuthProvider>
    )
    expect(await screen.findByRole('button', { name: '공식 랭킹 보러가기' })).toBeInTheDocument()
  })

  it('홈 랭킹에 공식 랭킹 보러가기 버튼이 있고 누르면 이동한다', async () => {
    renderAt('/ranking')
    await userEvent.click(await screen.findByRole('button', { name: '공식 랭킹 보러가기' }))
    expect(await screen.findByText('공식 랭킹 화면')).toBeInTheDocument()
  })

  it('대회 게임 결과 화면에서는 범위 탭이 "대회"이고 누르면 그 대회의 공식 랭킹으로 간다', async () => {
    const original = global.fetch
    global.fetch = vi.fn(url => {
      if (url.startsWith('/api/results/')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          teamCode: 'AB1234', classId: 'contest-1', className: '2026 시즌1', classKind: 'official',
          players: [{ rank: 1, name: '박병윤', character: 'fox', totalAssets: 1, playerUuid: 'me', officialPlayerId: 'op1' }],
        }) })
      }
      return original(url)
    })
    sessionStorage.setItem('player_uuid', 'me')

    renderAt('/result/s1')
    await userEvent.click(await screen.findByRole('button', { name: '대회' }))
    expect(await screen.findByText('공식 랭킹 화면')).toBeInTheDocument()
  })

  it('결과 화면에서 내 officialPlayerId를 대회별로 기억한다', async () => {
    const original = global.fetch
    global.fetch = vi.fn(url => {
      if (url.startsWith('/api/results/')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          teamCode: 'AB1234', classId: 'contest-1', className: '2026 시즌1', classKind: 'official',
          players: [{ rank: 1, name: '박병윤', character: 'fox', totalAssets: 1, playerUuid: 'me', officialPlayerId: 'op1' }],
        }) })
      }
      return original(url)
    })
    sessionStorage.setItem('player_uuid', 'me')
    localStorage.removeItem('official_player_ids')

    renderAt('/result/s1')
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('official_player_ids'))).toEqual({ 'contest-1': 'op1' }),
    )
  })
})

describe('진행 방식(5판/6판) 랭킹', () => {
  it('공식 랭킹 버튼은 글자 대신 아이콘만 보여 준다', async () => {
    renderAt('/ranking')
    const btn = await screen.findByRole('button', { name: '공식 랭킹 보러가기' })
    expect(btn).toHaveTextContent('')
  })

  it('탭 아래 체크박스로 5판을 고르면 5판 순위를 조회하고 부동산 탭을 숨긴다', async () => {
    renderAt('/ranking')
    expect(await screen.findByRole('checkbox', { name: '6판' })).toBeChecked()
    expect(screen.getByText('부동산')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: '5판' }))
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/rankings?boardCount=5'))
    expect(screen.getByRole('checkbox', { name: '5판' })).toBeChecked()
    expect(screen.queryByText('부동산')).not.toBeInTheDocument()
  })

  it('5판 게임 결과 화면의 팀 범위에서는 부동산 탭이 없고 체크박스도 보이지 않는다', async () => {
    const original = global.fetch
    global.fetch = vi.fn(url => (url.startsWith('/api/results/')
      ? Promise.resolve({ ok: true, json: () => Promise.resolve({ classId: 'class-5', boardCount: 5, players: [] }) })
      : original(url)))
    renderAt('/result/session-5')
    await waitFor(() => expect(screen.queryByText('부동산')).not.toBeInTheDocument())
    expect(screen.queryByRole('checkbox', { name: '5판' })).not.toBeInTheDocument()
    // 전체 범위로 바꾸면 내 게임과 같은 5판 순위부터 보여 준다.
    await userEvent.click(screen.getByText('전체'))
    expect(await screen.findByRole('checkbox', { name: '5판' })).toBeChecked()
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/rankings?boardCount=5'))
  })
})
