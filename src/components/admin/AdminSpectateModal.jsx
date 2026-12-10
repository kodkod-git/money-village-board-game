import { useState, useEffect, useRef } from 'react'
import AdminPlayerCard from './AdminPlayerCard'
import AdminOverflowMenu from './AdminOverflowMenu'
import AdminEditModal from './AdminEditModal'
import AdminPriceSettingModal from './AdminPriceSettingModal'
import ConfirmDialog from './ConfirmDialog'
import AdminTeamAssetsModal from './AdminTeamAssetsModal'
import AdminAddPlayerModal from './AdminAddPlayerModal'
import useIsAdminMobile from '../../hooks/useIsAdminMobile'
import { adminFetch } from '../../utils/adminAuth'
import { copyGameResultLink, shareGameResultToKakao } from '../../utils/shareGameResult'
import { teamDisplayName } from '../../utils/teamDisplayName'
import { hasRealEstate } from '../../constants/gameData'
import styles from './AdminSpectateModal.module.css'

const POLL_INTERVAL_MS = 3000
const SWIPE_MIN_PX = 50

export default function AdminSpectateModal({ rooms, initialIndex, onPlayerUpdate, onClose, onRoomChanged }) {
  // 코드로 현재 팀을 추적한다 — onRoomChanged로 목록을 다시 불러오면
  // 최신순 재정렬 때문에 이 방의 배열 인덱스가 바뀔 수 있으므로,
  // 숫자 인덱스만 들고 있으면 편집 중 다른 팀으로 화면이 튈 수 있다.
  const [currentCode, setCurrentCode] = useState(rooms[initialIndex].code)
  const [editingPlayerUuid, setEditingPlayerUuid] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [kickTarget, setKickTarget] = useState(null)
  const [confirmRegister, setConfirmRegister] = useState(false)
  const [showPriceModal, setShowPriceModal] = useState(false)
  const [showDetail, setShowDetail] = useState(false)
  const [showAddPlayer, setShowAddPlayer] = useState(false)
  const [shareNotice, setShareNotice] = useState('')
  const index = rooms.findIndex(r => r.code === currentCode)
  const room = rooms[index]
  const hasDisconnectedPlayer = room.players.some(p => p?.connected === false)
  // 5판 게임은 부동산 없이 진행하므로 부동산 관련 정보·입력을 모두 숨긴다.
  const hideRealEstate = !hasRealEstate(room.boardCount)
  const pollTimer = useRef(null)
  const isMobile = useIsAdminMobile()
  const touchStart = useRef(null)
  const hasOpenLayer = Boolean(confirmDelete || kickTarget || confirmRegister || showPriceModal || showDetail || showAddPlayer)
  const displayName = teamDisplayName(room, index)
  const [titleDraft, setTitleDraft] = useState(displayName)

  useEffect(() => {
    setTitleDraft(displayName)
  }, [room.code, displayName])

  // 다른 팀으로 넘기면 이전 팀의 공유 안내는 지운다.
  useEffect(() => {
    setShareNotice('')
  }, [room.code])

  useEffect(() => {
    if (!shareNotice) return undefined
    const timer = setTimeout(() => setShareNotice(''), 2000)
    return () => clearTimeout(timer)
  }, [shareNotice])

  const canShare = room.registered && Boolean(room.sessionId)

  // 경제적 잠재력 유형 보고서는 등록된 게임 결과(sessionId)가 있어야 만들 수 있다.
  // 관리 화면을 잃지 않도록 새 탭으로 연다.
  function reportPath(playerUuid) {
    return `/result/${room.sessionId}/report?player=${encodeURIComponent(playerUuid)}`
  }

  useEffect(() => {
    if (room.registered) return undefined
    pollTimer.current = setInterval(() => {
      fetch(`/api/rooms/${room.code}`)
        .then(r => r.json())
        .then(data => {
          data.players?.forEach(player => onPlayerUpdate(room.code, player))
        })
        .catch(() => {})
    }, POLL_INTERVAL_MS)
    return () => clearInterval(pollTimer.current)
  }, [room.code, room.registered, onPlayerUpdate])

  async function handleSave(playerUuid, field, value) {
    const res = await adminFetch(`/api/admin/rooms/${room.code}/players/${playerUuid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    })
    if (!res.ok) return
    const updated = await res.json()
    onPlayerUpdate(room.code, updated)
    // 관리자가 필드를 저장하면 서버에서 해당 플레이어를 완료 처리하므로,
    // 방 목록도 다시 불러와 상태 배지(예: 등록 대기)가 최신 상태를 반영하게 한다.
    onRoomChanged?.()
  }

  async function handleDelete() {
    const res = await adminFetch(`/api/admin/rooms/${room.code}`, { method: 'DELETE' })
    setConfirmDelete(false)
    if (!res.ok) return
    onRoomChanged()
    onClose()
  }

  async function handleKick(playerUuid) {
    const res = await adminFetch(`/api/admin/rooms/${room.code}/players/${playerUuid}`, { method: 'DELETE' })
    setKickTarget(null)
    if (!res.ok) return
    onRoomChanged?.()
  }

  async function handleTitleBlur() {
    const trimmed = titleDraft.trim()
    // 비워 두거나, 아무 것도 바꾸지 않았으면(기본 "팀 N" 포함) 저장하지 않는다.
    if (!trimmed || trimmed === displayName) {
      setTitleDraft(displayName)
      return
    }
    const res = await adminFetch(`/api/admin/rooms/${room.code}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: trimmed }),
    })
    if (!res.ok) {
      setTitleDraft(displayName)
      return
    }
    onRoomChanged?.()
  }

  async function handlePriceConfirm(newPrices) {
    const res = await adminFetch(`/api/admin/rooms/${room.code}/prices`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newPrices),
    })
    setShowPriceModal(false)
    if (!res.ok) return
    onRoomChanged?.()
  }

  async function handleRegister() {
    const res = await fetch(`/api/rooms/${room.code}/submit`, { method: 'POST' })
    if (!res.ok) return
    onRoomChanged()
    onClose()
  }

  function handleTouchStart(event) {
    // 팀 이름을 고치거나 다른 창을 쓰는 중에는 손가락 움직임을 넘기기로 보지 않는다.
    if (!isMobile || hasOpenLayer || event.target.closest('input')) {
      touchStart.current = null
      return
    }
    const { clientX, clientY } = event.touches[0]
    touchStart.current = { x: clientX, y: clientY }
  }

  function handleTouchEnd(event) {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const { clientX, clientY } = event.changedTouches[0]
    const dx = clientX - start.x
    const dy = clientY - start.y
    // 세로 스크롤 중에 팀이 바뀌지 않도록 가로 이동이 더 클 때만 넘긴다.
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= Math.abs(dy)) return
    const next = rooms[dx < 0 ? index + 1 : index - 1]
    if (!next) return
    // 입력 중인 팀 이름을 이전 팀에 저장한 뒤 넘어간다.
    if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur()
    setCurrentCode(next.code)
  }

  if (editingPlayerUuid) {
    const player = room.players.find(p => p.playerUuid === editingPlayerUuid)
    return (
      <AdminEditModal
        player={player}
        prices={room.prices}
        hideRealEstate={hideRealEstate}
        onSave={(field, value) => handleSave(editingPlayerUuid, field, value)}
        onClose={() => setEditingPlayerUuid(null)}
      />
    )
  }

  const priceButton = !room.registered && (
    <button type="button" className={styles.priceBtn} onClick={() => setShowPriceModal(true)}>가격 설정</button>
  )
  const registerButton = room.status === 'completed-but-unregistered' && (
    <button type="button" className={styles.registerBtn} onClick={() => setConfirmRegister(true)}>결과 등록</button>
  )
  const canAddPlayer = !room.registered && room.players.length < 4
  const menuItems = [
    ...(canShare ? [
      { key: 'kakao', label: '카카오 공유', onSelect: () => setShareNotice(shareGameResultToKakao(room.sessionId)) },
      { key: 'link', label: '링크 복사', onSelect: async () => setShareNotice(await copyGameResultLink(room.sessionId)) },
    ] : []),
    { key: 'detail', label: '자세히 보기', onSelect: () => setShowDetail(true) },
    ...(canAddPlayer ? [{ key: 'add', label: '직접 등록하기', onSelect: () => setShowAddPlayer(true) }] : []),
    { key: 'delete', label: '삭제', danger: true, onSelect: () => setConfirmDelete(true) },
  ]

  return (
    <div className={styles.page} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
      <div className={styles.nav}>
        <button
          type="button"
          className={styles.navArrow}
          aria-label="이전 팀"
          disabled={index === 0}
          onClick={() => setCurrentCode(rooms[Math.max(0, index - 1)].code)}
        >
          ‹
        </button>
        <div className={styles.navTitle}>
          {room.title != null ? (
            <input
              className={styles.teamNameInput}
              value={titleDraft}
              onChange={e => setTitleDraft(e.target.value)}
              onBlur={handleTitleBlur}
            />
          ) : (
            <span className={styles.teamName}>{displayName}</span>
          )}
          <span className={styles.teamCount}>{index + 1} / {rooms.length}</span>
        </div>
        <button
          type="button"
          className={styles.navArrow}
          aria-label="다음 팀"
          disabled={index === rooms.length - 1}
          onClick={() => setCurrentCode(rooms[Math.min(rooms.length - 1, index + 1)].code)}
        >
          ›
        </button>
      </div>

      <div className={styles.dots}>
        {rooms.map((r, i) => (
          <span key={r.code} className={`${styles.dot} ${i === index ? styles.dotActive : ''}`} />
        ))}
      </div>

      <div className={styles.grid}>
        {room.players.map((player, i) => (
          player ? (
            <AdminPlayerCard
              key={player.playerUuid}
              player={player}
              prices={room.prices}
              hideRealEstate={hideRealEstate}
              onEdit={() => setEditingPlayerUuid(player.playerUuid)}
              onKick={room.registered ? undefined : () => setKickTarget(player.playerUuid)}
              // 새 탭이 관리자 로그인(sessionStorage)을 이어받아 실명 보고서를 보도록 opener를 유지한다 (같은 사이트 페이지라 opener 위험 없음).
              onReport={() => window.open(reportPath(player.playerUuid), '_blank')}
              reportDisabled={!canShare}
            />
          ) : (
            <div key={i} className={styles.emptySlot}>대기중</div>
          )
        ))}
      </div>

      {isMobile ? (
        <div className={styles.actions}>
          {priceButton}
          {registerButton}
          <AdminOverflowMenu key={room.code} label="팀 메뉴" placement="up" items={menuItems} />
        </div>
      ) : (
        <div className={styles.actions}>
          {priceButton}
          {registerButton}
          {canShare && (
            <button
              type="button"
              className={`${styles.shareIconBtn} ${styles.kakaoIconBtn}`}
              onClick={() => setShareNotice(shareGameResultToKakao(room.sessionId))}
              aria-label="카카오톡 공유하기"
            >
              <img className={styles.shareIconImg} src="/icons/mode_comment.png" alt="" aria-hidden="true" />
            </button>
          )}
          {canShare && (
            <button
              type="button"
              className={styles.shareIconBtn}
              onClick={async () => setShareNotice(await copyGameResultLink(room.sessionId))}
              aria-label="링크 복사하기"
            >
              <img className={styles.shareIconImg} src="/icons/link_2.png" alt="" aria-hidden="true" />
            </button>
          )}
          <button type="button" className={styles.detailBtn} onClick={() => setShowDetail(true)}>자세히 보기</button>
          {canAddPlayer && (
            <button type="button" className={styles.addPlayerBtn} onClick={() => setShowAddPlayer(true)}>직접 등록하기</button>
          )}
          <button type="button" className={styles.deleteBtn} onClick={() => setConfirmDelete(true)}>삭제</button>
        </div>
      )}
      {shareNotice && <p role="status" className={styles.shareNotice}>{shareNotice}</p>}

      {confirmDelete && (
        <ConfirmDialog
          tone="danger"
          title="팀 삭제"
          description={<>이 방을 삭제하면 되돌릴 수 없습니다.<br />삭제하시겠습니까?</>}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}

      {kickTarget && (
        <ConfirmDialog
          tone="danger"
          title="학생 퇴장"
          description="이 학생을 팀에서 퇴장시키겠습니까?"
          confirmLabel="퇴장시키기"
          onCancel={() => setKickTarget(null)}
          onConfirm={() => handleKick(kickTarget)}
        />
      )}

      {confirmRegister && (
        <ConfirmDialog
          tone="primary"
          title="결과 등록"
          description={
            hasDisconnectedPlayer
              ? '연결끊김 상태인 참가자가 존재하고, 일부 참여자에게는 결과화면이 나오지 않을 수 있습니다. 그래도 진행하시겠습니까?'
              : '이 팀의 결과를 등록하시겠습니까?'
          }
          onCancel={() => setConfirmRegister(false)}
          onConfirm={() => { setConfirmRegister(false); handleRegister() }}
        />
      )}

      {showPriceModal && (
        <AdminPriceSettingModal
          prices={room.prices}
          hideRealEstate={hideRealEstate}
          onConfirm={handlePriceConfirm}
          onClose={() => setShowPriceModal(false)}
        />
      )}

      {showDetail && (
        <AdminTeamAssetsModal
          room={room}
          prices={room.prices}
          teamLabel={displayName}
          hideRealEstate={hideRealEstate}
          onClose={() => setShowDetail(false)}
        />
      )}

      {showAddPlayer && (
        <AdminAddPlayerModal
          code={room.code}
          prices={room.prices}
          official={room.isOfficial ? { classId: room.classId } : null}
          hideRealEstate={hideRealEstate}
          onClose={() => setShowAddPlayer(false)}
          onSaved={() => { setShowAddPlayer(false); onRoomChanged?.() }}
        />
      )}
    </div>
  )
}
