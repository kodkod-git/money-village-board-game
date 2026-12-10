// /api/class-pass: QR의 토큰을 학생 입장권 쿠키로 바꾸고, 현재 입장권을 알려 준다.
import express from 'express'
import { verifyClassPass } from './classPass.js'
import { setClassPassCookie } from './cookies.js'

export function buildJoinUrl(req, params) {
  return `${req.protocol}://${req.get('host')}/join?${new URLSearchParams(params)}`
}

export function createClassPassRouter({ secret, secureCookies, now = () => Date.now() }) {
  const router = express.Router()

  router.post('/', (req, res) => {
    const pass = verifyClassPass(req.body?.token, { secret, now: now() })
    if (!pass) {
      return res.status(400).json({ error: 'QR이 만료되었어요. 선생님께 새 QR을 요청해 주세요', code: 'INVALID_PASS' })
    }
    setClassPassCookie(res, req.body.token, { expiresAt: pass.expiresAt, secure: secureCookies, now: now() })
    res.json({ classId: pass.classId, expiresAt: pass.expiresAt.toISOString() })
  })

  router.get('/me', (req, res) => {
    if (!req.classPass) return res.status(401).json({ error: '입장권이 없습니다', code: 'AUTH_REQUIRED' })
    res.json({ classId: req.classPass.classId, expiresAt: req.classPass.expiresAt.toISOString() })
  })

  return router
}
