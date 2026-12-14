// /api 접근 정책. 위에서부터 처음 맞는 줄의 등급을 쓰고, 표에 없는 API는 회원 전용(기본 거부)이다.
// 수업 범위(이 입장권이 이 수업의 것인가)는 라우트·소켓이 canUseClass로 따로 확인한다.
import { roleAtLeast, pendingReason } from './users.js'
import { readCookie, CLASS_PASS_COOKIE } from './cookies.js'
import { verifyClassPass } from './classPass.js'

const ANY = '*'

const POLICY = [
  // 공개
  [ANY, /^\/api\/auth(\/|$)/, 'public'],
  [ANY, /^\/api\/class-pass(\/me)?$/, 'public'],
  ['GET', /^\/api\/rooms\/health$/, 'public'],
  [ANY, /^\/api\/quiz(\/|$)/, 'public'],
  [ANY, /^\/api\/synergy(\/|$)/, 'public'],
  ['POST', /^\/api\/survey\/events$/, 'public'],
  ['GET', /^\/api\/results\/[^/]+$/, 'public'],
  ['GET', /^\/api\/rankings$/, 'public'],
  ['GET', /^\/api\/official-rankings$/, 'public'],
  ['POST', /^\/api\/csp-report$/, 'public'],
  // 교사 이상 또는 학생(입장권). 어느 수업의 입장권인지는 라우트·소켓이 canUseClass로 확인한다
  ['POST', /^\/api\/rooms$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms\/[^/]+$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms\/[^/]+\/kind$/, 'classOrTeacher'],
  ['POST', /^\/api\/rooms\/[^/]+\/submit$/, 'classOrTeacher'],
  ['GET', /^\/api\/rooms\/[^/]+\/join-link$/, 'classOrTeacher'],
  ['GET', /^\/api\/classes\/[^/]+\/kind$/, 'classOrTeacher'],
  ['POST', /^\/api\/contests\/[^/]+\/players\/resolve$/, 'classOrTeacher'],
  // 교사 (세부 권한은 기존 라우트가 확인)
  [ANY, /^\/api\/admin(\/|$)/, 'teacher'],
]

export function accessLevelFor(method, path) {
  for (const [m, pattern, level] of POLICY) {
    if ((m === ANY || m === method) && pattern.test(path)) return level
  }
  return 'member'
}

function unauthorized(res) {
  return res.status(401).json({ error: '로그인이 필요합니다', code: 'AUTH_REQUIRED' })
}

function forbidden(res) {
  return res.status(403).json({ error: '권한이 없습니다', code: 'FORBIDDEN' })
}

// 교사로 승격된 가입 회원도 인증·재동의가 끝나기 전에는 교사로 보지 않는다.
function isTeacher(user) {
  return Boolean(user && roleAtLeast(user.role, 'teacher') && !pendingReason(user))
}

export function createAccessGate() {
  return (req, res, next) => {
    const level = accessLevelFor(req.method, `${req.baseUrl}${req.path}`)
    if (level === 'public') return next()
    if (level === 'classOrTeacher') {
      if (isTeacher(req.user) || req.classPass) return next()
      return req.user ? forbidden(res) : unauthorized(res)
    }
    if (!req.user) return unauthorized(res)
    if (level === 'teacher' && !isTeacher(req.user)) return forbidden(res)
    next()
  }
}

export function createClassPassLoader({ secret, now = () => Date.now() }) {
  return (req, _res, next) => {
    const token = readCookie(req, CLASS_PASS_COOKIE)
    req.classPass = token ? verifyClassPass(token, { secret, now: now() }) : null
    next()
  }
}

function passCovers(classPass, classId, now) {
  return Boolean(classPass && classId != null && classPass.classId === classId && classPass.expiresAt.getTime() > now)
}

// identity: req 또는 socket.data ({ user, classPass })
// 교사 이상은 모든 수업과 수업 없는 방을 쓴다. 그 밖(회원·학생)은 그 수업의 유효한 입장권이 있어야 한다.
export function canUseClass(identity, classId, now = Date.now()) {
  if (isTeacher(identity?.user)) return true
  return passCovers(identity?.classPass, classId, now)
}
