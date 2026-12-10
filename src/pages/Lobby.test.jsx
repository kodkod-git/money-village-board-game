import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

global.fetch = vi.fn()
const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('socket.io-client', () => {
  const socket = { on: vi.fn(), off: vi.fn(), emit: vi.fn(), connected: true, id: 's1' }
  return { io: vi.fn(() => socket) }
})

import { io } from 'socket.io-client'
import { SocketProvider } from '../contexts/SocketContext'
import Toaster from '../components/Toaster'
import { _resetToasts } from '../utils/toast'
import Lobby from './Lobby'

function renderLobby(path = '/lobby?classId=class-1&name=철수&character=c1') {
  return render(
    <SocketProvider>
      <MemoryRouter initialEntries={[path]}>
        <Lobby />
        <Toaster />
      </MemoryRouter>
    </SocketProvider>
  )
}

describe('Lobby (team grid)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    _resetToasts()
    fetch.mockResolvedValue({ ok: true, json: async () => [] })
  })

  it('마운트 시 classId로 팀 목록을 조회한다', async () => {
    renderLobby()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/rooms?classId=class-1'))
  })

  it('조회된 팀을 방장 닉네임이 아니라 팀 번호로 렌더링한다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 2, characters: ['c1', 'c2'], hostName: '영희', teamNumber: 1 }],
    })
    renderLobby()
    expect(await screen.findByText('팀 1')).toBeInTheDocument()
    expect(screen.queryByText('영희님의 방')).toBeNull()
  })

  it('로비(팀 그리드) 화면도 다른 온보딩 화면과 같은 onboarding-mode 프레임을 쓴다', () => {
    const { unmount } = renderLobby()
    expect(document.body.classList.contains('onboarding-mode')).toBe(true)
    unmount()
    expect(document.body.classList.contains('onboarding-mode')).toBe(false)
  })

  it('팀장이 없는 방(관리자가 만든 방)은 서버가 준 번호로 "팀 N"이라고 보여준다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A040AD', status: 'live', playerCount: 1, characters: ['c1'], hostName: null, title: '', teamNumber: 6 }],
    })
    renderLobby()
    expect(await screen.findByText('팀 6')).toBeInTheDocument()
    expect(screen.queryByText('???님의 방')).toBeNull()
  })

  it('방 만들기 카드를 렌더링하고, 코드로 참가 버튼은 더 이상 없다', () => {
    renderLobby()
    expect(screen.getByText('방 만들기')).toBeInTheDocument()
    expect(screen.queryByText('코드로 참가')).toBeNull()
  })

  it('방 만들기 카드는 팀 목록 뒤 맨 마지막에 위치한다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [
        { code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 },
        { code: 'B1B1B1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '민수', teamNumber: 2 },
      ],
    })
    renderLobby()
    await screen.findByText('팀 2')
    const buttons = screen.getAllByRole('button').map(btn => btn.textContent)
    expect(buttons.at(-1)).toContain('방 만들기')
  })

  it('URL에 code가 있으면 CodeModal이 자동으로 열린다', () => {
    renderLobby('/lobby?classId=class-1&name=철수&character=c1&code=ABC123')
    expect(screen.getByPlaceholderText('팀 코드를 입력하세요')).toBeInTheDocument()
  })

  it('마운트 시 watch-class-rooms를 emit하고 언마운트 시 unwatch-class-rooms를 emit한다', () => {
    const socket = io()
    const { unmount } = renderLobby()
    expect(socket.emit).toHaveBeenCalledWith('watch-class-rooms', { classId: 'class-1' })
    unmount()
    expect(socket.emit).toHaveBeenCalledWith('unwatch-class-rooms', { classId: 'class-1' })
  })

  it('class-rooms-updated 이벤트를 받으면 목록을 다시 조회한다', async () => {
    renderLobby()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    const socket = io()
    const [, updateHandler] = socket.on.mock.calls.findLast(([ev]) => ev === 'class-rooms-updated')
    fetch.mockClear()
    updateHandler()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/rooms?classId=class-1'))
  })

  it('카드를 클릭하면 join-room을 emit하고 팀 화면으로 이동한다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/team/A3F9C1', { replace: true }))
  })

  it('참여에 실패하면 alert 없이 토스트로 서버 메시지를 안내한다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: false, error: '이미 시작된 팀이에요' }))
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))

    expect(await screen.findByText('이미 시작된 팀이에요')).toBeInTheDocument()
    expect(alertSpy).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('정원이 찬 팀에 참여하면 서버의 영어 에러 대신 한글 안내를 토스트로 보여준다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 4, characters: ['c1', 'c2', 'c3', 'c4'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: false, error: 'Room is full' }))
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))

    expect(await screen.findByText('팀 인원이 가득 찼어요 (최대 4명). 다른 팀을 골라주세요.')).toBeInTheDocument()
    expect(screen.queryByText('Room is full')).toBeNull()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('없어진 팀에 참여하면 한글 안내를 보여준다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: false, error: 'Room not found' }))
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))

    expect(await screen.findByText('팀을 찾을 수 없어요. 코드를 다시 확인해주세요.')).toBeInTheDocument()
  })

  it('팀 목록 조회가 403이면 빈 목록으로 두고 깨지지 않는다', async () => {
    fetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: '권한이 없습니다', code: 'FORBIDDEN' }) })
    renderLobby()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(await screen.findByText('방 만들기')).toBeInTheDocument()
  })

  it('방 만들기 요청이 실패하면 join-room을 보내지 않고 안내한다', async () => {
    fetch.mockImplementation((url, opts) => {
      if (opts?.method === 'POST') return Promise.resolve({ ok: false, status: 403, json: async () => ({ code: 'FORBIDDEN' }) })
      return Promise.resolve({ ok: true, json: async () => [] })
    })
    const socket = io()
    renderLobby()
    fireEvent.click(screen.getByText('방 만들기'))
    expect(await screen.findByText('팀을 만들지 못했어요. 다시 시도해주세요.')).toBeInTheDocument()
    expect(socket.emit).not.toHaveBeenCalledWith('join-room', expect.anything(), expect.anything())
  })

  it('수업 범위 밖 팀이면 FORBIDDEN을 한글로 안내한다', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: false, error: 'FORBIDDEN' }))
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))
    expect(await screen.findByText('이 수업의 팀이 아니에요. 선생님 QR로 다시 들어와 주세요.')).toBeInTheDocument()
  })

  it('소켓이 다시 연결되면 watch-class-rooms를 다시 보낸다', () => {
    const socket = io()
    renderLobby()
    const [, onConnect] = socket.on.mock.calls.findLast(([ev]) => ev === 'connect')
    socket.emit.mockClear()
    onConnect()
    expect(socket.emit).toHaveBeenCalledWith('watch-class-rooms', { classId: 'class-1' })
  })

  it('방 만들기 클릭 시 방장으로 새 팀을 만들어 팀 화면으로 이동한다', async () => {
    fetch.mockImplementation((url, opts) => {
      if (opts?.method === 'POST') return Promise.resolve({ ok: true, json: async () => ({ code: 'NEW001' }) })
      return Promise.resolve({ ok: true, json: async () => [] })
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby()
    fireEvent.click(screen.getByText('방 만들기'))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/team/NEW001', { replace: true }))
  })

  it('이미 참여했던 방을 다시 클릭하면 기존 playerUuid를 재사용한다(중복 참가 방지)', async () => {
    sessionStorage.setItem('player_profile', JSON.stringify({
      name: '철수', character: 'c1', code: 'A3F9C1', isHost: false, classId: 'class-1',
    }))
    sessionStorage.setItem('player_uuid', 'existing-uuid')
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalled())

    const [, payload] = socket.emit.mock.calls.find(([ev]) => ev === 'join-room')
    expect(payload.playerUuid).toBe('existing-uuid')
  })

  it('다른 방에서 왔거나 처음 참여하면 새 playerUuid를 발급한다', async () => {
    sessionStorage.setItem('player_profile', JSON.stringify({
      name: '철수', character: 'c1', code: 'OTHER1', isHost: false, classId: 'class-1',
    }))
    sessionStorage.setItem('player_uuid', 'stale-uuid')
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby()
    fireEvent.click(await screen.findByText('팀 1'))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalled())

    const [, payload] = socket.emit.mock.calls.find(([ev]) => ev === 'join-room')
    expect(payload.playerUuid).not.toBe('stale-uuid')
  })

  it('카드를 연속으로 두 번 클릭해도 join-room은 한 번만 emit된다(중복 클릭 방지)', async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: async () => [{ code: 'A3F9C1', status: 'live', playerCount: 1, characters: ['c1'], hostName: '영희', teamNumber: 1 }],
    })
    const socket = io()
    socket.emit.mockImplementation(() => {}) // ack never fires, simulating a still-pending request
    renderLobby()
    const card = await screen.findByText('팀 1')
    fireEvent.click(card)
    fireEvent.click(card)

    const joinCalls = socket.emit.mock.calls.filter(([ev]) => ev === 'join-room')
    expect(joinCalls).toHaveLength(1)
  })

  it('방 만들기를 연속으로 두 번 클릭해도 방은 한 번만 생성된다(중복 클릭 방지)', () => {
    fetch.mockImplementation((url, opts) => {
      if (opts?.method === 'POST') return new Promise(() => {}) // still-pending POST
      return Promise.resolve({ ok: true, json: async () => [] })
    })
    renderLobby()
    const createBtn = screen.getByText('방 만들기')
    fireEvent.click(createBtn)
    fireEvent.click(createBtn)

    const postCalls = fetch.mock.calls.filter(([, opts]) => opts?.method === 'POST')
    expect(postCalls).toHaveLength(1)
  })
})

describe('Lobby (classId 없이 진입 - 코드로만 참여)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    _resetToasts()
    fetch.mockResolvedValue({ ok: true, json: async () => [] })
  })

  it('classId가 없으면 그리드 대신 코드 입력 화면을 보여준다', () => {
    renderLobby('/lobby?name=철수&character=c1')
    expect(screen.getByPlaceholderText('예: A3B2C1')).toBeInTheDocument()
    expect(screen.queryByText('방 만들기')).toBeNull()
  })

  it('코드 입력(팀 참여) 화면은 다른 온보딩 화면과 같은 onboarding-mode 프레임을 쓴다', () => {
    const { unmount } = renderLobby('/lobby?name=철수&character=c1')
    expect(document.body.classList.contains('onboarding-mode')).toBe(true)
    unmount()
    expect(document.body.classList.contains('onboarding-mode')).toBe(false)
  })

  it('classId가 없으면 팀 목록을 조회하지 않는다', () => {
    renderLobby('/lobby?name=철수&character=c1')
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/rooms?classId'))
  })

  it('URL에 code가 있으면 입력창에 미리 채워진다', () => {
    renderLobby('/lobby?name=철수&character=c1&code=abc123')
    expect(screen.getByPlaceholderText('예: A3B2C1')).toHaveValue('ABC123')
  })

  it('classId 없이 code로 진입하면 클릭 없이 자동으로 참가한다', () => {
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby('/lobby?name=철수&character=c1&code=abc123')

    expect(socket.emit).toHaveBeenCalledWith(
      'join-room',
      expect.objectContaining({ code: 'ABC123', name: '철수', character: 'c1', isHost: false }),
      expect.any(Function)
    )
    expect(mockNavigate).toHaveBeenCalledWith('/team/ABC123', { replace: true })
  })

  it('officialPlayerId를 join-room과 player_profile에 담는다', () => {
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby('/lobby?name=박병윤&character=c1&code=abc123&officialPlayerId=op1')

    expect(socket.emit).toHaveBeenCalledWith(
      'join-room',
      expect.objectContaining({ code: 'ABC123', officialPlayerId: 'op1' }),
      expect.any(Function)
    )
    expect(JSON.parse(sessionStorage.getItem('player_profile'))).toMatchObject({ officialPlayerId: 'op1' })
  })

  it('대회 입장 거절 사유를 한글로 안내한다', async () => {
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: false, error: 'Official player already in room' }))
    renderLobby('/lobby?name=박병윤&character=c1&code=abc123&officialPlayerId=op1')
    expect(await screen.findByText('이미 이 테이블에 참가 중이에요.')).toBeInTheDocument()
  })

  it('코드를 입력하고 팀 참여하기를 누르면 join-room을 emit하고 팀 화면으로 이동한다', () => {
    const socket = io()
    socket.emit.mockImplementation((event, data, cb) => cb?.({ ok: true }))
    renderLobby('/lobby?name=철수&character=c1')

    fireEvent.change(screen.getByPlaceholderText('예: A3B2C1'), { target: { value: 'zz9999' } })
    fireEvent.click(screen.getByText('팀 참여하기'))

    expect(socket.emit).toHaveBeenCalledWith(
      'join-room',
      expect.objectContaining({ code: 'ZZ9999', name: '철수', character: 'c1', isHost: false }),
      expect.any(Function)
    )
    expect(mockNavigate).toHaveBeenCalledWith('/team/ZZ9999', { replace: true })
  })

  it('코드를 입력하지 않으면 팀 참여하기 버튼이 비활성화된다', () => {
    renderLobby('/lobby?name=철수&character=c1')
    expect(screen.getByText('팀 참여하기')).toBeDisabled()
  })
})
