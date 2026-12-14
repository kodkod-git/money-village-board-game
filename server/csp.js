// CSP: 스크립트가 끼어드는 공격(XSS)이 생겨도 피해를 줄이는 마지막 방어선. 운영에서만 켠다.
// 기본은 Report-Only(막지 않고 위반만 보고). 관찰 뒤 CSP_ENFORCE=true로 실제 적용한다.
import express from 'express'

const pass = (_req, _res, next) => next()
const REPORT_TYPES = ['application/csp-report', 'application/reports+json', 'application/json']

export function buildCspDirectives({ appOrigin }) {
  const host = new URL(appOrigin).host
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", 'https://developers.kakao.com', 'https://t1.kakaocdn.net'],
    // 일부 라이브러리가 <style>을 넣어서 스타일만 인라인을 허용한다 (스크립트보다 위험이 훨씬 작다).
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
    fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    // 오래된 Safari는 'self'를 웹소켓 주소에 적용하지 않아 wss 주소를 따로 적는다.
    connectSrc: ["'self'", `wss://${host}`, 'https://*.kakao.com'],
    frameSrc: ['https://*.kakao.com'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    reportUri: ['/api/csp-report'],
  }
}

// helmet의 contentSecurityPolicy 값. 개발(Vite HMR)에는 적용하지 않는다.
export function cspOptions({ env = process.env, appOrigin }) {
  if (env.NODE_ENV !== 'production') return false
  return { useDefaults: false, directives: buildCspDirectives({ appOrigin }), reportOnly: env.CSP_ENFORCE !== 'true' }
}

// 주소에서 쿼리·해시를 뗀다 (메일 링크 토큰이 로그에 남지 않게).
function stripQuery(uri) {
  if (typeof uri !== 'string' || uri === '') return ''
  try {
    const url = new URL(uri)
    return `${url.origin}${url.pathname}`
  } catch {
    return uri.split(/[?#]/)[0]
  }
}

function pathOf(uri) {
  try {
    return new URL(uri).pathname
  } catch {
    return stripQuery(uri)
  }
}

// report-uri 형식({ 'csp-report': {...} })과 Reporting API 형식([{ body: {...} }]) 모두 받는다.
export function summarizeCspReport(body) {
  const reports = Array.isArray(body) ? body.map(item => item?.body ?? {}) : [body?.['csp-report'] ?? {}]
  return reports.map(r => {
    const directive = r['effective-directive'] ?? r.effectiveDirective ?? r['violated-directive'] ?? '?'
    const blocked = stripQuery(r['blocked-uri'] ?? r.blockedURL ?? '') || '-'
    const page = pathOf(r['document-uri'] ?? r.documentURL ?? '') || '-'
    return `CSP violation: ${directive} | ${blocked} | ${page}`
  })
}

export function createCspReportRouter({ limiter = pass, log = console.warn } = {}) {
  const router = express.Router()
  router.post('/', limiter, express.json({ type: REPORT_TYPES, limit: '16kb' }), (req, res) => {
    for (const line of summarizeCspReport(req.body)) log(line)
    res.status(204).end()
  })
  return router
}
