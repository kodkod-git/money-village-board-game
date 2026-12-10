import jwt from 'jsonwebtoken'
import { resolveJwtSecret } from './security.js'

const JWT_SECRET = resolveJwtSecret(process.env)
const TOKEN_EXPIRY = '12h'
const JWT_ALGORITHM = 'HS256'

export function signAdminToken(admin) {
  return jwt.sign(
    { adminId: admin.id, username: admin.username, isSuper: admin.isSuper },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY, algorithm: JWT_ALGORITHM }
  )
}

function readBearer(req) {
  const header = req.get('Authorization') || ''
  return header.startsWith('Bearer ') ? header.slice(7) : null
}

export function requireAdmin(req, res, next) {
  const token = readBearer(req)
  if (!token) return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
  try {
    req.admin = jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] })
    next()
  } catch {
    res.status(401).json({ error: '로그인이 만료되었습니다. 다시 로그인해주세요', code: 'TOKEN_EXPIRED' })
  }
}

// 토큰이 유효하면 관리자 정보, 없거나 잘못되면 null. 공개 API에서 원본/마스킹을 고를 때 쓴다.
export function optionalAdmin(req) {
  const token = readBearer(req)
  if (!token) return null
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] })
  } catch {
    return null
  }
}
