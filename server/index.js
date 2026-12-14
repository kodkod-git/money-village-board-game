import 'dotenv/config'
import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import helmet from 'helmet'
import cors from 'cors'
import { fileURLToPath } from 'url'
import path from 'path'
import { createRoom, getRoom, addPlayer, addManualPlayer, removePlayer, markDisconnected, updatePlayerState, updateRoomPricesByCode, updateRoomTitle, kickPlayer, listAllRooms, updatePlayerStateByUuid, computeLiveRoomStatus, deleteRoomByCode, deleteRoomsByClassId, sortRoomsByCreationOrder, listPublicRoomsByClassId, teamNumbersForClass, getRoomBySocketId, removePlayerByUuid, defaultGameState } from './rooms.js'
import { saveGameResult, getGameResult, getRankings, getAllCompletedTeams, updateGameResult, updateSessionTitle, deleteCompletedTeam, deleteCompletedTeamsByClassId, getSessionIdByTeamCode, getSessionCreatedAtsByClassId, getOfficialResultRows } from './db.js'
import { saveQuizResult, getQuizResult } from './quiz.js'
import { saveSynergyResult, getSynergyResult } from './synergy.js'
import { renderSynergyThumbnail } from './synergyThumbnail.js'
import { listSurveyResponses, SURVEY_TABLES } from './surveyResponses.js'
import { parseSurveyEvent, saveSurveyEvent, listSurveyEvents, summarizeSurveyEvents } from './surveyEvents.js'
import { supabase } from './supabase.js'
import { createSupabaseAuthDb } from './auth/supabaseDb.js'
import { createUserService } from './auth/users.js'
import { createSessionStore } from './auth/sessions.js'
import { createAuthMiddleware, requireRole, requireSameOrigin, isStaff } from './auth/middleware.js'
import { createAuthRouter } from './auth/routes.js'
import { createUserAdminRouter } from './auth/userAdminRoutes.js'
import { resolveClassPassSecret, signClassPass } from './auth/classPass.js'
import { createAccessGate, createClassPassLoader, canUseClass } from './auth/accessPolicy.js'
import { createClassPassRouter, buildJoinUrl } from './auth/classPassRoutes.js'
import { createSocketAuth } from './auth/socketAuth.js'
import { createEmailTokenService } from './auth/emailTokens.js'
import { createSignupRouter } from './auth/signupRoutes.js'
import { createAccountRouter } from './auth/accountRoutes.js'
import { createAuthEvents } from './auth/authEvents.js'
import { cspOptions, createCspReportRouter } from './csp.js'
import { resolveMailConfig } from './mail/config.js'
import { createMailer } from './mail/mailer.js'
import { parseAllowedOrigins, isOriginAllowed, maskRows, createLimiter, LOGIN_TOO_MANY } from './security.js'
import { createClass, listClassesForAdmin, hasClassAccess, updateClassName, deleteClass, getClassInfo, listOfficialContests, UNASSIGNED_CLASS } from './classes.js'
import { resolveOfficialPlayer, getOfficialPlayer, normalizeRealName } from './officialPlayers.js'
import { buildOfficialRankings } from './officialRanking.js'
import { createClan, renameClan, deleteClan, assignToClan, listClans, pruneMembers, deleteClassClans, isValidClanName } from './clans.js'
import { buildClanView } from './clanView.js'
import { buildClanRecap } from './clanRecap.js'
import { toBoardCount } from '../src/constants/gameData.js'
import { createEftiRecordRouter } from './eftiRecord/routes.js'
import * as eftiRecordRepo from './eftiRecord/repo.js'
import * as eftiRecordXlsx from './eftiRecord/xlsx.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const httpServer = createServer(app)
const allowedOrigins = parseAllowedOrigins(process.env)
// 웹소켓에는 브라우저 CORS가 적용되지 않으므로 allowRequest에서 Origin을 직접 확인한다.
const io = new Server(httpServer, {
  cors: { origin: allowedOrigins },
  allowRequest: (req, callback) => callback(null, isOriginAllowed(req.headers.origin, allowedOrigins, req.headers.host)),
})
const PORT = process.env.PORT || 3001
const authDb = createSupabaseAuthDb(supabase)
const users = createUserService(authDb)
const sessions = createSessionStore({ db: authDb, users })
const { loadSession } = createAuthMiddleware({ sessions })
// 기존 관리자 라우트(수업·방·EFTI·클랜·설문)는 이 이름을 그대로 쓴다: 교사 이상 + req.admin 호환.
const requireAdmin = requireRole('teacher')
const secureCookies = process.env.NODE_ENV === 'production'
// 운영에서 CLASS_PASS_SECRET이 없거나 짧으면 여기서 예외가 나 서버가 시작하지 않는다.
const classPassSecret = resolveClassPassSecret()
// 운영에서 RESEND_API_KEY·MAIL_FROM·APP_ORIGIN이 없으면 여기서 예외가 나 서버가 시작하지 않는다.
const mailConfig = resolveMailConfig()
const mailer = createMailer({ config: mailConfig })
const emailTokens = createEmailTokenService({ db: authDb })
const authEvents = createAuthEvents({ db: authDb })
const FORBIDDEN_BODY = { error: '권한이 없습니다', code: 'FORBIDDEN' }
io.use(createSocketAuth({ sessions, secret: classPassSecret }))

// Railway 프록시 뒤에서 req.ip가 실제 접속 IP가 되도록 한다 (로그인 시도 제한에 필요).
app.set('trust proxy', 1)
// CSP: 운영에서만, 기본 Report-Only (server/csp.js). 관찰 뒤 CSP_ENFORCE=true로 실제 적용한다.
// 카카오 공유: SDK가 Referer로 도메인을 확인하고, PC 공유는 팝업(opener)으로 통신하므로 두 값을 완화한다.
app.use(helmet({
  contentSecurityPolicy: cspOptions({ appOrigin: mailConfig.appOrigin }),
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
}))
// 메일 링크 화면: 주소에 토큰이 있으므로 다른 사이트로 주소가 새지 않게 한다 (사이트 전체는 카카오 공유 때문에 완화).
app.use(['/verify-email', '/reset-password'], (_req, res, next) => {
  res.set('Referrer-Policy', 'no-referrer')
  next()
})
app.use((_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow')
  next()
})
app.use((req, res, next) => cors({
  origin: (origin, cb) => cb(null, isOriginAllowed(origin, allowedOrigins, req.headers.host)),
})(req, res, next))
// CSP 위반 보고: 브라우저가 보내는 요청이라 Origin 확인·세션 앞에 둔다. IP당 10분 60회.
// 전역 express.json() 앞에 둬서, 보고용 16KB 제한 파서가 모든 보고 형식에 적용되게 한다.
app.use('/api/csp-report', createCspReportRouter({ limiter: createLimiter({ key: 'ip', limit: 60, skipSuccessful: false }) }))
app.use(express.json())
app.use('/api', loadSession)
app.use('/api', requireSameOrigin(allowedOrigins))
app.use('/api', createClassPassLoader({ secret: classPassSecret }))
app.use('/api', createAccessGate())
app.use('/api/class-pass', createClassPassRouter({ secret: classPassSecret, secureCookies }))

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../dist')))
}

// Health check — must be before /:code route
app.get('/api/rooms/health', (_req, res) => res.json({ ok: true }))

function broadcastClassRooms(classId) {
  io.to(`class:${classId ?? 'unassigned'}`).emit('class-rooms-updated')
}

app.post('/api/rooms', async (req, res) => {
  const rawClassId = req.body?.classId ?? null
  const classId = rawClassId === 'unassigned' ? null : rawClassId
  if (!canUseClass(req, classId)) return res.status(403).json(FORBIDDEN_BODY)
  try {
    const { kind, boardCount } = await getClassInfo(classId)
    const room = createRoom({ classId, isOfficial: kind === 'official', boardCount })
    broadcastClassRooms(room.classId)
    res.json({ code: room.code })
  } catch (err) {
    console.error('room create error:', err)
    res.status(500).json({ error: 'Failed to create room' })
  }
})

// 입장 화면(NameInput)이 대회인지 판별할 때 쓴다.
app.get('/api/classes/:classId/kind', async (req, res) => {
  if (!canUseClass(req, req.params.classId)) return res.status(403).json(FORBIDDEN_BODY)
  try {
    res.json(await getClassInfo(req.params.classId))
  } catch (err) {
    console.error('class kind error:', err)
    res.status(500).json({ error: 'Failed to fetch class kind' })
  }
})

// 팀 QR이나 팀 코드로 들어온 경우의 판별. 방이 속한 수업의 종류를 돌려준다.
app.get('/api/rooms/:code/kind', async (req, res) => {
  const room = getRoom(req.params.code.toUpperCase())
  if (!room) return res.status(404).json({ error: 'Room not found' })
  if (!canUseClass(req, room.classId)) return res.status(403).json(FORBIDDEN_BODY)
  try {
    const info = await getClassInfo(room.classId)
    res.json({ ...info, classId: room.classId })
  } catch (err) {
    console.error('room kind error:', err)
    res.status(500).json({ error: 'Failed to fetch room kind' })
  }
})

// 실명 입력 단계: 같은 대회에 같은 실명이 있는지 확인하고 공식 참가자를 찾거나 만든다.
// 실명이 대회에 있는지 확인하는 데 악용되지 않게 성공 요청도 센다.
const resolveLimiter = createLimiter({ key: 'ip', limit: 30, skipSuccessful: false })
app.post('/api/contests/:classId/players/resolve', resolveLimiter, async (req, res) => {
  const { classId } = req.params
  if (!canUseClass(req, classId)) return res.status(403).json(FORBIDDEN_BODY)
  const { realName, confirm } = req.body ?? {}
  const name = normalizeRealName(realName)
  if (!name) return res.status(400).json({ error: 'realName이 필요합니다' })
  if (name.length > 20) return res.status(400).json({ error: '이름은 20자 이하로 입력해주세요' })
  try {
    const info = await getClassInfo(classId)
    if (info.kind !== 'official') return res.status(400).json({ error: '대회가 아닙니다' })
    res.json(await resolveOfficialPlayer({ classId, contestName: info.name, realName: name, confirm: Boolean(confirm) }))
  } catch (err) {
    console.error('resolve official player error:', err)
    res.status(500).json({ error: 'Failed to resolve official player' })
  }
})

app.get('/api/official-rankings', async (req, res) => {
  const classId = req.query.classId || null
  try {
    // 대회가 아닌 classId(미배정·일반 수업·잘못된 값)는 결과를 조회하지 않고 빈 랭킹을 돌려준다.
    // uuid가 아닌 값을 그대로 조회하면 PostgREST가 22P02로 실패하기 때문이다.
    // boardCount: 진행 방식(5판/6판)별로 따로 순위를 매긴다. 대회를 고르면 그 대회의 방식을 따른다.
    const boardCount = req.query.boardCount ? toBoardCount(req.query.boardCount) : null
    const [contests, info] = await Promise.all([
      listOfficialContests(),
      classId ? getClassInfo(classId) : null,
    ])
    if (info && info.kind !== 'official') return res.json({ contests, points: [], bestAssets: [] })
    const rows = await getOfficialResultRows({ classId, boardCount: classId ? null : boardCount })
    const rankings = buildOfficialRankings(rows)
    // 관리자 토큰이 없으면 아이 실명 가운데를 가린다 (보안 0단계 0-6).
    if (isStaff(req)) return res.json({ contests, ...rankings })
    res.json({ contests, points: maskRows(rankings.points, 'realName'), bestAssets: maskRows(rankings.bestAssets, 'realName') })
  } catch (err) {
    console.error('official rankings error:', err)
    res.status(500).json({ error: 'Failed to fetch official rankings' })
  }
})

app.get('/api/rooms', async (req, res) => {
  const { classId } = req.query
  if (!classId) return res.status(400).json({ error: 'classId 쿼리 파라미터가 필요합니다' })
  if (!canUseClass(req, classId)) return res.status(403).json(FORBIDDEN_BODY)
  // 팀장이 없는 방(관리자가 만든 방 등)을 로비에서 관리자 화면과 같은 "팀 N"으로 부르기 위해
  // 등록된 팀까지 포함한 생성 순서 번호를 붙인다. DB 조회가 실패해도 로비는 계속 보여준다.
  // DB가 느리면(재시도 등) 로비 목록까지 늦어지지 않도록 2초까지만 기다린다.
  const registeredCreatedAts = await Promise.race([
    getSessionCreatedAtsByClassId(classId),
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
  ]).catch(err => {
    console.error('lobby team number lookup error:', err?.message ?? err)
    return []
  })
  const numbers = teamNumbersForClass(classId, registeredCreatedAts)
  res.json(listPublicRoomsByClassId(classId).map(room => ({ ...room, teamNumber: numbers.get(room.code) ?? null })))
})

app.get('/api/rooms/:code', async (req, res) => {
  const code = req.params.code.toUpperCase()
  const room = getRoom(code)
  if (!room) {
    // 결과 등록으로 방이 삭제됐다면, 뒤늦게 재접속한 참가자가 결과 화면으로 갈 수 있게 세션 id를 알려준다.
    const sessionId = await getSessionIdByTeamCode(code).catch(() => null)
    return res.status(404).json({ error: 'Room not found', sessionId })
  }
  if (!canUseClass(req, room.classId)) return res.status(403).json(FORBIDDEN_BODY)
  res.json({ code: room.code, playerCount: room.players.length, players: room.players, prices: room.prices, boardCount: room.boardCount ?? 6 })
})

// 팀 QR 주소. 수업이 있는 방이면 그 수업의 당일 입장권 토큰을 붙인다.
app.get('/api/rooms/:code/join-link', (req, res) => {
  const code = req.params.code.toUpperCase()
  const room = getRoom(code)
  if (!room) return res.status(404).json({ error: 'Room not found' })
  if (!canUseClass(req, room.classId)) return res.status(403).json(FORBIDDEN_BODY)
  if (room.classId == null) return res.json({ url: buildJoinUrl(req, { code }), expiresAt: null })
  const { token, expiresAt } = signClassPass({ classId: room.classId, secret: classPassSecret })
  res.json({ url: buildJoinUrl(req, { code, t: token }), expiresAt: expiresAt.toISOString() })
})

app.post('/api/rooms/:code/submit', async (req, res) => {
  const room = getRoom(req.params.code.toUpperCase())
  if (!room) return res.status(404).json({ error: 'Room not found' })
  if (!canUseClass(req, room.classId)) return res.status(403).json(FORBIDDEN_BODY)

  if (!room.players.every(p => p.gameState?.isCompleted)) {
    return res.status(400).json({ error: 'Not all players have completed' })
  }

  try {
    const sessionId = await saveGameResult(room)
    deleteRoomByCode(req.params.code.toUpperCase())
    io.to(req.params.code.toUpperCase()).emit('game-submitted', { sessionId })
    broadcastClassRooms(room.classId)
    res.json({ sessionId })
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Results already submitted for this room' })
    }
    console.error('submit error:', err)
    res.status(500).json({ error: 'Failed to save results', detail: err?.message, code: err?.code })
  }
})

app.post('/api/quiz/results', async (req, res) => {
  const { childName, childGender, childAge, answers, axisTodayTomorrow, axisSafetyAdventure, resultGroup } = req.body ?? {}
  if (!childName?.trim() || !childGender || !childAge || !answers || !axisTodayTomorrow || !axisSafetyAdventure || !resultGroup) {
    return res.status(400).json({ error: 'childName, childGender, childAge, answers, axisTodayTomorrow, axisSafetyAdventure, resultGroup이 필요합니다' })
  }
  try {
    const id = await saveQuizResult({
      childName: childName.trim(), childGender, childAge, answers, axisTodayTomorrow, axisSafetyAdventure, resultGroup,
    })
    res.json({ id })
  } catch (err) {
    console.error('quiz save error:', err)
    res.status(500).json({ error: 'Failed to save quiz result' })
  }
})

app.get('/api/quiz/results/:id', async (req, res) => {
  try {
    const result = await getQuizResult(req.params.id)
    res.json(result)
  } catch (err) {
    res.status(404).json({ error: 'Result not found' })
  }
})

const SYNERGY_TYPE_PATTERN = /^[FP][TA][SE][NC]$/
const SYNERGY_ANSWER_KEYS = ['q_pocket_money', 'q_investment', 'q_group_buying', 'q_price_compare']

app.post('/api/synergy/results', async (req, res) => {
  const { myName, citizenName, citizenType, myType, answers } = req.body ?? {}
  if (
    !myName?.trim() || !citizenName?.trim()
    || !SYNERGY_TYPE_PATTERN.test(citizenType ?? '') || !SYNERGY_TYPE_PATTERN.test(myType ?? '')
    || !SYNERGY_ANSWER_KEYS.every(key => answers?.[key])
  ) {
    return res.status(400).json({ error: 'myName, citizenName, citizenType, myType, answers가 필요합니다' })
  }
  try {
    const id = await saveSynergyResult({
      myName: myName.trim(), citizenName: citizenName.trim(), citizenType, myType, answers,
    })
    res.json({ id })
  } catch (err) {
    console.error('synergy save error:', err)
    res.status(500).json({ error: 'Failed to save synergy result' })
  }
})

app.get('/api/synergy/thumbnail/:myType/:citizenType.jpg', async (req, res) => {
  const { myType, citizenType } = req.params
  if (!SYNERGY_TYPE_PATTERN.test(myType) || !SYNERGY_TYPE_PATTERN.test(citizenType)) {
    return res.status(404).end()
  }
  try {
    const image = await renderSynergyThumbnail(myType, citizenType)
    res.set('Cache-Control', 'public, max-age=31536000, immutable')
    res.type('jpg').send(image)
  } catch (err) {
    console.error('synergy thumbnail error:', err)
    res.status(500).end()
  }
})

app.get('/api/synergy/results/:id', async (req, res) => {
  try {
    const result = await getSynergyResult(req.params.id)
    res.json(result)
  } catch (err) {
    res.status(404).json({ error: 'Result not found' })
  }
})

// 설문 응답 원본(이름·나이 포함)이라 마스터 관리자(admin)에게만 연다.
app.get('/api/admin/survey/:test/responses', requireAdmin, async (req, res) => {
  if (!req.admin.isSuper) return res.status(403).json({ error: 'Forbidden' })
  if (!SURVEY_TABLES[req.params.test]) return res.status(404).json({ error: 'Unknown survey' })
  try {
    res.json(await listSurveyResponses(req.params.test))
  } catch (err) {
    console.error('survey responses error:', err)
    res.status(500).json({ error: 'Failed to fetch survey responses' })
  }
})

// 설문 테스트 행동 로그(참여·완료·링크 클릭·공유 클릭). 테스트 화면에서 로그인 없이 보낸다.
app.post('/api/survey/events', async (req, res) => {
  const row = parseSurveyEvent(req.body)
  if (!row) return res.status(400).json({ error: 'Invalid survey event' })
  try {
    await saveSurveyEvent(row)
    res.status(204).end()
  } catch (err) {
    console.error('survey event save error:', err)
    res.status(500).json({ error: 'Failed to save survey event' })
  }
})

app.get('/api/admin/survey/:test/metrics', requireAdmin, async (req, res) => {
  if (!req.admin.isSuper) return res.status(403).json({ error: 'Forbidden' })
  if (!SURVEY_TABLES[req.params.test]) return res.status(404).json({ error: 'Unknown survey' })
  try {
    res.json(summarizeSurveyEvents(await listSurveyEvents(req.params.test)))
  } catch (err) {
    console.error('survey metrics error:', err)
    res.status(500).json({ error: 'Failed to fetch survey metrics' })
  }
})

app.get('/api/rankings', async (req, res) => {
  try {
    const { classId, category, boardCount } = req.query
    const rankings = await getRankings({
      classId: classId ?? null,
      category: category ?? null,
      includeOfficial: req.query.includeOfficial === '1',
      boardCount: boardCount ? toBoardCount(boardCount) : null,
    })
    res.json(isStaff(req) ? rankings : maskRows(rankings, 'name'))
  } catch (err) {
    console.error('rankings error:', err)
    res.status(500).json({ error: 'Failed to fetch rankings' })
  }
})

// EFTI 성향기록지 입력·조회 (docs/superpowers/specs/2026-11-23-efti-record-page-design.md)
app.use('/api/admin/efti-record', createEftiRecordRouter({ repo: eftiRecordRepo, xlsx: eftiRecordXlsx, requireAdmin }))

app.use('/api/auth', createAuthRouter({
  users,
  sessions,
  secureCookies,
  // IP당 느슨한 상한(로그인값을 바꿔 가며 시도하는 공격 대비) + IP·로그인값별 5회
  loginLimiters: [
    createLimiter({ key: 'ip', limit: 30, message: LOGIN_TOO_MANY }),
    createLimiter({ key: 'ip+login', message: LOGIN_TOO_MANY }),
  ],
  passwordLimiter: createLimiter({ key: 'user' }),
  mailer,
  appOrigin: mailConfig.appOrigin,
  emailTokens,
  // 인증 메일 보내기·이메일 변경: 계정당 10분 3회 (성공도 센다)
  emailSendLimiter: createLimiter({ key: 'user', limit: 3, skipSuccessful: false }),
  // 재설정 요청: IP당 10분 10회 + IP·이메일당 3회 (성공도 센다)
  resetRequestLimiters: [
    createLimiter({ key: 'ip', limit: 10, skipSuccessful: false }),
    createLimiter({ key: 'ip+email', limit: 3, skipSuccessful: false }),
  ],
  // 토큰을 받는 경로: IP당 10분 30회
  tokenLimiter: createLimiter({ key: 'ip', limit: 30 }),
  authEvents,
}))
app.use('/api/auth', createSignupRouter({
  users,
  emailTokens,
  sessions,
  mailer,
  appOrigin: mailConfig.appOrigin,
  authEvents,
  // 가입 요청: IP당 1시간 10회 + IP·이메일당 10분 3회 (성공도 센다)
  signupLimiters: [
    createLimiter({ key: 'ip', limit: 10, windowMs: 60 * 60 * 1000, skipSuccessful: false }),
    createLimiter({ key: 'ip+email', limit: 3, skipSuccessful: false }),
  ],
}))
app.use('/api/auth', createAccountRouter({
  users,
  sessions,
  emailTokens,
  authEvents,
  secureCookies,
  // 탈퇴: 계정당 10분 5회 실패까지
  withdrawLimiter: createLimiter({ key: 'user' }),
}))
app.use('/api/admin/users', createUserAdminRouter({ users, sessions, accountLimiter: createLimiter({ key: 'ip' }), authEvents }))

// 교사 화면의 수업 QR 주소. 당일 한국 시간 자정까지 유효한 입장권 토큰을 붙인다.
app.get('/api/admin/classes/:classId/join-link', requireAdmin, async (req, res) => {
  const { classId } = req.params
  if (classId === 'unassigned') return res.status(400).json({ error: '미배정 방에는 수업 QR이 없습니다' })
  try {
    if (!(await hasClassAccess(req.admin, classId))) return res.status(403).json({ error: 'Forbidden' })
    const { token, expiresAt } = signClassPass({ classId, secret: classPassSecret })
    res.json({ url: buildJoinUrl(req, { classId, t: token }), expiresAt: expiresAt.toISOString() })
  } catch (err) {
    console.error('class join link error:', err)
    res.status(500).json({ error: 'Failed to create join link' })
  }
})

app.get('/api/admin/classes', requireAdmin, async (req, res) => {
  try {
    const classes = await listClassesForAdmin(req.admin)
    res.json(classes)
  } catch (err) {
    console.error('list classes error:', err)
    res.status(500).json({ error: 'Failed to list classes' })
  }
})

app.post('/api/admin/classes', requireAdmin, async (req, res) => {
  const { name, kind, boardCount } = req.body
  if (!name?.trim()) return res.status(400).json({ error: 'name이 필요합니다' })
  try {
    const cls = await createClass(name, req.admin.adminId, kind, toBoardCount(boardCount))
    res.json(cls)
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: '이미 존재하는 수업입니다' })
    console.error('create class error:', err)
    res.status(500).json({ error: 'Failed to create class' })
  }
})

app.patch('/api/admin/classes/:id', requireAdmin, async (req, res) => {
  const { id } = req.params
  const { name } = req.body
  if (!name?.trim()) return res.status(400).json({ error: 'name이 필요합니다' })
  try {
    const allowed = await hasClassAccess(req.admin, id)
    if (!allowed) return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
    const cls = await updateClassName(id, name)
    res.json(cls)
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: '이미 존재하는 수업입니다' })
    console.error('update class error:', err)
    res.status(500).json({ error: 'Failed to update class' })
  }
})

app.delete('/api/admin/classes/:id', requireAdmin, async (req, res) => {
  const { id } = req.params
  if (id === 'unassigned') return res.status(400).json({ error: '미배정 수업은 삭제할 수 없습니다' })
  try {
    const allowed = await hasClassAccess(req.admin, id)
    if (!allowed) return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })

    deleteRoomsByClassId(id)
    await deleteCompletedTeamsByClassId(id)
    await deleteClass(id)
    deleteClassClans(id)

    res.json({ ok: true })
  } catch (err) {
    console.error('delete class error:', err)
    res.status(500).json({ error: 'Failed to delete class' })
  }
})

app.post('/api/admin/classes/:classId/submit-pending', requireAdmin, async (req, res) => {
  const { classId } = req.params
  try {
    const allowed = await hasClassAccess(req.admin, classId)
    if (!allowed) return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })

    const resolvedClassId = classId === 'unassigned' ? null : classId
    const now = new Date()
    const pendingRooms = listAllRooms().filter(room =>
      room.classId === resolvedClassId && computeLiveRoomStatus(room, now) === 'completed-but-unregistered'
    )

    let registered = 0
    for (const room of pendingRooms) {
      try {
        const sessionId = await saveGameResult(room)
        deleteRoomByCode(room.code)
        io.to(room.code).emit('game-submitted', { sessionId })
        registered += 1
      } catch (err) {
        console.error(`bulk submit error for room ${room.code}:`, err)
      }
    }

    broadcastClassRooms(resolvedClassId)
    res.json({ registered, total: pendingRooms.length })
  } catch (err) {
    console.error('bulk submit error:', err)
    res.status(500).json({ error: 'Failed to submit pending results' })
  }
})

// ── 팀(클랜): 결과 등록을 마친 참여자를 관리자가 묶는다. 메모리에만 저장된다(server/clans.js). ──

function broadcastClassClans(classId) {
  io.to(`class:${classId}`).emit('class-clans-updated')
}

// 이 수업의 결과 행을 읽고, DB에서 사라진 결과를 클랜에서 정리한다.
async function loadClanRows(classId) {
  const rows = await getRankings({ classId })
  pruneMembers(classId, new Set(rows.map(r => r.resultId)))
  return rows
}

async function denyClassAccess(req, res) {
  if (await hasClassAccess(req.admin, req.params.classId)) return false
  res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  return true
}

app.get('/api/admin/classes/:classId/clans', requireAdmin, async (req, res) => {
  const { classId } = req.params
  try {
    if (await denyClassAccess(req, res)) return
    const rows = await loadClanRows(classId)
    res.json(buildClanView(rows, listClans(classId)))
  } catch (err) {
    console.error('list clans error:', err)
    res.status(500).json({ error: '팀 정보를 불러오지 못했어요' })
  }
})

app.get('/api/admin/classes/:classId/clans/recap', requireAdmin, async (req, res) => {
  const { classId } = req.params
  try {
    if (await denyClassAccess(req, res)) return
    const rows = await loadClanRows(classId)
    res.json(buildClanRecap(rows, listClans(classId)))
  } catch (err) {
    console.error('clan recap error:', err)
    res.status(500).json({ error: '팀 대결 결과를 불러오지 못했어요' })
  }
})

app.post('/api/admin/classes/:classId/clans', requireAdmin, async (req, res) => {
  const { classId } = req.params
  try {
    if (await denyClassAccess(req, res)) return
    const clan = createClan(classId)
    broadcastClassClans(classId)
    res.json(clan)
  } catch (err) {
    console.error('create clan error:', err)
    res.status(500).json({ error: '팀을 만들지 못했어요' })
  }
})

app.patch('/api/admin/classes/:classId/clans/:clanId', requireAdmin, async (req, res) => {
  const { classId, clanId } = req.params
  try {
    if (await denyClassAccess(req, res)) return
    const name = req.body?.name
    if (!isValidClanName(name)) return res.status(400).json({ error: '팀 이름은 1~20자로 입력해주세요' })
    const clan = renameClan(classId, clanId, name)
    if (!clan) return res.status(404).json({ error: '팀을 찾을 수 없어요' })
    broadcastClassClans(classId)
    res.json(clan)
  } catch (err) {
    console.error('rename clan error:', err)
    res.status(500).json({ error: '팀 이름을 바꾸지 못했어요' })
  }
})

app.delete('/api/admin/classes/:classId/clans/:clanId', requireAdmin, async (req, res) => {
  const { classId, clanId } = req.params
  try {
    if (await denyClassAccess(req, res)) return
    if (!deleteClan(classId, clanId)) return res.status(404).json({ error: '팀을 찾을 수 없어요' })
    broadcastClassClans(classId)
    res.json({ ok: true })
  } catch (err) {
    console.error('delete clan error:', err)
    res.status(500).json({ error: '팀을 삭제하지 못했어요' })
  }
})

app.post('/api/admin/classes/:classId/clans/assign', requireAdmin, async (req, res) => {
  const { classId } = req.params
  const { resultId, toClanId = null } = req.body ?? {}
  try {
    if (await denyClassAccess(req, res)) return
    const rows = await loadClanRows(classId)
    if (!rows.some(r => r.resultId === resultId)) {
      return res.status(404).json({ error: '참여자를 찾을 수 없어요' })
    }
    if (!assignToClan(classId, resultId, toClanId)) {
      return res.status(404).json({ error: '팀을 찾을 수 없어요' })
    }
    broadcastClassClans(classId)
    res.json({ ok: true })
  } catch (err) {
    console.error('assign clan error:', err)
    res.status(500).json({ error: '팀 배정에 실패했어요' })
  }
})

async function findRoomClassId(code) {
  const liveRoom = getRoom(code)
  if (liveRoom) return liveRoom.classId
  const completed = await getAllCompletedTeams()
  const match = completed.find(r => r.code === code)
  return match ? match.classId : undefined
}

app.get('/api/admin/rooms', requireAdmin, async (req, res) => {
  const { classId } = req.query
  if (!classId) return res.status(400).json({ error: 'classId 쿼리 파라미터가 필요합니다' })

  try {
    const allowed = await hasClassAccess(req.admin, classId)
    if (!allowed) return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })

    // 진행 방식(5판/6판)은 수업 단위로 정해지므로 등록된 팀에도 수업의 값을 붙인다.
    const { boardCount } = await getClassInfo(classId)
    const now = new Date()
    const liveRooms = listAllRooms().map(room => ({
      code: room.code,
      status: computeLiveRoomStatus(room, now),
      registered: false,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      classId: room.classId,
      title: room.title,
      isOfficial: room.isOfficial,
      prices: room.prices,
      players: room.players.map(p => ({
        playerUuid: p.playerUuid,
        name: p.name,
        character: p.character,
        affiliation: p.affiliation,
        gameState: p.gameState,
        connected: p.connected,
      })),
    }))
    const completedRooms = await getAllCompletedTeams()
    const allRooms = [...liveRooms, ...completedRooms]

    const matchesClass = room => (classId === 'unassigned' ? !room.classId : room.classId === classId)

    res.json(sortRoomsByCreationOrder(allRooms.filter(matchesClass)).map(room => ({ ...room, boardCount })))
  } catch (err) {
    console.error('admin rooms error:', err)
    res.status(500).json({ error: 'Failed to fetch rooms' })
  }
})

app.post('/api/admin/rooms', requireAdmin, async (req, res) => {
  const { classId } = req.body ?? {}
  if (!classId) return res.status(400).json({ error: 'classId가 필요합니다' })

  try {
    const allowed = await hasClassAccess(req.admin, classId)
    if (!allowed) return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })

    const resolvedClassId = classId === 'unassigned' ? null : classId
    // 관리자가 만든 방은 title을 빈 문자열로 시작한다(null이 아님 → 편집 가능한 방으로 구분되지만,
    // 이름을 직접 정할 때까지는 로비에서 학생 방과 동일하게 방장 이름 기반 표시로 폴백한다).
    const title = resolvedClassId ? '' : null

    const { kind, boardCount } = await getClassInfo(resolvedClassId)
    const room = createRoom({ classId: resolvedClassId, title, isOfficial: kind === 'official', boardCount })
    broadcastClassRooms(room.classId)
    res.json({ code: room.code })
  } catch (err) {
    console.error('admin room create error:', err)
    res.status(500).json({ error: 'Failed to create room' })
  }
})

app.patch('/api/admin/rooms/:code', requireAdmin, async (req, res) => {
  const code = req.params.code.toUpperCase()
  const title = req.body?.title?.trim()
  if (!title) return res.status(400).json({ error: 'title이 필요합니다' })

  const classId = await findRoomClassId(code)
  if (classId === undefined) return res.status(404).json({ error: 'Room not found' })
  if (!(await hasClassAccess(req.admin, classId || 'unassigned'))) {
    return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  }

  const room = updateRoomTitle(code, title)
  if (room) {
    broadcastClassRooms(room.classId)
    return res.json({ title: room.title })
  }

  try {
    await updateSessionTitle(code, title)
    res.json({ title })
  } catch (err) {
    console.error('admin room title update error:', err)
    res.status(404).json({ error: 'Room not found' })
  }
})

app.patch('/api/admin/rooms/:code/prices', requireAdmin, async (req, res) => {
  const code = req.params.code.toUpperCase()
  const { stocks, realEstate } = req.body ?? {}
  if (!stocks || !realEstate) return res.status(400).json({ error: 'stocks와 realEstate가 필요합니다' })

  const room = getRoom(code)
  if (!room) return res.status(404).json({ error: 'Room not found' })
  if (!(await hasClassAccess(req.admin, room.classId || 'unassigned'))) {
    return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  }

  const updated = updateRoomPricesByCode(code, { stocks, realEstate })
  io.to(code).emit('room-prices-updated', { prices: updated.prices })
  res.json({ prices: updated.prices })
})

app.delete('/api/admin/rooms/:code', requireAdmin, async (req, res) => {
  const code = req.params.code.toUpperCase()
  const classId = await findRoomClassId(code)
  if (classId === undefined) return res.status(404).json({ error: 'Room not found' })
  if (!(await hasClassAccess(req.admin, classId || 'unassigned'))) {
    return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  }

  if (deleteRoomByCode(code)) {
    broadcastClassRooms(classId)
    return res.json({ ok: true })
  }

  try {
    await deleteCompletedTeam(code)
    broadcastClassRooms(classId)
    res.json({ ok: true })
  } catch (err) {
    console.error('admin delete error:', err)
    res.status(404).json({ error: 'Room not found' })
  }
})

app.delete('/api/admin/rooms/:code/players/:playerUuid', requireAdmin, async (req, res) => {
  const code = req.params.code.toUpperCase()
  const { playerUuid } = req.params

  const classId = await findRoomClassId(code)
  if (classId === undefined) return res.status(404).json({ error: 'Room not found' })
  if (!(await hasClassAccess(req.admin, classId || 'unassigned'))) {
    return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  }

  const result = removePlayerByUuid(code, playerUuid)
  if (!result) return res.status(404).json({ error: 'Player not found' })

  const { room, targetSocketId } = result
  io.sockets.sockets.get(targetSocketId)?.leave(room.code)
  io.to(targetSocketId).emit('you-were-kicked')
  io.to(room.code).emit('room-updated', { players: room.players })
  broadcastClassRooms(room.classId)
  res.json({ ok: true })
})

app.post('/api/admin/rooms/:code/players', requireAdmin, async (req, res) => {
  const code = req.params.code.toUpperCase()
  const { name, character, job, badges, stocks, realEstate, cash, officialPlayerId } = req.body ?? {}
  if (!name?.trim() || !character) return res.status(400).json({ error: 'name과 character가 필요합니다' })

  const classId = await findRoomClassId(code)
  if (classId === undefined) return res.status(404).json({ error: 'Room not found' })
  if (!(await hasClassAccess(req.admin, classId || 'unassigned'))) {
    return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  }

  const defaults = defaultGameState()
  const gameState = {
    cash: cash ?? 0,
    job: job ?? null,
    stocks: Object.fromEntries(Object.keys(defaults.stocks).map(key => [key, stocks?.[key] ?? defaults.stocks[key]])),
    realEstate: Object.fromEntries(Object.keys(defaults.realEstate).map(key => [key, realEstate?.[key] ?? defaults.realEstate[key]])),
    badges: badges ?? defaults.badges,
    jobVisited: true,
    stocksVisited: true,
    realEstateVisited: true,
    isCompleted: true,
  }

  try {
    const target = getRoom(code)
    if (target?.isOfficial) {
      let official
      try {
        official = await getOfficialPlayer(officialPlayerId)
      } catch (err) {
        console.error('manual player official lookup error:', err)
        return res.status(500).json({ error: 'Failed to verify official player' })
      }
      if (!official || official.class_id !== target.classId) {
        return res.status(400).json({ error: '대회 참가자를 확인할 수 없어요' })
      }
    }
    const room = addManualPlayer(code, { name: name.trim(), character, gameState, officialPlayerId: officialPlayerId ?? null })
    io.to(code).emit('room-updated', { players: room.players })
    broadcastClassRooms(room.classId)
    const player = room.players[room.players.length - 1]
    res.json({
      playerUuid: player.playerUuid,
      name: player.name,
      character: player.character,
      gameState: player.gameState,
      connected: player.connected,
    })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

app.patch('/api/admin/rooms/:code/players/:playerUuid', requireAdmin, async (req, res) => {
  const code = req.params.code.toUpperCase()
  const { playerUuid } = req.params
  const partialGameState = req.body

  const classId = await findRoomClassId(code)
  if (classId === undefined) return res.status(404).json({ error: 'Room not found' })
  if (!(await hasClassAccess(req.admin, classId || 'unassigned'))) {
    return res.status(403).json({ error: '해당 수업에 접근 권한이 없습니다' })
  }

  const room = updatePlayerStateByUuid(code, playerUuid, partialGameState)
  if (room) {
    io.to(code).emit('room-updated', { players: room.players })
    broadcastClassRooms(room.classId)
    const player = room.players.find(p => p.playerUuid === playerUuid)
    return res.json({
      playerUuid: player.playerUuid,
      name: player.name,
      character: player.character,
      affiliation: player.affiliation,
      gameState: player.gameState,
      connected: player.connected,
    })
  }

  try {
    const updatedPlayer = await updateGameResult(code, playerUuid, partialGameState)
    res.json(updatedPlayer)
  } catch (err) {
    console.error('admin patch error:', err)
    res.status(404).json({ error: 'Player not found' })
  }
})

app.get('/api/results/:sessionId', async (req, res) => {
  try {
    const { session, results } = await getGameResult(req.params.sessionId)
    const className = session.classes?.name ?? UNASSIGNED_CLASS
    const players = results.map((r, i) => ({
      rank: i + 1,
      name: r.name,
      affiliation: r.affiliation,
      className,
      character: r.character,
      job: r.job,
      cash: r.cash,
      stockHoldings: r.stock_holdings,
      realEstateHoldings: r.real_estate_holdings,
      badges: r.badges,
      totalAssets: Number(r.total_assets),
      stockValue: r.stock_value != null ? Number(r.stock_value) : null,
      realEstateValue: r.real_estate_value != null ? Number(r.real_estate_value) : null,
      playerUuid: r.player_uuid,
      officialPlayerId: r.official_player_id ?? null,
      teamCode: session.team_code,
    }))
    res.json({
      teamCode: session.team_code,
      createdAt: session.created_at,
      classId: session.class_id ?? null,
      className,
      classKind: session.classes?.kind ?? 'class',
      boardCount: toBoardCount(session.classes?.board_count),
      stockPrices: session.stock_prices,
      realEstatePrices: session.real_estate_prices,
      players: isStaff(req) ? players : maskRows(players, 'name'),
    })
  } catch (err) {
    console.error('results error:', err)
    res.status(404).json({ error: 'Result not found' })
  }
})

if (process.env.NODE_ENV === 'production') {
  app.use((_req, res) => {
    res.sendFile(path.join(__dirname, '../dist/index.html'))
  })
}

// Express 5는 거부된 라우트 Promise를 기본 HTML 오류 처리기로 보내므로, API에는 JSON 오류를 준다.
app.use((err, _req, res, _next) => {
  console.error(err)
  if (res.headersSent) return
  res.status(500).json({ error: '서버 오류가 발생했습니다' })
})

io.on('connection', (socket) => {
  socket.on('join-room', async (payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {}
    try {
      // async 핸들러라 try 밖에서 던지면 처리되지 않은 rejection으로 프로세스가 죽는다.
      const { code, name, character, isHost, playerUuid, affiliation, officialPlayerId } = payload ?? {}
      if (typeof code !== 'string' || !code) throw new Error('Room not found')
      const upper = code.toUpperCase()
      // 대회 방의 새 참가자는 공식 참가자 id가 이 대회 소속이어야 한다.
      // 같은 playerUuid의 재접속은 이미 검증된 자리라 건너뛴다.
      const target = getRoom(upper)
      if (target && !canUseClass(socket.data, target.classId)) throw new Error('FORBIDDEN')
      const isRejoin = target?.players.some(p => p.playerUuid && p.playerUuid === playerUuid)
      if (target?.isOfficial && !isRejoin && officialPlayerId) {
        const official = await getOfficialPlayer(officialPlayerId)
        if (!official || official.class_id !== target.classId) throw new Error('Official player not in contest')
      }

      // 공식 참가자 조회를 기다리는 사이 연결이 끊겼다면 죽은 소켓으로 자리를 만들지 않는다.
      if (!socket.connected) return

      const room = addPlayer(upper, {
        socketId: socket.id, name, character, isHost: !!isHost, playerUuid, affiliation, officialPlayerId: officialPlayerId ?? null,
      })
      socket.join(upper)
      io.to(upper).emit('room-updated', { players: room.players })
      broadcastClassRooms(room.classId)
      reply({ ok: true })
    } catch (err) {
      reply({ ok: false, error: err.message })
    }
  })

  // 클라이언트가 보낸 코드로 방송하므로, 이 소켓이 실제로 들어가 있는 방일 때만 보낸다.
  socket.on('character-preview', ({ code, character } = {}) => {
    const upper = typeof code === 'string' ? code.toUpperCase() : ''
    if (!upper || !socket.rooms.has(upper)) return
    socket.to(upper).emit('character-locked', { character, socketId: socket.id })
  })

  socket.on('update-player-state', ({ code, gameState }) => {
    const room = updatePlayerState(socket.id, gameState)
    if (room) {
      io.to(room.code).emit('room-updated', { players: room.players })
      broadcastClassRooms(room.classId)
    }
  })

  // 방에 속한 플레이어라면 누구나 가격을 바꿀 수 있다 — 클라이언트가 보낸 code는 신뢰하지 않고,
  // 이 소켓이 실제로 속한 방을 서버에서 직접 찾아 그 방의 가격만 갱신한다.
  socket.on('update-room-prices', ({ prices }) => {
    const room = getRoomBySocketId(socket.id)
    if (!room) return
    const updated = updateRoomPricesByCode(room.code, prices)
    if (updated) io.to(updated.code).emit('room-prices-updated', { prices: updated.prices })
  })

  socket.on('kick-player', ({ targetSocketId: tid }) => {
    const result = kickPlayer(socket.id, tid)
    if (!result) return
    const { room, targetSocketId } = result
    io.sockets.sockets.get(targetSocketId)?.leave(room.code)
    io.to(targetSocketId).emit('you-were-kicked')
    io.to(room.code).emit('room-updated', { players: room.players })
    broadcastClassRooms(room.classId)
  })

  socket.on('watch-class-rooms', ({ classId } = {}) => {
    if (classId && canUseClass(socket.data, classId)) socket.join(`class:${classId}`)
  })

  socket.on('unwatch-class-rooms', ({ classId }) => {
    if (classId) socket.leave(`class:${classId}`)
  })

  socket.on('leave-room', () => {
    const roomBefore = getRoomBySocketId(socket.id)
    const leavingPlayer = roomBefore?.players.find(p => p.socketId === socket.id)
    // 방장이 나가거나 마지막 남은 팀원이 나가면 그 방은 더 이상 관리할 사람이
    // 없으므로, 유예 시간을 기다리지 않고 즉시 방을 닫는다. 다만 관리자가 만든 방
    // (title이 null이 아님)은 참가자가 없어져도 관리자가 직접 삭제할 때까지 유지한다.
    const shouldCloseRoom = !!roomBefore && roomBefore.title === null &&
      (leavingPlayer?.isHost || roomBefore.players.length === 1)

    // 나간 소켓을 Socket.IO room 채널에서도 내보내지 않으면, 방금 나간 클라이언트가
    // 계속 room-updated를 수신해 "연결 끊김 후 재접속" 로직이 오작동, 스스로를
    // 즉시 재참가시켜 버린다 (leave-room이 실질적으로 무효화되는 버그).
    if (roomBefore) socket.leave(roomBefore.code)

    const room = removePlayer(socket.id)
    if (room) io.to(room.code).emit('room-updated', { players: room.players })

    if (shouldCloseRoom) {
      io.to(roomBefore.code).emit('room-closed')
      deleteRoomByCode(roomBefore.code)
    }

    if (roomBefore) broadcastClassRooms(roomBefore.classId)
  })

  socket.on('disconnect', () => {
    const room = markDisconnected(socket.id)
    if (!room) return
    io.to(room.code).emit('room-updated', { players: room.players })
    // 관리자 대시보드의 "연결 끊김" 배지와 "전체 등록" 경고 문구가 새로고침 없이 갱신되게 한다.
    broadcastClassRooms(room.classId)
  })
})

const SESSION_PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000
function pruneSessions() {
  sessions.pruneExpired().catch(err => console.error('Failed to prune sessions:', err))
  emailTokens.pruneExpired().catch(err => console.error('Failed to prune email tokens:', err))
  authEvents.pruneOld().catch(err => console.error('Failed to prune auth events:', err))
  users.pruneUnverifiedSignups().catch(err => console.error('Failed to prune unverified signups:', err))
}
pruneSessions()
setInterval(pruneSessions, SESSION_PRUNE_INTERVAL_MS).unref()

users.seedMaster()
  .catch(err => console.error('Failed to seed master admin:', err))
  .finally(() => {
    httpServer.listen(PORT, () => console.log(`Server running on port ${PORT}`))
  })
