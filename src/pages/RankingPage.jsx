import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import BackButton from '../components/BackButton'
import RankingPodium from '../components/RankingPodium'
import RankingTable from '../components/RankingTable'
import AdminEditModal from '../components/admin/AdminEditModal'
import BoardCountFilter from '../components/BoardCountFilter'
import { hasRealEstate, toBoardCount } from '../constants/gameData'
import { getPlayerUuid } from '../utils/playerUuid'
import { rememberOfficialPlayer } from '../utils/officialPlayer'
import { copyGameResultLink, shareGameResultToKakao, LINK_COPIED_NOTICE } from '../utils/shareGameResult'
import { SURVEY_URL } from '../constants/survey'
import { toAdminPlayer, toAdminPrices } from '../utils/adminPlayerAdapters'
import useBodyClass from '../hooks/useBodyClass'
import { useAuth } from '../auth/AuthProvider'
import { useClassPass } from '../auth/ClassPassProvider'
import styles from './RankingPage.module.css'

const CATEGORY_TABS = [
  { key: 'totalAssets', label: '총자산' },
  { key: 'stock', label: '주식' },
  { key: 'realEstate', label: '부동산' },
  { key: 'netWorth', label: '순자산' },
]

const SCOPE_TABS = [
  { key: 'global', label: '전체' },
  { key: 'class', label: '수업' },
  { key: 'team', label: '팀' },
]

const VALUE_KEYS = { totalAssets: 'totalAssets', stock: 'stockValue', realEstate: 'realEstateValue', netWorth: 'netWorth' }

export default function RankingPage() {
  useBodyClass('onboarding-mode')
  const { sessionId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { classPass } = useClassPass()
  // 공식 랭킹은 로그인한 사람이나 수업 입장권이 있는 학생만 볼 수 있다.
  const canViewOfficial = Boolean(user || classPass)
  const isV2 = Boolean(sessionId)

  const [category, setCategory] = useState('totalAssets')
  // 게임 직후(`/result/:sessionId`)엔 우리 팀 순위부터 보여준다.
  // 홈 랭킹(`/ranking`)은 전체 순위로 시작.
  const [scope, setScope] = useState(isV2 ? 'team' : 'global')
  const [rows, setRows] = useState([])
  const [myClassId, setMyClassId] = useState(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [viewingPlayer, setViewingPlayer] = useState(null)
  const [shareNotice, setShareNotice] = useState('')
  const [hasMyResult, setHasMyResult] = useState(false)
  const [isOfficialSession, setIsOfficialSession] = useState(false)
  // 게임 진행 방식(6판/5판)별로 순위를 따로 매긴다. 전체 범위에서는 체크박스로 고르고,
  // 수업·팀 범위는 그 게임의 진행 방식을 따른다.
  const [boardCount, setBoardCount] = useState(6)
  const [sessionBoardCount, setSessionBoardCount] = useState(6)
  const effectiveBoardCount = isV2 && scope !== 'global' ? sessionBoardCount : boardCount
  const showRealEstate = hasRealEstate(effectiveBoardCount)
  const categoryTabs = showRealEstate ? CATEGORY_TABS : CATEGORY_TABS.filter(tab => tab.key !== 'realEstate')

  const myPlayerUuid = getPlayerUuid()

  // V2: 내 수업 파악을 위해 세션 정보에서 classId 조회.
  // 공유 링크로 들어온 사람처럼 이 게임에 내 결과가 없으면 경제적 잠재력 유형 버튼을 숨긴다.
  useEffect(() => {
    if (!isV2) return
    setIsOfficialSession(false)
    fetch(`/api/results/${sessionId}`)
      .then(r => r.json())
      .then(data => {
        setMyClassId(data.classId ?? 'unassigned')
        const sessionBoard = toBoardCount(data.boardCount)
        setSessionBoardCount(sessionBoard)
        // 전체 범위로 바꿔도 처음에는 내 게임과 같은 진행 방식의 순위를 보여 준다.
        setBoardCount(sessionBoard)
        const me = (data.players ?? []).find(p => p.playerUuid === myPlayerUuid)
        setHasMyResult(Boolean(me))
        const official = data.classKind === 'official'
        setIsOfficialSession(official)
        // 공식 랭킹의 "내 기록" 고정에 쓴다(기기 단위).
        if (official && me?.officialPlayerId) rememberOfficialPlayer(data.classId, me.officialPlayerId)
      })
      .catch(() => {})
  }, [sessionId, isV2, myPlayerUuid])

  // 5판에는 부동산이 없으므로 부동산 탭을 보던 중이면 총자산으로 돌린다.
  useEffect(() => {
    if (!showRealEstate && category === 'realEstate') {
      setRows([])
      setCategory('totalAssets')
    }
  }, [showRealEstate, category])

  useEffect(() => {
    setLoading(true)
    setError(null)

    if (isV2 && scope === 'class' && myClassId === undefined) return

    if (isV2 && scope === 'team') {
      fetch(`/api/results/${sessionId}`)
        .then(r => { if (!r.ok) throw new Error(); return r.json() })
        .then(data => {
          // 서버는 항상 total_assets 순으로만 정렬해 내려주므로, 선택된
          // 카테고리(총자산/주식/부동산) 값 기준으로 다시 정렬하고 등수를
          // 새로 매긴다. 전체·수업 스코프는 서버가 정렬하지만 팀 스코프는
          // 여기서 처리한다.
          const vk = VALUE_KEYS[category]
          const players = (data.players ?? [])
            .map(p => ({
              ...p,
              // 순자산 = 현금 + 주식평가액 + 부동산평가액 (성공열쇠 배수 미적용).
              // 팀 스코프 응답엔 netWorth가 없으므로 여기서 계산한다.
              netWorth: (p.cash ?? 0) + (p.stockValue ?? 0) + (p.realEstateValue ?? 0),
              stockPrices: data.stockPrices,
              realEstatePrices: data.realEstatePrices,
              boardCount: toBoardCount(data.boardCount),
            }))
            .sort((a, b) => (b[vk] ?? 0) - (a[vk] ?? 0))
            .map((p, i) => ({ ...p, rank: i + 1 }))
          setRows(players)
          setLoading(false)
        })
        .catch(() => { setError('불러오는 중 오류가 발생했습니다.'); setLoading(false) })
      return
    }

    const params = new URLSearchParams()
    if (isV2 && scope === 'class') params.set('classId', myClassId)
    if (category !== 'totalAssets') params.set('category', category)
    if (!(isV2 && scope === 'class')) params.set('boardCount', String(boardCount))
    const query = params.toString()

    fetch(`/api/rankings${query ? `?${query}` : ''}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => { setRows(data); setLoading(false) })
      .catch(() => { setError('불러오는 중 오류가 발생했습니다.'); setLoading(false) })
  }, [category, scope, sessionId, isV2, myClassId, boardCount])

  const valueKey = VALUE_KEYS[category]
  const podiumRows = rows.slice(0, 3)

  // 결과 화면에서는 복사 성공 안내를 띄우지 않고, 실패했을 때만 알린다.
  async function handleCopyLink() {
    const notice = await copyGameResultLink(sessionId)
    setShareNotice(notice === LINK_COPIED_NOTICE ? '' : notice)
  }

  function handleKakaoShare() {
    setShareNotice(shareGameResultToKakao(sessionId))
  }

  // 연결이 끊겨 내 기록(playerUuid)을 잃은 참가자도 랭킹에서 자기 행을 골라 보고서를 볼 수 있게 한다.
  // 팀 스코프 행에는 sessionId가 없으므로 현재 결과 화면의 sessionId를 쓴다.
  function reportPath(row) {
    const rowSessionId = row.sessionId ?? sessionId
    if (!rowSessionId || !row.playerUuid) return null
    return `/result/${rowSessionId}/report?player=${encodeURIComponent(row.playerUuid)}`
  }

  function handleRowClick(row) {
    // 게임에 참여하지 않은 방문자는 게임 시작 화면에서 시작하게 한다.
    if (!row || row.isPlaceholder) {
      navigate('/game')
      return
    }
    setViewingPlayer(row)
  }

  return (
    <div className={styles.page}>
      {isV2 ? <BackButton to="/game" label="처음으로" /> : <BackButton />}
      <div className={styles.shareActions}>
        {isV2 && (
          <>
            <button
              type="button"
              className={`${styles.shareIconBtn} ${styles.kakaoIconBtn}`}
              onClick={handleKakaoShare}
              aria-label="카카오톡 공유하기"
            >
              <img className={styles.shareIconImg} src="/icons/mode_comment.png" alt="" aria-hidden="true" />
            </button>
            <button type="button" className={styles.shareIconBtn} onClick={handleCopyLink} aria-label="링크 복사하기">
              <img className={styles.shareIconImg} src="/icons/link_2.png" alt="" aria-hidden="true" />
            </button>
            <a className={styles.surveyBtn} href={SURVEY_URL} target="_blank" rel="noopener noreferrer">
              만족도 조사
            </a>
            {hasMyResult && (
              <button type="button" className={styles.surveyBtn} onClick={() => navigate(`/result/${sessionId}/report`)}>
                경제적 잠재력 유형
              </button>
            )}
          </>
        )}
        {canViewOfficial && (
          <button
            type="button"
            className={`${styles.shareIconBtn} ${styles.officialIconBtn}`}
            onClick={() => navigate('/ranking/official')}
            aria-label="공식 랭킹 보러가기"
            title="공식 랭킹 보러가기"
          >
            <span className={styles.trophyIcon} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className={styles.inner}>
        <div className={styles.header}>
          <h1 className={styles.title}>랭킹</h1>
          <p className={styles.subtitle}>총 자산 순위를 확인하세요</p>
          {shareNotice && <p role="status" className={styles.subtitle}>{shareNotice}</p>}
        </div>
        <div className={styles.topTabs}>
          {categoryTabs.map(tab => (
            <button
              key={tab.key}
              className={`${styles.topTab} ${category === tab.key ? styles.topTabActive : ''}`}
              onClick={() => {
                // rows를 함께 비워야 이전 탭의 데이터(다른 valueKey 형태)가
                // 새 탭의 렌더에 잘못 섞여 RankingPodium이 깨지는 것을 막는다.
                setRows([])
                setCategory(tab.key)
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isV2 && (
          <div className={styles.tabs}>
            {SCOPE_TABS.map(tab => {
              const isContestTab = tab.key === 'class' && isOfficialSession
              return (
                <button
                  key={tab.key}
                  className={`${styles.tab} ${scope === tab.key ? styles.tabActive : ''}`}
                  onClick={() => {
                    // 대회의 총자산 순위는 불공정하므로 공식 랭킹(순위 포인트)으로 보낸다.
                    if (isContestTab) {
                      navigate(`/ranking/official?classId=${encodeURIComponent(myClassId)}`)
                      return
                    }
                    setRows([])
                    setScope(tab.key)
                  }}
                >
                  {isContestTab ? '대회' : tab.label}
                </button>
              )
            })}
          </div>
        )}

        {(!isV2 || scope === 'global') && (
          <BoardCountFilter
            value={boardCount}
            onChange={next => { setRows([]); setBoardCount(next) }}
          />
        )}

        <hr className={styles.divider} />

        {loading && <p className={styles.message}>불러오는 중...</p>}
        {error && <p className={styles.message}>{error}</p>}
        {!loading && !error && (
          <RankingTable
            rows={rows}
            valueKey={valueKey}
            highlightPlayerUuid={isV2 ? myPlayerUuid : undefined}
            onRowClick={handleRowClick}
            podium={
              // 순위 1~3위가 모두 있을 때만 시상대를 보여준다. 아래 목록에도 동일한
              // 상위 랭커가 다시 나타나므로, 일부만 채워진 시상대는 오히려 어색하다.
              // 목록과 같은 스크롤 영역 안에 있어야 하므로 RankingTable에 넘겨 그
              // 안에서 렌더링한다.
              podiumRows.length === 3
                ? <RankingPodium rows={podiumRows} valueKey={valueKey} onRowClick={handleRowClick} />
                : null
            }
          />
        )}
      </div>

      {viewingPlayer && (
        <div className={styles.overlay} onClick={() => setViewingPlayer(null)}>
          <div className={`${styles.popup} admin-theme`} onClick={e => e.stopPropagation()}>
            <AdminEditModal
              player={toAdminPlayer(viewingPlayer)}
              prices={toAdminPrices(viewingPlayer)}
              onClose={() => setViewingPlayer(null)}
              hideRealEstate={!hasRealEstate(viewingPlayer.boardCount)}
              readOnly
              headerAction={reportPath(viewingPlayer) && (
                <button
                  type="button"
                  className={styles.reportBtn}
                  onClick={() => navigate(reportPath(viewingPlayer))}
                >
                  경제적 잠재력 유형 보고서
                </button>
              )}
            />
          </div>
        </div>
      )}
    </div>
  )
}
