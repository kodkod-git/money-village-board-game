import { useState, useEffect, useMemo } from 'react'
import RankBadge from '../components/admin/RankBadge'
import AdminEditModal from '../components/admin/AdminEditModal'
import AdminEmptyState from '../components/admin/AdminEmptyState'
import RankingPodium from '../components/RankingPodium'
import RankingTable from '../components/RankingTable'
import useIsAdminMobile from '../hooks/useIsAdminMobile'
import { adminFetch } from '../utils/adminAuth'
import { toAdminPlayer, toAdminPrices } from '../utils/adminPlayerAdapters'
import { JOB_LABELS, hasRealEstate } from '../constants/gameData'
import styles from './AdminRankingView.module.css'

const EMPTY_ICON = (
  <svg viewBox="0 0 28 28" width="28" height="28" fill="none">
    <path d="M7 22V12L14 4L21 12V22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 16H12C11.4477 16 11 16.4477 11 17V21C11 21.5523 11.4477 22 12 22H16C16.5523 22 17 21.5523 17 21V17C17 16.4477 16.5523 16 16 16Z" stroke="currentColor" strokeWidth="1.6" />
    <path d="M4 22H24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)

const CATEGORY_TABS = [
  { key: 'totalAssets', label: '총자산' },
  { key: 'netWorth', label: '순자산' },
  { key: 'cash', label: '현금' },
  { key: 'realEstate', label: '부동산' },
  { key: 'stock', label: '주식' },
]

const VALUE_KEYS = { totalAssets: 'totalAssets', netWorth: 'netWorth', cash: 'cash', stock: 'stockValue', realEstate: 'realEstateValue' }
const PODIUM_ORDER = [1, 0, 2]
const BADGE_SIZES = { 1: 46, 2: 38, 3: 28 }

function formatWon(value) {
  return value != null ? `${value.toLocaleString()}원` : '-원'
}

function formatManwon(value) {
  return value != null ? `${Math.round(value / 10000).toLocaleString()}만원` : '-'
}

function matchesSearch(row, query, includeTeamName = false) {
  if (!query.trim()) return true
  const q = query.trim().toLowerCase()
  return row.name?.toLowerCase().includes(q)
    || row.teamCode?.toLowerCase().includes(q)
    || (includeTeamName && row.teamName?.toLowerCase().includes(q))
}

const teamLabel = row => row.teamName || row.teamCode

export default function AdminRankingView({ classId, classDisplayName, onGoToTeamStatus, boardCount = 6 }) {
  // 5판 게임은 부동산이 없어 부동산 탭·칼럼을 숨긴다.
  const showRealEstate = hasRealEstate(boardCount)
  const categoryTabList = showRealEstate ? CATEGORY_TABS : CATEGORY_TABS.filter(t => t.key !== 'realEstate')
  const [category, setCategory] = useState('totalAssets')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [viewingPlayer, setViewingPlayer] = useState(null)
  const isMobile = useIsAdminMobile()

  useEffect(() => {
    setLoading(true)
    setError(null)
    const params = new URLSearchParams({ classId })
    if (category !== 'totalAssets') params.set('category', category)

    adminFetch(`/api/rankings?${params.toString()}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => { setRows(data); setLoading(false) })
      .catch(() => { setError('불러오는 중 오류가 발생했습니다.'); setLoading(false) })
  }, [category, classId])

  const valueKey = VALUE_KEYS[category]
  // 모바일 줄에는 팀 이름이 보이므로 모바일에서만 팀 이름도 검색 대상에 넣는다.
  const filteredRows = useMemo(() => rows.filter(row => matchesSearch(row, search, isMobile)), [rows, search, isMobile])
  const podiumRows = PODIUM_ORDER.map(i => rows[i]).filter(Boolean)
  const activeLabel = CATEGORY_TABS.find(t => t.key === category)?.label

  const searchBox = (
    <div className={styles.searchWrap}>
      <svg className={styles.searchIcon} viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <line x1="11" y1="11" x2="14.5" y2="14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        className={styles.searchInput}
        placeholder="이름 또는 팀 검색..."
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
    </div>
  )
  const categoryTabs = (
    <div className={styles.tabs}>
      {categoryTabList.map(tab => (
        <button
          key={tab.key}
          type="button"
          className={`${styles.tab} ${category === tab.key ? styles.tabActive : ''}`}
          onClick={() => { setRows([]); setCategory(tab.key) }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
  const statusAndEmpty = (
    <>
      {loading && <p className={styles.message}>불러오는 중...</p>}
      {error && <p className={styles.message}>{error}</p>}
      {!loading && !error && rows.length === 0 && (
        <AdminEmptyState
          icon={EMPTY_ICON}
          tone="blue"
          title="아직 랭킹 정보가 없습니다."
          subtitle="게임 결과가 등록되면 랭킹을 확인할 수 있습니다."
          actionLabel="팀 현황 보기"
          actionVariant="outline"
          onAction={onGoToTeamStatus}
        />
      )}
    </>
  )
  const playerPopup = viewingPlayer && (
    <div className={styles.overlay} onClick={() => setViewingPlayer(null)}>
      <div className={styles.popup} onClick={e => e.stopPropagation()}>
        <AdminEditModal
          player={toAdminPlayer(viewingPlayer)}
          prices={toAdminPrices(viewingPlayer)}
          onClose={() => setViewingPlayer(null)}
          hideRealEstate={!showRealEstate}
          readOnly
        />
      </div>
    </div>
  )

  if (isMobile) {
    // RankingPodium이 안에서 2·1·3위 순서로 바꾸므로 podiumRows가 아니라 원래 순서를 넘긴다.
    const showPodium = rows.length >= 3 && !search.trim()
    return (
      <div className={styles.page}>
        <div className={styles.mobileHeader}>
          <h1 className={styles.title}>자산 랭킹</h1>
          <p className={styles.subtitle}>{classDisplayName}</p>
          {categoryTabs}
          {searchBox}
        </div>
        <div className={styles.mobileContent}>
          {statusAndEmpty}
          {!loading && !error && rows.length > 0 && (
            <RankingTable
              rows={filteredRows}
              valueKey={valueKey}
              getSub={teamLabel}
              onRowClick={setViewingPlayer}
              podium={showPodium ? <RankingPodium rows={rows.slice(0, 3)} valueKey={valueKey} onRowClick={setViewingPlayer} /> : null}
            />
          )}
          {!loading && !error && rows.length > 0 && search.trim() && filteredRows.length === 0 && (
            <p className={styles.message}>검색 결과가 없습니다.</p>
          )}
        </div>
        {playerPopup}
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>자산 랭킹</h1>
          <p className={styles.subtitle}>{classDisplayName} · {activeLabel} 기준 순위를 확인할 수 있습니다</p>
        </div>
        <div className={styles.headerActions}>
          {searchBox}
          {categoryTabs}
          <span className={styles.adminBadge}>★ 관리자 모드</span>
        </div>
      </div>

      <div className={styles.content}>
        {statusAndEmpty}
        {!loading && !error && rows.length > 0 && (
          <>
            {podiumRows.length === 3 && (
              <div className={styles.hero}>
                <div className={styles.heroBlobLeft} aria-hidden="true" />
                <div className={styles.heroBlobRight} aria-hidden="true" />
                <div className={styles.heroBlobBottom} aria-hidden="true" />
                <p className={styles.heroHeading}>
                  명예의 전당에 오른 주인공은<br />누구였을까요?
                </p>
                <div className={styles.podium}>
                  {podiumRows.map(row => (
                    <button
                      key={row.playerUuid}
                      type="button"
                      className={`${styles.podiumCard} ${styles[`podium-${row.rank}`]}`}
                      onClick={() => setViewingPlayer(row)}
                    >
                      <div className={styles.podiumAvatarWrap}>
                        <img src={`/characters/${row.character}.png`} alt={row.name} className={styles.podiumAvatar} />
                      </div>
                      <span className={styles.podiumName}>{row.name}</span>
                      <div className={styles.podiumBlock}>
                        <div className={styles.podiumBadgeValue}>
                          <RankBadge rank={row.rank} size={BADGE_SIZES[row.rank]} />
                          <span className={styles.podiumValue}>{formatManwon(row[valueKey])}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.thRank}>순위</th>
                    <th className={styles.th}>참가자</th>
                    <th className={styles.th}>팀</th>
                    <th className={styles.thRight}>현금</th>
                    {showRealEstate && <th className={styles.thRight}>부동산</th>}
                    <th className={styles.thRight}>주식</th>
                    <th className={styles.thRight}>총자산</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map(row => (
                    <tr key={row.playerUuid} className={styles.tr} onClick={() => setViewingPlayer(row)}>
                      <td className={styles.tdRank}>
                        <RankBadge rank={row.rank} size={32} />
                      </td>
                      <td className={styles.td}>
                        <div className={styles.participant}>
                          <img src={`/characters/${row.character}.png`} alt="" className={styles.avatar} />
                          <div className={styles.participantText}>
                            <span className={styles.participantName}>{row.name}</span>
                            <span className={styles.participantAffiliation}>{row.affiliation}</span>
                            <span className={styles.participantJob}>{JOB_LABELS[row.job] ?? '무직'}</span>
                          </div>
                        </div>
                      </td>
                      <td className={styles.td}>{teamLabel(row)}</td>
                      <td className={styles.tdRight}>{formatWon(row.cash)}</td>
                      {showRealEstate && <td className={styles.tdRight}>{formatWon(row.realEstateValue)}</td>}
                      <td className={styles.tdRight}>{formatWon(row.stockValue)}</td>
                      <td className={`${styles.tdRight} ${styles.totalAssets}`}>{formatWon(row.totalAssets)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {playerPopup}
    </div>
  )
}
