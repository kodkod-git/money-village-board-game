import { useCallback, useEffect, useState } from 'react'
import { adminFetch } from '../../utils/adminAuth'
import ConfirmDialog from './ConfirmDialog'
import styles from './UserManagement.module.css'

const ROLE_LABELS = { member: '일반 회원', teacher: '교사', master: '마스터' }

function loginLabel(user) {
  return user.username ?? user.email ?? user.displayName ?? user.id
}

function isTeacherRequest(user) {
  return user.signupRole === 'teacher' && user.role === 'member' && !user.withdrawnAt
}

function badgesOf(user) {
  if (user.withdrawnAt) return ['탈퇴']
  const badges = []
  if (user.selfSignup) badges.push('가입 회원')
  if (isTeacherRequest(user)) badges.push('교사 신청')
  if (user.email && !user.emailVerified) badges.push('미인증')
  return badges
}

function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('ko-KR') : '-'
}

async function readError(res) {
  const data = await res.json().catch(() => null)
  return data?.error ?? '오류가 발생했습니다'
}

function CreateUserForm({ onCreated }) {
  const [loginValue, setLoginValue] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('teacher')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    const value = loginValue.trim()
    const idField = value.includes('@') ? { email: value } : { username: value }
    setBusy(true)
    setMessage(null)
    try {
      const res = await adminFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...idField, displayName, password, role }),
      })
      if (!res.ok) {
        setMessage({ kind: 'error', text: await readError(res) })
        return
      }
      setMessage({ kind: 'ok', text: `${value} 계정을 만들었습니다` })
      setLoginValue('')
      setDisplayName('')
      setPassword('')
      onCreated()
    } catch {
      setMessage({ kind: 'error', text: '서버에 연결하지 못했습니다' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={styles.createForm} onSubmit={handleSubmit}>
      <label className={styles.field}>
        <span>아이디 또는 이메일</span>
        <input value={loginValue} autoComplete="off" onChange={e => setLoginValue(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>표시 이름</span>
        <input value={displayName} autoComplete="off" onChange={e => setDisplayName(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>초기 비밀번호</span>
        <input type="password" placeholder="8자 이상" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span>역할</span>
        <select value={role} onChange={e => setRole(e.target.value)}>
          {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {message && <p role="status" className={message.kind === 'ok' ? styles.ok : styles.error}>{message.text}</p>}
      <button type="submit" className={styles.primaryBtn} disabled={busy}>계정 만들기</button>
    </form>
  )
}

export default function UserManagement({ currentUserId }) {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState('')
  const [confirmTarget, setConfirmTarget] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [view, setView] = useState('all')
  const [showWithdrawn, setShowWithdrawn] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/users')
      if (!res.ok) {
        setError(await readError(res))
        return
      }
      setUsers((await res.json()).users)
      setError('')
    } catch {
      setError('서버에 연결하지 못했습니다')
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function changeRole(user, role) {
    setError('')
    setBusyId(user.id)
    try {
      const res = await adminFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      })
      if (!res.ok) {
        const text = await readError(res)
        await load()
        setError(text)
        return
      }
      await load()
    } catch {
      setError('서버에 연결하지 못했습니다')
    } finally {
      setBusyId(null)
    }
  }

  async function deactivate(user) {
    setConfirmTarget(null)
    setError('')
    setBusyId(user.id)
    try {
      const res = await adminFetch(`/api/admin/users/${user.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const text = await readError(res)
        await load()
        setError(text)
        return
      }
      await load()
    } catch {
      setError('서버에 연결하지 못했습니다')
    } finally {
      setBusyId(null)
    }
  }

  const visibleUsers = (users ?? []).filter(user => (showWithdrawn || !user.withdrawnAt) && (view === 'all' || isTeacherRequest(user)))

  return (
    <section className={styles.card} aria-labelledby="user-management-title">
      <h2 id="user-management-title" className={styles.title}>회원 관리</h2>
      <CreateUserForm onCreated={load} />
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {users && (
        <>
        <div className={styles.filters}>
          <label>
            보기{' '}
            <select value={view} onChange={e => setView(e.target.value)}>
              <option value="all">전체</option>
              <option value="teacherRequests">교사 신청</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={showWithdrawn} onChange={e => setShowWithdrawn(e.target.checked)} />
            탈퇴한 계정도 보기
          </label>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">아이디</th>
                <th scope="col">이메일</th>
                <th scope="col">이름</th>
                <th scope="col">역할</th>
                <th scope="col">가입일</th>
                <th scope="col">마지막 로그인</th>
                <th scope="col">상태</th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map(user => {
                const withdrawn = Boolean(user.withdrawnAt)
                const inactive = Boolean(user.deactivatedAt)
                const isSelf = user.id === currentUserId
                const label = loginLabel(user)
                return (
                  <tr key={user.id} className={inactive ? styles.inactive : undefined}>
                    <td>{user.username ?? '-'}</td>
                    <td>{user.email ?? '-'}</td>
                    <td>
                      {user.displayName ?? '-'}
                      {badgesOf(user).map(badge => <span key={badge} className={styles.badge}>{badge}</span>)}
                    </td>
                    <td>
                      <select
                        aria-label={`${label} 역할`}
                        value={user.role}
                        disabled={withdrawn || inactive || isSelf || busyId === user.id}
                        onChange={e => changeRole(user, e.target.value)}
                      >
                        {Object.entries(ROLE_LABELS).map(([value, text]) => (
                          <option key={value} value={value} disabled={value !== 'member' && user.selfSignup && !user.emailVerified}>{text}</option>
                        ))}
                      </select>
                    </td>
                    <td>{formatDate(user.createdAt)}</td>
                    <td>{formatDate(user.lastLoginAt)}</td>
                    <td>
                      {withdrawn ? '-' : inactive ? '비활성' : isSelf ? '나' : (
                        <button type="button" className={styles.dangerBtn} aria-label={`${label} 비활성화`} disabled={busyId === user.id} onClick={() => setConfirmTarget(user)}>
                          비활성화
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
      {confirmTarget && (
        <ConfirmDialog
          title={`${loginLabel(confirmTarget)} 계정을 비활성화할까요?`}
          description="이 계정은 바로 로그아웃되고 다시 로그인할 수 없어요."
          cancelLabel="취소"
          confirmLabel="비활성화"
          onCancel={() => setConfirmTarget(null)}
          onConfirm={() => deactivate(confirmTarget)}
        />
      )}
    </section>
  )
}
