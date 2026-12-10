import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, it, expect, vi, afterEach } from 'vitest'

const DEFAULT_PLAYERS = [{ name: '철수', character: 'Adventurer-강아지', isHost: true, socketId: 's1' }]
let mockRoomUpdatePlayers = DEFAULT_PLAYERS

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('socket.io-client', () => {
  const socket = {
    on: vi.fn((ev, cb) => {
      if (ev === 'room-updated') {
        cb({ players: mockRoomUpdatePlayers })
      }
    }),
    off: vi.fn(),
    emit: vi.fn(),
    connected: true,
    id: 's1',
  }
  return { io: vi.fn(() => socket) }
})

import { io } from 'socket.io-client'
import { SocketProvider } from '../contexts/SocketContext'
import Team from './Team'

function renderTeam({ initialEntries = ['/team/ABC123'], initialIndex } = {}) {
  return render(
    <SocketProvider>
      <MemoryRouter initialEntries={initialEntries} initialIndex={initialIndex}>
        <Routes><Route path="/team/:code" element={<Team />} /></Routes>
      </MemoryRouter>
    </SocketProvider>
  )
}

describe('Team', () => {
  afterEach(() => {
    mockRoomUpdatePlayers = DEFAULT_PLAYERS
    sessionStorage.clear()
    mockNavigate.mockClear()
  })

  it('shows the team code', () => {
    renderTeam()
    expect(screen.getByText(/ABC123/)).toBeInTheDocument()
  })

  it('화면 제목이 "팀 화면"이다 ("팀 만들기" 아님)', () => {
    renderTeam()
    expect(screen.getByRole('heading', { name: '팀 화면' })).toBeInTheDocument()
    expect(screen.queryByText('팀 만들기')).toBeNull()
  })

  it('shows joined player names', () => {
    renderTeam()
    expect(screen.getByText('철수')).toBeInTheDocument()
  })

  it('방장이 아니어도 QR 코드가 보인다', () => {
    mockRoomUpdatePlayers = [
      { name: '영희', character: 'Guardian-판다', isHost: true, socketId: 's2' },
      { name: '철수', character: 'Adventurer-강아지', isHost: false, socketId: 's1' },
    ]
    renderTeam()
    expect(screen.getByText('QR 코드')).toBeInTheDocument()
  })

  it('내 카드만 클릭 가능하고, 다른 팀원 카드는 클릭할 수 없다', () => {
    mockRoomUpdatePlayers = [
      { name: '철수', character: 'Adventurer-강아지', isHost: true, socketId: 's1' },
      { name: '영희', character: 'Guardian-판다', isHost: false, socketId: 's2' },
    ]
    renderTeam()
    const myCard = screen.getByText('철수').closest('[role]')
    const otherCard = screen.getByText('영희').closest('[role]')
    expect(myCard).toHaveAttribute('role', 'button')
    expect(otherCard).toBeNull()
  })

  it('소켓이 재연결되면 저장된 프로필로 join-room을 다시 보낸다', () => {
    renderTeam()
    const socket = io()
    const [, connectHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'connect')

    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: true,
    }))
    sessionStorage.setItem('player_uuid', 'p1')
    socket.emit.mockClear()

    connectHandler()

    expect(socket.emit).toHaveBeenCalledWith('join-room', {
      code: 'ABC123', name: '철수', affiliation: '', character: 'Adventurer-강아지', isHost: true, playerUuid: 'p1', officialPlayerId: null,
    }, expect.any(Function))
  })

  it('재연결 시 저장된 officialPlayerId를 join-room에 함께 보낸다', () => {
    renderTeam()
    const socket = io()
    const [, connectHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'connect')

    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: true, officialPlayerId: 'op1',
    }))
    sessionStorage.setItem('player_uuid', 'p1')
    socket.emit.mockClear()

    connectHandler()

    expect(socket.emit).toHaveBeenCalledWith('join-room', expect.objectContaining({
      code: 'ABC123', playerUuid: 'p1', officialPlayerId: 'op1',
    }), expect.any(Function))
  })

  it('저장된 프로필의 방 코드가 다르면 재연결 시 join-room을 보내지 않는다', () => {
    renderTeam()
    const socket = io()
    const [, connectHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'connect')

    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'OTHER1', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: true,
    }))
    sessionStorage.setItem('player_uuid', 'p1')
    socket.emit.mockClear()

    connectHandler()

    expect(socket.emit).not.toHaveBeenCalledWith('join-room', expect.anything())
  })

  it('추방당하면 안내 모달을 띄우고, 확인을 눌러야 저장된 프로필로 로비로 이동한다', async () => {
    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '경영학과', isHost: false, classId: 'class-1',
    }))
    renderTeam()
    const socket = io()
    const [, kickedHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'you-were-kicked')

    act(() => kickedHandler())

    expect(screen.getByText(/내보냈어요|강퇴/)).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: '확인' }))

    expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('/lobby?'))
    const [calledWith] = mockNavigate.mock.calls.at(-1)
    expect(calledWith).toContain('classId=class-1')
    expect(calledWith).toContain('name=%EC%B2%A0%EC%88%98')
    expect(calledWith).toContain('character=Adventurer-%EA%B0%95%EC%95%84%EC%A7%80')
  })

  it('처음으로 돌아가는 아이콘 버튼은 더 이상 없다', () => {
    renderTeam()
    expect(screen.queryByLabelText('팀 나가기')).toBeNull()
  })

  it('뒤로가기 버튼을 누르면 바로 나가지 않고 확인 팝업이 뜬다', () => {
    renderTeam()
    fireEvent.click(screen.getByRole('button', { name: '뒤로 가기' }))
    expect(screen.getByText(/현재 방을 나가시겠습니까/)).toBeInTheDocument()
    const socket = io()
    expect(socket.emit).not.toHaveBeenCalledWith('leave-room')
  })

  it('확인 팝업에서 취소를 누르면 방에 남는다', () => {
    renderTeam()
    fireEvent.click(screen.getByRole('button', { name: '뒤로 가기' }))
    fireEvent.click(screen.getByText('취소'))
    expect(screen.queryByText(/현재 방을 나가시겠습니까/)).toBeNull()
    const socket = io()
    expect(socket.emit).not.toHaveBeenCalledWith('leave-room')
  })

  it('확인 팝업에서 나가기를 누르면 leave-room을 emit하고 캐릭터 선택 화면으로 돌아간다', () => {
    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: true, classId: 'class-1',
    }))
    renderTeam()
    fireEvent.click(screen.getByRole('button', { name: '뒤로 가기' }))
    fireEvent.click(screen.getByText('나가기'))

    const socket = io()
    expect(socket.emit).toHaveBeenCalledWith('leave-room')
    // 히스토리가 없는(단독 마운트) 경우 저장된 프로필로 캐릭터 선택을 새로 연다.
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('/select?'),
      { replace: true },
    )
    const [calledWith] = mockNavigate.mock.calls.at(-1)
    expect(calledWith).toContain('name=%EC%B2%A0%EC%88%98')
    expect(calledWith).toContain('classId=class-1')
    // 팀 화면으로도, 로비로도 돌아가지 않는다(무한 루프 방지).
    expect(mockNavigate).not.toHaveBeenCalledWith(expect.stringContaining('/lobby'))
    expect(mockNavigate).not.toHaveBeenCalledWith(expect.stringContaining('/team/'))
  })

  it('브라우저 히스토리가 있으면 나가기 시 뒤로가기(pop)로 캐릭터 선택으로 돌아간다', () => {
    renderTeam({ initialEntries: ['/select?name=철수', '/team/ABC123'], initialIndex: 1 })
    fireEvent.click(screen.getByRole('button', { name: '뒤로 가기' }))
    fireEvent.click(screen.getByText('나가기'))

    expect(mockNavigate).toHaveBeenCalledWith(-1)
  })

  it('로비로 돌아갈 때 저장된 officialPlayerId를 URL에 유지한다', async () => {
    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: false, classId: 'class-1', officialPlayerId: 'op-7',
    }))
    renderTeam()
    const socket = io()
    const [, kickedHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'you-were-kicked')
    act(() => kickedHandler())
    await userEvent.click(screen.getByRole('button', { name: '확인' }))

    const [calledWith] = mockNavigate.mock.calls.at(-1)
    expect(calledWith).toContain('/lobby?')
    expect(calledWith).toContain('officialPlayerId=op-7')
  })

  it('캐릭터 선택으로 돌아갈 때도 저장된 officialPlayerId를 URL에 유지한다', () => {
    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: true, classId: 'class-1', officialPlayerId: 'op-7',
    }))
    renderTeam()
    fireEvent.click(screen.getByRole('button', { name: '뒤로 가기' }))
    fireEvent.click(screen.getByText('나가기'))

    const [calledWith] = mockNavigate.mock.calls.at(-1)
    expect(calledWith).toContain('/select?')
    expect(calledWith).toContain('officialPlayerId=op-7')
  })

  it('방장이 나가서 방이 삭제되면 alert 없이 안내 모달을 띄우고, 확인 시 로비로 이동한다', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    sessionStorage.setItem('player_profile', JSON.stringify({
      code: 'ABC123', name: '영희', character: 'Guardian-판다', affiliation: '', isHost: false, classId: 'class-1',
    }))
    renderTeam()
    const socket = io()
    const [, closedHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'room-closed')

    act(() => closedHandler())

    expect(alertSpy).not.toHaveBeenCalled()
    expect(screen.getByText('방이 사라졌어요')).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: '확인' }))

    expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('/lobby?'))
    const [calledWith] = mockNavigate.mock.calls.at(-1)
    expect(calledWith).toContain('classId=class-1')
    alertSpy.mockRestore()
  })

  describe('결과 등록 등으로 방이 이미 사라진 뒤 재접속한 경우', () => {
    const PROFILE = { code: 'ABC123', name: '철수', character: 'Adventurer-강아지', affiliation: '', isHost: false, classId: 'class-1' }
    const originalFetch = global.fetch

    function mockRoomGone(sessionId) {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ error: 'Room not found', sessionId }),
      })
    }

    afterEach(() => { global.fetch = originalFetch })

    it('결과가 이미 등록됐으면 안내 후 그 팀의 결과(랭킹) 화면으로 보낸다', async () => {
      sessionStorage.setItem('player_profile', JSON.stringify(PROFILE))
      mockRoomGone('session-1')
      renderTeam()

      expect(await screen.findByText('이미 결과가 등록되었어요')).toBeInTheDocument()
      expect(mockNavigate).not.toHaveBeenCalled()

      await userEvent.click(screen.getByRole('button', { name: '랭킹 보기' }))

      expect(mockNavigate).toHaveBeenCalledWith('/result/session-1')
    })

    it('없어진 방에는 join-room을 다시 보내지 않는다', async () => {
      sessionStorage.setItem('player_profile', JSON.stringify(PROFILE))
      mockRoomGone('session-1')
      mockRoomUpdatePlayers = []
      const socket = io()
      socket.emit.mockClear()
      renderTeam()

      await screen.findByText('이미 결과가 등록되었어요')
      expect(socket.emit).not.toHaveBeenCalledWith('join-room', expect.anything(), expect.anything())
      mockRoomUpdatePlayers = DEFAULT_PLAYERS
    })

    it('등록된 결과 없이 방만 사라졌으면 안내 후 로비로 보낸다', async () => {
      sessionStorage.setItem('player_profile', JSON.stringify(PROFILE))
      mockRoomGone(null)
      renderTeam()

      expect(await screen.findByText('방이 사라졌어요')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '확인' }))

      expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('/lobby?'))
    })

    it('재연결 시 join-room이 방 없음으로 실패하면 방 상태를 다시 확인해 안내한다', async () => {
      renderTeam()
      const socket = io()
      const [, connectHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'connect')
      sessionStorage.setItem('player_profile', JSON.stringify(PROFILE))
      sessionStorage.setItem('player_uuid', 'p1')
      mockRoomGone('session-2')
      socket.emit.mockClear()

      act(() => connectHandler())
      const [, , callback] = socket.emit.mock.calls.find(([ev]) => ev === 'join-room')
      act(() => callback({ ok: false, error: 'Room not found' }))

      expect(await screen.findByText('이미 결과가 등록되었어요')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '랭킹 보기' }))
      expect(mockNavigate).toHaveBeenCalledWith('/result/session-2')
    })
  })

  it('방장이 아닌 팀원도 가격 설정 버튼을 볼 수 있다', () => {
    mockRoomUpdatePlayers = [
      { name: '영희', character: 'Guardian-판다', isHost: true, socketId: 's2' },
      { name: '철수', character: 'Adventurer-강아지', isHost: false, socketId: 's1' },
    ]
    renderTeam()
    expect(screen.getByText('가격 설정')).toBeInTheDocument()
  })

  it('자산 입력 버튼을 누르면 개인 자산입력 화면으로 이동한다', async () => {
    renderTeam()
    await userEvent.click(screen.getByText('자산 입력'))
    expect(mockNavigate).toHaveBeenCalledWith('/team/ABC123/individual')
  })
})

describe('Team price setting modal', () => {
  it('가격 설정 버튼을 누르면 팝업이 열리고 기본으로 주식 목록이 보인다', async () => {
    renderTeam()
    await userEvent.click(screen.getByText('가격 설정'))
    expect(screen.getByText('반도체')).toBeInTheDocument()
  })

  it('부동산 탭을 누르면 부동산 목록으로 바뀐다', async () => {
    renderTeam()
    await userEvent.click(screen.getByText('가격 설정'))
    await userEvent.click(screen.getByText('부동산'))
    expect(screen.getByText('단독주택')).toBeInTheDocument()
  })

  it('방장이 아닌 팀원이 가격을 바꿔도 update-room-prices를 emit한다', async () => {
    mockRoomUpdatePlayers = [
      { name: '영희', character: 'Guardian-판다', isHost: true, socketId: 's2' },
      { name: '철수', character: 'Adventurer-강아지', isHost: false, socketId: 's1' },
    ]
    renderTeam()
    await userEvent.click(screen.getByText('가격 설정'))
    await userEvent.click(screen.getAllByRole('button', { name: /2,000 원/ })[0])
    expect(screen.getByRole('heading', { name: '반도체' })).toBeInTheDocument()

    for (let i = 0; i < 4; i++) {
      await userEvent.click(screen.getByRole('button', { name: '←' }))
    }
    await userEvent.click(screen.getByRole('button', { name: '9' }))
    await userEvent.click(screen.getByRole('button', { name: '0' }))
    await userEvent.click(screen.getByRole('button', { name: '00' }))
    await userEvent.click(screen.getByRole('button', { name: '확인' }))
    await userEvent.click(screen.getByText('확인하기'))

    const socket = io()
    expect(socket.emit).toHaveBeenCalledWith('update-room-prices', {
      code: 'ABC123',
      prices: expect.objectContaining({
        stocks: expect.objectContaining({ semiconductor: 9000 }),
      }),
    })
  })
})

describe('Team readOnly mode', () => {
  const mockRoom = {
    code: 'ZZ9999',
    prices: {
      stocks: { semiconductor: 2000, finance: 2000, industrial: 2000, auto: 2000, bio: 2000, content: 2000 },
      realEstate: { gaon: 10000, nuri: 10000, dami: 10000, maru: 10000, chorong: 10000, hani: 10000 },
    },
    players: [
      { playerUuid: 'p1', name: '민서', character: 'Guardian-판다', isHost: true, gameState: { isCompleted: true } },
    ],
  }

  function renderReadOnlyTeam() {
    return render(
      <SocketProvider>
        <MemoryRouter>
          <Team readOnly mockRoom={mockRoom} />
        </MemoryRouter>
      </SocketProvider>
    )
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows mock room code and player names', () => {
    renderReadOnlyTeam()

    expect(screen.getByText('ZZ9999')).toBeInTheDocument()
    expect(screen.getByText('민서')).toBeInTheDocument()
  })

  it('does not show the leave button', () => {
    renderReadOnlyTeam()
    expect(screen.queryByLabelText('팀 나가기')).toBeNull()
  })

  it('does not fetch live room data', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: () => Promise.resolve({}) }))
    renderReadOnlyTeam()
    // QR 주소(/join-link)만 서버에서 받아 온다. 방 정보는 가져오지 않는다.
    const urls = fetch.mock.calls.map(([url]) => url)
    expect(urls.filter(url => !String(url).endsWith('/join-link'))).toEqual([])
  })

  it('shows the QR card in readOnly mode', () => {
    renderReadOnlyTeam()
    expect(screen.getByText('QR 코드')).toBeInTheDocument()
  })

  it('renders the QR preview as an in-browser data image', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: () => Promise.resolve({ url: 'http://localhost/join?code=ZZ9999&t=c1.1.sig', expiresAt: null }),
    }))
    renderReadOnlyTeam()

    const qrImage = screen.getByAltText('QR 코드')

    await waitFor(() => {
      expect(qrImage).toHaveAttribute('src', expect.stringMatching(/^data:image\/png/))
    })
  })

  it('shows price setting action in readOnly mode', () => {
    renderReadOnlyTeam()
    expect(screen.getByText('가격 설정')).toBeInTheDocument()
  })

  it('does not show the asset entry button in readOnly mode', () => {
    renderReadOnlyTeam()
    expect(screen.queryByText('자산 입력')).toBeNull()
  })
})
