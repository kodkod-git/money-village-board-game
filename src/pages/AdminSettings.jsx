import { useState } from 'react'
import { adminFetch } from '../utils/adminAuth'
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
      return true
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
    const ok = await run(jsonRequest('/api/admin/me/password', 'PUT', { currentPassword, newPassword }), '비밀번호를 바꿨습니다')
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

function AccountCreateForm() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const { busy, message, run } = useSubmit()

  async function handleSubmit(e) {
    e.preventDefault()
    const name = username.trim()
    const ok = await run(jsonRequest('/api/admin/accounts', 'POST', { username: name, password }), `${name} 계정을 만들었습니다`)
    if (ok) { setUsername(''); setPassword('') }
  }

  return (
    <form className={styles.formCard} onSubmit={handleSubmit}>
      <h2 className={styles.formTitle}>계정 만들기</h2>
      <label className={styles.field}>
        <span className={styles.label}>새 계정 아이디</span>
        <input className={styles.input} autoComplete="off" value={username} onChange={e => setUsername(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>초기 비밀번호</span>
        <input className={styles.input} type="password" autoComplete="new-password" placeholder="8자 이상" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <FormMessage message={message} />
      <button type="submit" className={styles.primaryBtn} disabled={busy}>계정 만들기</button>
    </form>
  )
}

export default function AdminSettings({ profile, onLogout }) {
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
        {profile.isSuper && <AccountCreateForm />}
      </div>
    </div>
  )
}
