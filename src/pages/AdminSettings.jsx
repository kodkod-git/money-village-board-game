import { useState } from 'react'
import { adminFetch } from '../utils/adminAuth'
import UserManagement from '../components/admin/UserManagement'
import styles from './AdminSettings.module.css'

// 폼 하나의 제출 상태(진행 중·결과 문구)를 관리한다.
function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null) // { kind: 'ok' | 'error', text }

  async function run(request, okText) {
    setBusy(true)
    setMessage(null)
    try {
      const res = await request()
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setMessage({ kind: 'error', text: data?.error ?? '오류가 발생했습니다' })
        return false
      }
      setMessage({ kind: 'ok', text: okText })
      const body = await res.json().catch(() => null)
      return body ?? true
    } catch {
      setMessage({ kind: 'error', text: '서버에 연결하지 못했습니다' })
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, message, run }
}

function FormMessage({ message }) {
  if (!message) return null
  return <p role="status" className={message.kind === 'ok' ? styles.ok : styles.error}>{message.text}</p>
}

function jsonRequest(url, method, body) {
  return () => adminFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function PasswordChangeForm() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const ok = await run(jsonRequest('/api/auth/me/password', 'PUT', { currentPassword, newPassword }), '비밀번호를 바꿨습니다')
    if (ok) { setCurrentPassword(''); setNewPassword('') }
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>비밀번호 변경</h2>
      <label className={styles.field}>
        <span className={styles.label}>현재 비밀번호</span>
        <input className={styles.input} type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>새 비밀번호</span>
        <input className={styles.input} type="password" autoComplete="new-password" placeholder="8자 이상" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={styles.primaryBtn} disabled={busy}>비밀번호 바꾸기</button>
    </form>
  )
}

function EmailForm({ initialEmail, onSaved }) {
  const [email, setEmail] = useState(initialEmail ?? '')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const result = await run(jsonRequest('/api/auth/me/email', 'PUT', { email: email.trim() }), '이메일을 저장했습니다')
    if (result) {
      setEmail(result.user?.email ?? '')
      onSaved()
    }
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>이메일</h2>
      <p className={styles.formHint}>비밀번호를 잊었을 때 재설정 메일을 받을 주소예요. 이메일로도 로그인할 수 있어요.</p>
      <label className={styles.field}>
        <span className={styles.label}>이메일 주소</span>
        <input className={styles.input} type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={styles.primaryBtn} disabled={busy}>이메일 저장</button>
    </form>
  )
}

export default function AdminSettings({ profile, onLogout, onAccountChanged }) {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>설정</h1>
        <p className={styles.subtitle}>계정 정보를 확인하고 로그아웃할 수 있습니다</p>
      </div>
      <div className={styles.content}>
        <div className={styles.card}>
          <div>
            <p className={styles.label}>로그인 계정</p>
            <p className={styles.username}>{profile.username}</p>
          </div>
          <button type="button" className={styles.logoutBtn} onClick={onLogout}>로그아웃</button>
        </div>
        <PasswordChangeForm />
        <EmailForm initialEmail={profile.email} onSaved={onAccountChanged} />
        {profile.isSuper && <UserManagement currentUserId={profile.id} />}
      </div>
    </div>
  )
}
