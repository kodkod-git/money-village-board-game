import { useState } from 'react'
import { Link } from 'react-router-dom'
import useBodyClass from '../hooks/useBodyClass'
import useSignupConfig from '../auth/useSignupConfig'
import { useAuth } from '../auth/AuthProvider'
import { postJson } from '../auth/postJson'
import { LEGAL_VERSIONS } from '../../shared/legalVersions.js'
import nameStyles from './NameInput.module.css'
import loginStyles from './LoginPage.module.css'
import styles from './SignupPage.module.css'

const MIN_PASSWORD_LENGTH = 8
const CONSENT_ITEMS = [
  { key: 'terms', label: '[필수] 이용약관', href: '/terms' },
  { key: 'privacy', label: '[필수] 개인정보 수집·이용', href: '/privacy' },
  { key: 'marketing', label: '[선택] 소식·마케팅 수신', href: null },
]

function Shell({ title, subtitle, children }) {
  useBodyClass('onboarding-mode')
  return (
    <div className={nameStyles.page}>
      <div className={nameStyles.header}>
        <h1 className={nameStyles.title}>{title}</h1>
        {subtitle && <p className={nameStyles.subtitle}>{subtitle}</p>}
      </div>
      <div className={nameStyles.card}>{children}</div>
    </div>
  )
}

export default function SignupPage() {
  const config = useSignupConfig()
  const { user } = useAuth()
  const [under14, setUnder14] = useState(false)
  const [age14, setAge14] = useState(false)
  const [consents, setConsents] = useState({ terms: false, privacy: false, marketing: false })
  const [form, setForm] = useState({ email: '', password: '', passwordConfirm: '', displayName: '', signupRole: '', affiliation: '', website: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState(null)

  if (user) {
    return (
      <Shell title="이미 로그인되어 있어요" subtitle="새로 가입하려면 먼저 로그아웃해 주세요">
        <p className={loginStyles.hint}><Link to="/account">내 정보로</Link></p>
      </Shell>
    )
  }
  if (config.loading) return null
  if (!config.signupEnabled) {
    return (
      <Shell title="회원가입은 준비 중이에요" subtitle="곧 열 예정이에요">
        <p className={loginStyles.hint}><Link to="/login">로그인으로</Link></p>
      </Shell>
    )
  }
  if (under14) {
    return (
      <Shell title="가입할 수 없어요" subtitle="만 14세 미만은 가입할 수 없어요. 보호자와 함께 학원으로 문의해 주세요">
        <p className={loginStyles.hint}><Link to="/">홈으로</Link></p>
      </Shell>
    )
  }
  if (sentTo) {
    return (
      <Shell title="메일함을 확인해 주세요" subtitle={`${sentTo}(으)로 인증 메일을 보냈어요`}>
        <p className={loginStyles.hint}>24시간 안에 메일의 링크를 눌러야 가입이 끝나요. 메일이 없으면 스팸함도 확인해 주세요.</p>
        <p className={loginStyles.hint}><Link to="/login">로그인으로</Link></p>
      </Shell>
    )
  }

  const allAgreed = age14 && consents.terms && consents.privacy && consents.marketing
  const requiredAgreed = age14 && consents.terms && consents.privacy
  const filled = form.email.trim() && form.password && form.passwordConfirm && form.displayName.trim()
  const set = key => e => setForm(prev => ({ ...prev, [key]: e.target.value }))

  function toggleAll(checked) {
    setAge14(checked)
    setConsents({ terms: checked, privacy: checked, marketing: checked })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (form.password.length < MIN_PASSWORD_LENGTH) { setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 해요`); return }
    if (form.password !== form.passwordConfirm) { setError('비밀번호 확인이 달라요'); return }
    setBusy(true)
    const email = form.email.trim()
    const result = await postJson('/api/auth/signup', {
      email,
      password: form.password,
      displayName: form.displayName.trim(),
      signupRole: form.signupRole,
      affiliation: form.affiliation.trim(),
      consents: { age14, ...consents },
      versions: LEGAL_VERSIONS,
      website: form.website,
    })
    setBusy(false)
    if (result.status === 202) { setSentTo(email); return }
    setError(result.data?.error ?? '가입하지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  return (
    <Shell title="회원가입" subtitle="만 14세 이상만 가입할 수 있어요">
      <form className={styles.form} onSubmit={handleSubmit}>
        <fieldset className={styles.section}>
          <legend>나이 확인</legend>
          <label className={styles.check}>
            <input type="checkbox" checked={age14} onChange={e => setAge14(e.target.checked)} />
            만 14세 이상입니다
          </label>
          <button type="button" className={styles.linkBtn} onClick={() => setUnder14(true)}>만 14세 미만이에요</button>
        </fieldset>

        <fieldset className={styles.section}>
          <legend>동의</legend>
          <label className={`${styles.check} ${styles.all}`}>
            <input type="checkbox" checked={allAgreed} onChange={e => toggleAll(e.target.checked)} />
            전체 동의
          </label>
          {CONSENT_ITEMS.map(item => (
            <div key={item.key} className={styles.consentRow}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={consents[item.key]}
                  onChange={e => setConsents(prev => ({ ...prev, [item.key]: e.target.checked }))}
                />
                {item.label}
              </label>
              {item.href && <a href={item.href} target="_blank" rel="noopener noreferrer" className={styles.view}>보기</a>}
            </div>
          ))}
        </fieldset>

        <fieldset className={styles.section}>
          <legend>정보 입력</legend>
          <label className={styles.field}>
            <span>이메일</span>
            <input type="email" autoComplete="email" value={form.email} onChange={set('email')} />
          </label>
          <label className={styles.field}>
            <span>비밀번호</span>
            <input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </label>
          <label className={styles.field}>
            <span>비밀번호 확인</span>
            <input type="password" autoComplete="new-password" value={form.passwordConfirm} onChange={set('passwordConfirm')} />
          </label>
          <label className={styles.field}>
            <span>표시 이름</span>
            <input maxLength={20} value={form.displayName} onChange={set('displayName')} />
          </label>
          <label className={styles.field}>
            <span>역할 (선택)</span>
            <select value={form.signupRole} onChange={set('signupRole')}>
              <option value="">선택 안 함</option>
              <option value="parent">학부모</option>
              <option value="teacher">교사</option>
              <option value="other">기타</option>
            </select>
          </label>
          {form.signupRole === 'teacher' && <p className={styles.note}>교사 권한은 학원 확인 후 부여돼요</p>}
          <label className={styles.field}>
            <span>소속 (선택)</span>
            <input maxLength={40} value={form.affiliation} onChange={set('affiliation')} />
          </label>
          {/* 자동 가입 프로그램만 채우는 숨은 칸 */}
          <div className={styles.trap} aria-hidden="true">
            <label>웹사이트<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
          </div>
        </fieldset>

        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button type="submit" className={nameStyles.gradBtn} disabled={!requiredAgreed || !filled || busy}>가입하기</button>
        <p className={loginStyles.hint}><Link to="/login">이미 계정이 있어요</Link></p>
      </form>
    </Shell>
  )
}
