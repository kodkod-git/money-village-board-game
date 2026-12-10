// /api/admin 아래 계정 API: 로그인, 마스터 전용 계정 생성, 내 비밀번호 변경.
// 공개 회원가입(/signup)은 없다. (docs/superpowers/specs/2026-12-10-security-gate-phase0-design.md)
import express from 'express'

export const MIN_PASSWORD_LENGTH = 8

function isValidPassword(pw) {
  return typeof pw === 'string' && pw.length >= MIN_PASSWORD_LENGTH
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0
}

// 주입 항목:
//   admins           { verifyAdminPassword, createAdmin, updateAdminPassword }
//   requireAdmin     인증 미들웨어 (req.admin = { adminId, username, isSuper })
//   signToken        (admin) => JWT 문자열
//   loginLimiters    /login에 순서대로 적용할 미들웨어 배열 (예: IP별 30회 + IP+아이디별 5회)
//   accountLimiter   /accounts용 (IP 기준)
//   passwordLimiter  /me/password용 (관리자 계정 기준, requireAdmin 뒤에 실행됨)
export function createAdminAccountRouter({ admins, requireAdmin, signToken, loginLimiters, accountLimiter, passwordLimiter }) {
  const router = express.Router()

  router.post('/login', ...loginLimiters, async (req, res) => {
    const { username, password } = req.body ?? {}
    if (!isNonEmptyString(username) || !isNonEmptyString(password)) {
      return res.status(400).json({ error: '아이디와 비밀번호를 입력해주세요' })
    }
    const admin = await admins.verifyAdminPassword(username.trim(), password)
    if (!admin) return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다' })
    res.json({ token: signToken(admin), username: admin.username, isSuper: admin.isSuper })
  })

  router.post('/accounts', requireAdmin, accountLimiter, async (req, res) => {
    if (!req.admin.isSuper) return res.status(403).json({ error: '마스터 관리자만 계정을 만들 수 있습니다' })
    const { username, password } = req.body ?? {}
    if (!isNonEmptyString(username)) return res.status(400).json({ error: '아이디를 입력해주세요' })
    if (!isValidPassword(password)) {
      return res.status(400).json({ error: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    try {
      const created = await admins.createAdmin(username.trim(), password)
      res.status(201).json({ id: created.id, username: created.username })
    } catch (err) {
      if (err?.code === '23505') return res.status(409).json({ error: '이미 존재하는 아이디입니다' })
      console.error('create admin account error:', err)
      res.status(500).json({ error: '계정을 만들지 못했습니다' })
    }
  })

  router.put('/me/password', requireAdmin, passwordLimiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {}
    if (!isNonEmptyString(currentPassword)) {
      return res.status(400).json({ error: '현재 비밀번호를 입력해주세요' })
    }
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({ error: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다` })
    }
    const ok = await admins.verifyAdminPassword(req.admin.username, currentPassword)
    if (!ok) return res.status(401).json({ error: '현재 비밀번호가 올바르지 않습니다' })
    try {
      await admins.updateAdminPassword(req.admin.adminId, newPassword)
      res.status(204).end()
    } catch (err) {
      console.error('update admin password error:', err)
      res.status(500).json({ error: '비밀번호를 바꾸지 못했습니다' })
    }
  })

  return router
}
