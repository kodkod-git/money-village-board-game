import { useState, useEffect, useCallback, useMemo } from 'react'
import AdminGridView from '../components/admin/AdminGridView'
import AdminTableView from '../components/admin/AdminTableView'
import AdminSpectateModal from '../components/admin/AdminSpectateModal'
import ClassQRModal from '../components/admin/ClassQRModal'
import SurveyQRModal from '../components/admin/SurveyQRModal'
import AdminStatCards from '../components/admin/AdminStatCards'
import AdminEmptyState from '../components/admin/AdminEmptyState'
import TypeDistribution from '../components/admin/TypeDistribution'
import ConfirmDialog from '../components/admin/ConfirmDialog'
import ClanTab from '../components/admin/ClanTab'
import ClanRecapBanner from '../components/admin/ClanRecapBanner'
import ClanRecapStory from '../components/admin/ClanRecapStory'
import AdminOverflowMenu from '../components/admin/AdminOverflowMenu'
import useIsAdminMobile from '../hooks/useIsAdminMobile'
import { adminFetch } from '../utils/adminAuth'
import { toast } from '../utils/toast'
import { useSocketContext } from '../contexts/SocketContext'
import { hasRealEstate } from '../constants/gameData'
import styles from './AdminDashboard.module.css'

const TABS = [
  { key: 'grid', label: '그리드 뷰', icon: '/icons/IconGrid.png' },
  { key: 'table', label: '테이블 뷰', icon: '/icons/IconTable.png' },
  { key: 'chart', label: '유형 분포 뷰', icon: '/icons/IconChart.svg' },
  { key: 'clans', label: '팀 대결', icon: '/icons/IconTrophy.svg' },
]

function matchesSearch(room, query) {
  if (!query) return true
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (room.title?.toLowerCase().includes(q)) return true
  if (room.code?.toLowerCase().includes(q)) return true
  return room.players.some(p => p?.name?.toLowerCase().includes(q))
}

export default function AdminClassDashboard({ classId, initialName, kind = 'class', boardCount = 6 }) {
  const isOfficial = kind === 'official'
  // 5판 게임은 부동산 없이 진행한다.
  const hideRealEstate = !hasRealEstate(boardCount)
  const { socket } = useSocketContext()
  const [activeTab, setActiveTab] = useState('grid')
  const isMobile = useIsAdminMobile()
  // 모바일은 그리드만 지원한다. activeTab은 그대로 두어 창을 다시 넓히면 보던 탭이 나온다.
  const visibleTab = isMobile ? 'grid' : activeTab
  // 팀 대결 결과 스토리: 배너를 누를 때 한 번 불러온다(열려 있는 동안 갱신하지 않음).
  const [recap, setRecap] = useState(null)
  const closeRecap = useCallback(() => setRecap(null), [])
  const [isLoadingRecap, setIsLoadingRecap] = useState(false)
  const [rooms, setRooms] = useState([])
  const [spectateIndex, setSpectateIndex] = useState(null)
  const [name, setName] = useState(initialName)
  const [showQr, setShowQr] = useState(false)
  const [showSurveyQr, setShowSurveyQr] = useState(false)
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false)
  const [confirmBulkRegister, setConfirmBulkRegister] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [isBulkRegistering, setIsBulkRegistering] = useState(false)
  const [search, setSearch] = useState('')
  // 유형 분포 뷰는 이 수업에서 결과 등록을 마친 참가자만 보여 준다.
  const [results, setResults] = useState(null)
  const [resultsError, setResultsError] = useState(false)

  const loadRooms = useCallback(() => {
    adminFetch(`/api/admin/rooms?classId=${encodeURIComponent(classId)}`)
      .then(r => r.json())
      .then(setRooms)
      .catch(() => {})
  }, [classId])

  useEffect(() => {
    loadRooms()
  }, [loadRooms])

  // 팀 상태가 바뀌면(결과 등록 등) rooms가 다시 내려오므로 그때마다 결과도 새로 받는다.
  useEffect(() => {
    if (visibleTab !== 'chart') return
    let cancelled = false
    setResultsError(false)
    adminFetch(`/api/rankings?classId=${encodeURIComponent(classId)}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => { if (!cancelled) setResults(data) })
      .catch(() => { if (!cancelled) setResultsError(true) })
    return () => { cancelled = true }
  }, [visibleTab, classId, rooms])

  useEffect(() => {
    if (!socket || !classId) return
    const watch = () => socket.emit('watch-class-rooms', { classId })
    watch()
    socket.on('connect', watch)
    socket.on('class-rooms-updated', loadRooms)
    return () => {
      socket.emit('unwatch-class-rooms', { classId })
      socket.off('connect', watch)
      socket.off('class-rooms-updated', loadRooms)
    }
  }, [socket, classId, loadRooms])

  const filteredRooms = useMemo(() => rooms.filter(room => matchesSearch(room, search)), [rooms, search])
  const hasDisconnectedPendingTeam = rooms.some(room =>
    room.status === 'completed-but-unregistered' && !room.registered &&
    room.players.some(p => p?.connected === false)
  )

  async function handleOpenRecap() {
    if (isLoadingRecap) return
    setIsLoadingRecap(true)
    try {
      const res = await adminFetch(`/api/admin/classes/${encodeURIComponent(classId)}/clans/recap`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast(data.error || '팀 대결 결과를 불러오지 못했어요')
        return
      }
      if (data.teamCount === 0) {
        toast('팀에 참여자를 배정하면 결과를 볼 수 있어요')
        return
      }
      setRecap(data)
    } catch {
      toast('팀 대결 결과를 불러오지 못했어요')
    } finally {
      setIsLoadingRecap(false)
    }
  }

  async function handleCreateRoom() {
    if (isCreating) return
    setIsCreating(true)
    try {
      const res = await adminFetch('/api/admin/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId }),
      })
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}))
        toast(error || '방 생성에 실패했습니다')
        return
      }
      loadRooms()
    } catch {
      toast('방 생성에 실패했습니다')
    } finally {
      setIsCreating(false)
    }
  }

  function handlePlayerUpdate(code, updatedPlayer) {
    setRooms(prev => prev.map(room => {
      if (room.code !== code) return room
      return {
        ...room,
        players: room.players.map(p => (p.playerUuid === updatedPlayer.playerUuid ? updatedPlayer : p)),
      }
    }))
  }

  async function handleTitleBlur() {
    const trimmed = name.trim()
    if (!trimmed || trimmed === initialName) return
    const res = await adminFetch(`/api/admin/classes/${classId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed }),
    })
    if (!res.ok) setName(initialName)
  }

  async function handleBulkRegister() {
    if (isBulkRegistering) return
    setIsBulkRegistering(true)
    try {
      const res = await adminFetch(`/api/admin/classes/${classId}/submit-pending`, { method: 'POST' })
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}))
        toast(error || '일괄 결과등록에 실패했습니다')
        return
      }
      const { total } = await res.json()
      if (total === 0) toast('등록 대기 중인 팀이 없습니다')
      loadRooms()
    } catch {
      toast('일괄 결과등록에 실패했습니다')
    } finally {
      setIsBulkRegistering(false)
    }
  }

  async function handleConfirmDeleteAll() {
    setConfirmDeleteAll(false)
    await Promise.all(rooms.map(room => adminFetch(`/api/admin/rooms/${room.code}`, { method: 'DELETE' })))
    loadRooms()
  }

  async function handleDeleteSelectedPlayers(entries) {
    await Promise.all(
      entries.map(({ roomCode, playerUuid }) =>
        adminFetch(`/api/admin/rooms/${roomCode}/players/${playerUuid}`, { method: 'DELETE' })
      )
    )
    loadRooms()
  }

  const titleRow = (
    <div className={styles.titleRow}>
      <span className={styles.editIcon} aria-hidden="true">✏️</span>
      <input
        className={styles.titleInput}
        value={name}
        onChange={e => setName(e.target.value)}
        onBlur={handleTitleBlur}
      />
      {isOfficial && <span className={styles.officialBadge}>공식</span>}
      {boardCount === 5 && <span className={styles.boardBadge}>5판</span>}
    </div>
  )
  const searchInput = (
    <input
      className={styles.searchInput}
      placeholder="이름 또는 팀 검색..."
      value={search}
      onChange={e => setSearch(e.target.value)}
    />
  )
  const bulkRegisterButton = (
    <button
      className={styles.bulkRegisterBtn}
      onClick={() => setConfirmBulkRegister(true)}
      disabled={isBulkRegistering}
      type="button"
    >
      <img src="/icons/IconRegister.png" alt="" className={styles.btnIcon} />
      <span>전체 등록</span>
    </button>
  )

  return (
    <div className={styles.page}>
      {isMobile ? (
        <div className={styles.mobileHeader}>
          <div className={styles.mobileTitleBar}>
            {titleRow}
            <AdminOverflowMenu
              label="수업 메뉴"
              items={[
                ...(classId !== 'unassigned' ? [{ key: 'qr', label: 'QR 코드', onSelect: () => setShowQr(true) }] : []),
                { key: 'survey', label: '만족도 조사', onSelect: () => setShowSurveyQr(true) },
                { key: 'delete-all', label: '전체 삭제', danger: true, disabled: rooms.length === 0, onSelect: () => setConfirmDeleteAll(true) },
              ]}
            />
          </div>
          {searchInput}
          {bulkRegisterButton}
        </div>
      ) : (
        <div className={styles.header}>
          <div>
            {titleRow}
            <p className={styles.subtitle}>진행중인 팀과 완료한 팀을 확인하고 수정할 수 있습니다</p>
          </div>
          <div className={styles.headerActions}>
            {activeTab !== 'clans' && searchInput}
            <div className={styles.viewToggle}>
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  aria-label={tab.label}
                  className={`${styles.viewToggleBtn} ${activeTab === tab.key ? styles.viewToggleBtnActive : ''}`}
                  onClick={() => setActiveTab(tab.key)}
                >
                  <span
                    className={styles.viewToggleIcon}
                    style={{ WebkitMaskImage: `url(${tab.icon})`, maskImage: `url(${tab.icon})` }}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
            <button className={styles.qrBtn} onClick={() => setShowSurveyQr(true)} type="button">만족도 조사</button>
            {classId !== 'unassigned' && (
              <button className={styles.qrBtn} onClick={() => setShowQr(true)} type="button">QR 코드</button>
            )}
            <button
              className={styles.deleteAllBtn}
              onClick={() => setConfirmDeleteAll(true)}
              disabled={rooms.length === 0}
              type="button"
            >
              <img src="/icons/IconDelete.png" alt="" className={styles.btnIcon} />
              <span>전체 삭제</span>
            </button>
            {bulkRegisterButton}
          </div>
        </div>
      )}

      {visibleTab === 'clans' && rooms.length > 0 && (
        <ClanRecapBanner onOpen={handleOpenRecap} disabled={isLoadingRecap} />
      )}
      {rooms.length > 0 && <AdminStatCards rooms={rooms} />}

      {showQr && <ClassQRModal classId={classId} name={name} onClose={() => setShowQr(false)} />}
      {showSurveyQr && <SurveyQRModal onClose={() => setShowSurveyQr(false)} />}
      {recap && <ClanRecapStory className={name} recap={recap} onClose={closeRecap} hideRealEstate={hideRealEstate} />}

      {confirmDeleteAll && (
        <ConfirmDialog
          tone="danger"
          title="전체 삭제"
          description={<>이 수업의 모든 팀을 삭제하면 되돌릴 수 없습니다.<br />삭제하시겠습니까?</>}
          onCancel={() => setConfirmDeleteAll(false)}
          onConfirm={handleConfirmDeleteAll}
        />
      )}

      {confirmBulkRegister && (
        <ConfirmDialog
          tone="primary"
          title="전체 등록"
          description={
            hasDisconnectedPendingTeam
              ? '연결끊김 상태인 참가자가 존재하고, 일부 참여자에게는 결과화면이 나오지 않을 수 있습니다. 그래도 진행하시겠습니까?'
              : '등록 대기 중인 팀을 모두 결과 등록하시겠습니까?'
          }
          onCancel={() => setConfirmBulkRegister(false)}
          onConfirm={() => { setConfirmBulkRegister(false); handleBulkRegister() }}
        />
      )}

      {rooms.length === 0 ? (
        <AdminEmptyState
          title="등록된 팀 정보가 없습니다."
          subtitle="팀을 등록하면 팀 현황을 확인할 수 있습니다."
          actionLabel={classId !== 'unassigned' ? '팀 등록' : undefined}
          onAction={classId !== 'unassigned' ? handleCreateRoom : undefined}
        />
      ) : (
        <>
          {visibleTab === 'grid' && (
            <AdminGridView
              isOfficial={isOfficial}
              rooms={filteredRooms}
              allRooms={rooms}
              onSpectate={room => setSpectateIndex(rooms.findIndex(r => r.code === room.code))}
              onCreate={classId === 'unassigned' ? undefined : handleCreateRoom}
              onRoomChanged={loadRooms}
            />
          )}
          {visibleTab === 'table' && (
            <AdminTableView rooms={filteredRooms} onDeletePlayers={handleDeleteSelectedPlayers} hideRealEstate={hideRealEstate} />
          )}
          {visibleTab === 'chart' && resultsError && (
            <p className={styles.chartMessage}>결과를 불러오는 중 오류가 발생했습니다.</p>
          )}
          {visibleTab === 'chart' && !resultsError && results === null && (
            <p className={styles.chartMessage}>불러오는 중...</p>
          )}
          {visibleTab === 'chart' && !resultsError && results?.length === 0 && (
            <AdminEmptyState title="등록된 게임 결과가 없습니다." subtitle="팀 결과를 등록하면 유형 분포를 확인할 수 있습니다." />
          )}
          {visibleTab === 'chart' && !resultsError && results?.length > 0 && (
            <TypeDistribution rows={results} scopeLabel="수업" largePoints />
          )}
          {visibleTab === 'clans' && <ClanTab classId={classId} />}
        </>
      )}

      {spectateIndex !== null && (
        <div className={styles.overlay} onClick={() => setSpectateIndex(null)}>
          <div className={`${styles.popup} ${styles.spectatePopup}`} onClick={e => e.stopPropagation()}>
            <AdminSpectateModal
              rooms={rooms}
              initialIndex={spectateIndex}
              onPlayerUpdate={handlePlayerUpdate}
              onClose={() => setSpectateIndex(null)}
              onRoomChanged={loadRooms}
            />
          </div>
        </div>
      )}
    </div>
  )
}
