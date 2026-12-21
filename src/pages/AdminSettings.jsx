import { Link } from 'react-router-dom'
import UserManagement from '../components/admin/UserManagement'
import ui from '../components/account/account.module.css'
import styles from './AdminSettings.module.css'

// 비밀번호·이메일·탈퇴는 내 계정(/account)에서 한다.
export default function AdminSettings({ profile, onLogout }) {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>설정</h1>
        <p className={styles.subtitle}>
          {profile.isSuper ? '로그아웃과 회원 관리를 할 수 있습니다' : '로그아웃할 수 있습니다'}
        </p>
      </div>
      <div className={styles.content}>
        <div className={`${ui.box} ${styles.accountBox}`}>
          <div>
            <p className={styles.accountLabel}>로그인 계정</p>
            <p className={styles.username}>{profile.username}</p>
          </div>
          <div className={styles.actions}>
            <Link to="/account" className={ui.secondaryBtn}>내 계정</Link>
            <button type="button" className={ui.secondaryBtn} onClick={onLogout}>로그아웃</button>
          </div>
        </div>
        {profile.isSuper && <UserManagement currentUserId={profile.id} />}
      </div>
    </div>
  )
}
