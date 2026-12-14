// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import express from 'express'
import helmet from 'helmet'
import { once } from 'node:events'
import { buildCspDirectives, cspOptions, summarizeCspReport, createCspReportRouter } from './csp.js'

let server
afterEach(() => server?.close())

async function start(app) {
  server = app.listen(0)
  await once(server, 'listening')
  return `http://127.0.0.1:${server.address().port}`
}

describe('buildCspDirectives', () => {
  it('인라인 스크립트를 허용하지 않고, 운영 주소의 wss를 허용한다', () => {
    const d = buildCspDirectives({ appOrigin: 'https://app.example.com' })
    expect(d.scriptSrc).not.toContain("'unsafe-inline'")
    expect(d.scriptSrc).toContain('https://developers.kakao.com')
    expect(d.connectSrc).toEqual(["'self'", 'wss://app.example.com', 'https://*.kakao.com'])
    expect(d.objectSrc).toEqual(["'none'"])
    expect(d.reportUri).toEqual(['/api/csp-report'])
  })
})

describe('cspOptions', () => {
  it('개발에서는 끈다', () => {
    expect(cspOptions({ env: { NODE_ENV: 'development' }, appOrigin: 'http://localhost:5173' })).toBe(false)
  })

  it('운영은 기본 Report-Only, CSP_ENFORCE=true면 실제 적용', () => {
    const base = { NODE_ENV: 'production' }
    expect(cspOptions({ env: base, appOrigin: 'https://a.b' }).reportOnly).toBe(true)
    expect(cspOptions({ env: { ...base, CSP_ENFORCE: 'true' }, appOrigin: 'https://a.b' }).reportOnly).toBe(false)
  })

  it('helmet에 넘기면 헤더 이름이 바뀐다', async () => {
    const app = express()
    app.use(helmet({ contentSecurityPolicy: cspOptions({ env: { NODE_ENV: 'production' }, appOrigin: 'https://a.b' }) }))
    app.get('/', (_req, res) => res.send('ok'))
    const res = await fetch(await start(app))
    expect(res.headers.get('content-security-policy-report-only')).toContain("script-src 'self'")
    expect(res.headers.get('content-security-policy')).toBeNull()
  })
})

describe('summarizeCspReport', () => {
  it('report-uri 형식: 지시어·막힌 주소·페이지 경로, 쿼리는 뺀다', () => {
    expect(summarizeCspReport({
      'csp-report': {
        'effective-directive': 'script-src-elem',
        'blocked-uri': 'https://evil.example/x.js?k=1',
        'document-uri': 'https://app.example.com/reset-password?token=SECRET',
      },
    })).toEqual(['CSP violation: script-src-elem | https://evil.example/x.js | /reset-password'])
  })

  it('reports+json 배열 형식', () => {
    expect(summarizeCspReport([{ type: 'csp-violation', body: {
      effectiveDirective: 'img-src', blockedURL: 'inline', documentURL: 'https://app.example.com/?a=1',
    } }])).toEqual(['CSP violation: img-src | inline | /'])
  })
})

describe('createCspReportRouter', () => {
  it('두 형식을 받아 204, 로그에 토큰이 남지 않는다', async () => {
    const log = vi.fn()
    const app = express()
    app.use('/api/csp-report', createCspReportRouter({ log }))
    const base = await start(app)
    const a = await fetch(`${base}/api/csp-report`, {
      method: 'POST', headers: { 'Content-Type': 'application/csp-report' },
      body: JSON.stringify({ 'csp-report': { 'effective-directive': 'style-src', 'blocked-uri': 'inline', 'document-uri': 'https://x.y/verify-email?token=T' } }),
    })
    const b = await fetch(`${base}/api/csp-report`, {
      method: 'POST', headers: { 'Content-Type': 'application/reports+json' },
      body: JSON.stringify([{ body: { effectiveDirective: 'font-src', blockedURL: 'https://f.example/a.woff', documentURL: 'https://x.y/' } }]),
    })
    expect([a.status, b.status]).toEqual([204, 204])
    expect(log.mock.calls.flat().join('\n')).not.toContain('T')
    expect(log).toHaveBeenCalledTimes(2)
  })
})
