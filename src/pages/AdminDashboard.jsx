import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, isStaffRole } from '../auth/AuthProvider'
import PendingAccount, { pendingOf } from '../auth/PendingAccount'
import AdminClassList from './AdminClassList'
import AdminClassDashboard from './AdminClassDashboard'
import AdminRankingView from './AdminRankingView'
import AdminSettings from './AdminSettings'
import AdminResponseAnalytics from './AdminResponseAnalytics'
import AdminAllResults from './AdminAllResults'
import EftiRecordPage from '../features/eftiRecord/EftiRecordPage'
import ConfirmDialog from '../components/admin/ConfirmDialog'
import AdminShell from '../components/admin/AdminShell'
import useIsAdminMobile from '../hooks/useIsAdminMobile'
import styles from './AdminDashboard.module.css'

// 모바일에서는 PC에서만 볼 수 있는 분석 화면을 열지 않는다.
const DESKTOP_ONLY_SECTIONS = ['responses', 'all-results', 'efti-record']

export default function AdminDashboard() {
  const { user, loading, logout } = useAuth()
  const navigate = useNavigate()
  // 기존 하위 화면들이 쓰던 profile 모양(username, isSuper)을 유지한다.
  const profile = useMemo(() => (user && isStaffRole(user.role)
    ? {
        id: user.id,
        username: user.username ?? user.email,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
        displayName: user.displayName,
        role: user.role,
        isSuper: user.role === 'master',
      }
    : null), [user])
  const [selectedClass, setSelectedClass] = useState(null)
  const [section, setSection] = useState('classes')
  // EFTI 성향기록 입력 중 저장하지 않은 내용이 있으면 메뉴를 옮기기 전에 묻는다.
  const [eftiDirty, setEftiDirty] = useState(false)
  const [pendingSection, setPendingSection] = useState(null)
  const isMobile = useIsAdminMobile()
  // section은 그대로 두어, 창을 다시 넓히면 보던 화면으로 돌아온다.
  const desktopOnly = isMobile && DESKTOP_ONLY_SECTIONS.includes(section)

  // 로그인 화면은 다른 페이지들과 동일하게 폰 프레임 카드 안에 보여주고,
  // 로그인 이후(수업 목록/수업 대시보드)에만 화면 전체를 쓰는 관리자 모드로 전환한다.
  useEffect(() => {
    // 인증·약관 동의가 남은 가입 교사에게는 관리자 화면 대신 안내가 보이므로 관리자 모드로 바꾸지 않는다.
    document.body.classList.toggle('admin-mode', Boolean(profile) && !pendingOf(user))
    return () => document.body.classList.remove('admin-mode')
  }, [profile, user])

  // 로그인이 없거나 풀리면 로그인 화면으로 보낸다.
  useEffect(() => {
    if (!loading && !user) navigate('/login?next=%2Fadmin', { replace: true })
  }, [loading, user, navigate])

  async function handleLogout() {
    setSelectedClass(null)
    setSection('classes')
    await logout()
  }

  function handleSelectClass(cls) {
    setSelectedClass(cls)
    setSection('team-status')
  }

  // 'account'는 관리자 화면 밖(/account)으로 나간다.
  function openSection(key) {
    if (key === 'account') navigate('/account')
    else setSection(key)
  }

  function handleNavigate(key) {
    if ((key === 'team-status' || key === 'ranking') && !selectedClass) return
    if ((key === 'responses' || key === 'all-results') && !profile?.isSuper) return
    if (section === 'efti-record' && eftiDirty && key !== section) {
      setPendingSection(key)
      return
    }
    openSection(key)
  }

  if (loading || !user) return null
  const pending = pendingOf(user)
  if (pending) return <PendingAccount reason={pending} />
  if (!profile) {
    return (
      <div className={styles.noPermission}>
        <h1>교사 권한이 필요합니다</h1>
        <p>관리자 화면은 교사 계정만 쓸 수 있어요. 권한이 필요하면 마스터 관리자에게 요청해주세요.</p>
        <div className={styles.noPermissionActions}>
          <button type="button" onClick={() => navigate('/')}>홈으로</button>
          <button type="button" onClick={handleLogout}>로그아웃</button>
        </div>
      </div>
    )
  }

  return (
    <AdminShell
      activeSection={section}
      onNavigate={handleNavigate}
      teamStatusDisabled={!selectedClass}
      isSuper={Boolean(profile.isSuper)}
    >
      {!profile.emailVerified && (
        <div className={styles.emailNotice} role="note">
          <span>이메일을 인증하면 비밀번호를 잊었을 때 재설정할 수 있어요</span>
          <button type="button" className={styles.emailNoticeBtn} onClick={() => handleNavigate('account')}>내 계정으로</button>
        </div>
      )}
      {section === 'classes' && (
        <AdminClassList profile={profile} onSelectClass={handleSelectClass} onLogout={handleLogout} />
      )}
      {section === 'team-status' && selectedClass && (
        <AdminClassDashboard
          classId={selectedClass.id}
          initialName={selectedClass.name}
          kind={selectedClass.kind ?? 'class'}
          boardCount={selectedClass.boardCount ?? 6}
        />
      )}
      {section === 'ranking' && selectedClass && (
        <AdminRankingView
          classId={selectedClass.id}
          classDisplayName={selectedClass.name}
          boardCount={selectedClass.boardCount ?? 6}
          onGoToTeamStatus={() => handleNavigate('team-status')}
        />
      )}
      {desktopOnly && <p className={styles.desktopOnly}>PC에서 이용해 주세요</p>}
      {!desktopOnly && section === 'responses' && profile.isSuper && <AdminResponseAnalytics />}
      {!desktopOnly && section === 'all-results' && profile.isSuper && <AdminAllResults />}
      {!desktopOnly && section === 'efti-record' && (
        <EftiRecordPage profile={profile} onDirtyChange={setEftiDirty} />
      )}
      {pendingSection && (
        <ConfirmDialog
          title="저장하지 않은 내용이 있어요"
          description="다른 메뉴로 가면 입력한 내용이 사라져요."
          cancelLabel="취소"
          confirmLabel="계속"
          onCancel={() => setPendingSection(null)}
          onConfirm={() => {
            setEftiDirty(false)
            openSection(pendingSection)
            setPendingSection(null)
          }}
        />
      )}
      {section === 'settings' && <AdminSettings profile={profile} onLogout={handleLogout} />}
    </AdminShell>
  )
}
