// /api/admin/users: 마스터 전용 회원 관리 (목록·생성·역할 변경·비활성화).
import express from 'express'
import { publicUser, isValidEmail, ROLES, MIN_PASSWORD_LENGTH } from './users.js'
import { requireRole } from './middleware.js'

function adminView(user) {
  return {
    ...publicUser(user),
    createdAt: user.createdAt ?? null,
    lastLoginAt: user.lastLoginAt ?? null,
    deactivatedAt: user.deactivatedAt ?? null,
  }
}

function isSelf(req) {
  return String(req.params.id).toLowerCase() === String(req.user.id).toLowerCase()
}

function optionalString(v) {
  return v === undefined || v === null || v === '' || typeof v === 'string'
}

async function isLastActiveMaster(users, target) {
  if (target.role !== 'master' || target.deactivatedAt) return false
  return (await users.countActiveMasters()) <= 1
}

export function createUserAdminRouter({ users, sessions, accountLimiter }) {
  const router = express.Router()
  router.use(requireRole('master'))

  router.get('/', async (_req, res) => {
    res.json({ users: (await users.listUsers()).map(adminView) })
  })

  router.post('/', accountLimiter, async (req, res) => {
    const { username, email, displayName, password, role = 'teacher' } = req.body ?? {}
    if (!optionalString(username) || !optionalString(email) || !optionalString(displayName)) {
      return res.status(400).json({ error: '입력 형식이 올바르지 않습니다' })
    }
    if (!username?.trim() && !email?.trim()) return res.status(400).json({ error: '아이디나 이메일 중 하나를 입력해주세요' })
    if (email?.trim() && !isValidEmail(email)) return res.status(400).json({ error: '이메일 형식이 올바르지 않습니다' })
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    if (!ROLES.includes(role)) return res.status(400).json({ error: '역할이 올바르지 않습니다' })
    try {
      const created = await users.createUser({ username, email: email?.trim() || null, displayName, password, role })
      res.status(201).json({ user: adminView(created) })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 사용 중인 아이디 또는 이메일입니다' })
      throw err
    }
  })

  router.patch('/:id', async (req, res) => {
    const { role } = req.body ?? {}
    if (!ROLES.includes(role)) return res.status(400).json({ error: '역할이 올바르지 않습니다' })
    const target = await users.getUser(req.params.id)
    if (!target) return res.status(404).json({ error: '계정을 찾을 수 없습니다' })
    if (isSelf(req)) return res.status(400).json({ error: '자기 역할은 바꿀 수 없습니다' })
    if (role !== 'master' && (await isLastActiveMaster(users, target))) {
      return res.status(409).json({ error: '마지막 마스터는 강등할 수 없습니다' })
    }
    const updated = await users.updateRole(target.id, role)
    if (!updated) return res.status(404).json({ error: '계정을 찾을 수 없습니다' })
    await sessions.deleteUserSessions(target.id)
    res.json({ user: adminView(updated) })
  })

  router.delete('/:id', async (req, res) => {
    if (isSelf(req)) return res.status(400).json({ error: '자기 계정은 비활성화할 수 없습니다' })
    const target = await users.getUser(req.params.id)
    if (!target) return res.status(404).json({ error: '계정을 찾을 수 없습니다' })
    if (await isLastActiveMaster(users, target)) return res.status(409).json({ error: '마지막 마스터는 비활성화할 수 없습니다' })
    const deactivated = await users.deactivate(target.id)
    if (!deactivated) return res.status(404).json({ error: '계정을 찾을 수 없습니다' })
    await sessions.deleteUserSessions(target.id)
    res.status(204).end()
  })

  return router
}
