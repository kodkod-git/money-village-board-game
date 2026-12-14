import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import useBodyClass from '../hooks/useBodyClass'
import { PasswordChangeForm, EmailForm, useSubmit, FormMessage, jsonRequest } from './AdminSettings'
import settingsStyles from './AdminSettings.module.css'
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
    <form className={settingsStyles.formCard} onSubmit={handleSubmit}>
      <h2 className={settingsStyles.formTitle}>내 정보</h2>
      <label className={settingsStyles.field}>
        <span className={settingsStyles.label}>표시 이름</span>
        <input className={settingsStyles.input} maxLength={20} value={displayName} onChange={e => setDisplayName(e.target.value)} />
      </label>
      {user.selfSignup && (
        <label className={settingsStyles.field}>
          <span className={settingsStyles.label}>역할</span>
          <select className={settingsStyles.input} value={signupRole} onChange={e => setSignupRole(e.target.value)}>
            <option value="">선택 안 함</option>
            <option value="parent">학부모</option>
            <option value="teacher">교사</option>
            <option value="other">기타</option>
          </select>
        </label>
      )}
      <label className={settingsStyles.field}>
        <span className={settingsStyles.label}>소속</span>
        <input className={settingsStyles.input} maxLength={40} value={affiliation} onChange={e => setAffiliation(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={settingsStyles.primaryBtn} disabled={busy}>저장</button>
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
    <section className={settingsStyles.formCard}>
      <h2 className={settingsStyles.formTitle}>소식 수신</h2>
      <label className={styles.check}>
        <input type="checkbox" checked={agreed} disabled={busy} onChange={handleChange} />
        소식·마케팅 수신 동의
      </label>
      <p className={settingsStyles.formHint}>언제든 철회할 수 있어요.</p>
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

  if (!open) {
    return <button type="button" className={styles.withdrawOpen} onClick={() => setOpen(true)}>회원 탈퇴</button>
  }
  return (
    <section className={`${settingsStyles.formCard} ${styles.danger}`}>
      <h2 className={settingsStyles.formTitle}>회원 탈퇴</h2>
      <p className={settingsStyles.formHint}>탈퇴하면 계정 정보가 지워지고 되돌릴 수 없어요</p>
      <form onSubmit={handleSubmit}>
        <label className={settingsStyles.field}>
          <span className={settingsStyles.label}>현재 비밀번호</span>
          <input className={settingsStyles.input} type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
        </label>
        <FormMessage message={message} />
        <button type="submit" className={styles.withdrawBtn} disabled={busy || !currentPassword}>탈퇴하기</button>
      </form>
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
    <main className={styles.page}>
      <h1 className={styles.title}>내 계정</h1>
      <ProfileForm user={user} onSaved={handleSaved} />
      <MarketingToggle agreed={Boolean(user.marketingAgreed)} onSaved={handleSaved} />
      <PasswordChangeForm />
      <EmailForm initialEmail={user.email} emailVerified={Boolean(user.emailVerified)} onSaved={() => refresh?.()} />
      <WithdrawSection onWithdrawn={handleWithdrawn} />
    </main>
  )
}
