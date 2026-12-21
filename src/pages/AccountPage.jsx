import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth, isStaffRole } from '../auth/AuthProvider'
import useBodyClass from '../hooks/useBodyClass'
import { PasswordChangeForm, EmailForm, useSubmit, FormMessage, jsonRequest } from '../components/account/accountForms'
import ui from '../components/account/account.module.css'
import styles from './AccountPage.module.css'

function ProfileForm({ user, onSaved }) {
  const [displayName, setDisplayName] = useState(user.displayName ?? '')
  const [signupRole, setSignupRole] = useState(user.signupRole ?? '')
  const [affiliation, setAffiliation] = useState(user.affiliation ?? '')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const result = await run(jsonRequest('/api/auth/me/profile', 'PUT', { displayName, signupRole, affiliation }), '저장했어요')
    if (result) onSaved(result)
  }

  return (
    <form className={ui.box} onSubmit={handleSubmit}>
      <h2 className={ui.boxTitle}>내 정보</h2>
      <label className={ui.field}>
        <span className={ui.label}>표시 이름</span>
        <input className={ui.input} maxLength={20} value={displayName} onChange={e => setDisplayName(e.target.value)} />
      </label>
      {user.selfSignup && (
        <label className={ui.field}>
          <span className={ui.label}>역할</span>
          <select className={ui.input} value={signupRole} onChange={e => setSignupRole(e.target.value)}>
            <option value="">선택 안 함</option>
            <option value="parent">학부모</option>
            <option value="teacher">교사</option>
            <option value="other">기타</option>
          </select>
        </label>
      )}
      <label className={ui.field}>
        <span className={ui.label}>소속</span>
        <input className={ui.input} maxLength={40} value={affiliation} onChange={e => setAffiliation(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={ui.primaryBtn} disabled={busy}>저장</button>
    </form>
  )
}

function MarketingToggle({ agreed, onSaved }) {
  const { busy, message, run } = useSubmit()

  async function handleChange(e) {
    const next = e.target.checked
    const result = await run(jsonRequest('/api/auth/me/marketing', 'PUT', { agreed: next }), next ? '소식 수신에 동의했어요' : '소식 수신 동의를 철회했어요')
    if (result) onSaved(result)
  }

  return (
    <section className={ui.box}>
      <h2 className={ui.boxTitle}>소식 수신</h2>
      <label className={ui.check}>
        <input type="checkbox" checked={agreed} disabled={busy} onChange={handleChange} />
        소식·마케팅 수신 동의
      </label>
      <p className={ui.hint}>언제든 철회할 수 있어요.</p>
      <FormMessage message={message} />
    </section>
  )
}

function WithdrawSection({ onWithdrawn }) {
  const [open, setOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const result = await run(jsonRequest('/api/auth/me/withdraw', 'POST', { currentPassword }), '탈퇴했어요')
    setCurrentPassword('')
    if (result) onWithdrawn()
  }

  function handleCancel() {
    setOpen(false)
    setCurrentPassword('')
  }

  return (
    <section className={ui.box}>
      <h2 className={ui.boxTitle}>회원 탈퇴</h2>
      <p className={ui.hint}>탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요</p>
      {!open && <button type="button" className={ui.dangerBtn} onClick={() => setOpen(true)}>회원 탈퇴</button>}
      {open && (
        <form className={ui.form} onSubmit={handleSubmit}>
          <label className={ui.field}>
            <span className={ui.label}>현재 비밀번호</span>
            <input className={ui.input} type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
          </label>
          <FormMessage message={message} />
          <div className={styles.withdrawActions}>
            <button type="button" className={ui.secondaryBtn} disabled={busy} onClick={handleCancel}>취소</button>
            <button type="submit" className={ui.dangerBtn} disabled={busy || !currentPassword}>탈퇴하기</button>
          </div>
        </form>
      )}
    </section>
  )
}

export default function AccountPage() {
  const { user, refresh, setUser, clearUser } = useAuth()
  const navigate = useNavigate()
  // 폼이 여러 개라 폰 프레임을 벗어나 페이지 전체를 스크롤한다.
  useBodyClass('home-mode')
  if (!user) return null

  // 응답에 최신 사용자 정보가 있으면 그대로 쓰고, 없을 때만 다시 불러온다.
  function handleSaved(result) {
    if (result?.user) setUser(result.user)
    else refresh?.()
  }

  function handleWithdrawn() {
    clearUser()
    navigate('/', { replace: true })
  }

  return (
    <main className={`admin-theme ${styles.page}`}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>내 계정</h1>
          <p className={styles.subtitle}>계정 정보와 비밀번호를 관리할 수 있습니다</p>
        </div>
        <nav className={styles.nav} aria-label="바로가기">
          {isStaffRole(user.role) && <Link to="/admin" className={ui.link}>관리자 화면</Link>}
          <Link to="/" className={ui.link}>홈으로</Link>
        </nav>
      </header>
      <div className={styles.content}>
        <ProfileForm user={user} onSaved={handleSaved} />
        <PasswordChangeForm />
        <EmailForm initialEmail={user.email} emailVerified={Boolean(user.emailVerified)} onSaved={() => refresh?.()} />
        <MarketingToggle agreed={Boolean(user.marketingAgreed)} onSaved={handleSaved} />
        <WithdrawSection onWithdrawn={handleWithdrawn} />
      </div>
    </main>
  )
}
