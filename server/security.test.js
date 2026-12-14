// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { maskName, maskRows, parseAllowedOrigins, isOriginAllowed, createLimiter } from './security.js'

describe('maskName', () => {
  it.each([
    [null, null],
    [undefined, undefined],
    ['', ''],
    ['김', '김'],
    ['김수', '김*'],
    ['김민수', '김*수'],
    ['남궁민호', '남**호'],
    ['Tom Lee', 'T*****e'],
  ])('%s → %s', (input, expected) => {
    expect(maskName(input)).toBe(expected)
  })

  it('앞뒤 공백은 지우고 마스킹한다', () => {
    expect(maskName(' 김민수 ')).toBe('김*수')
  })
})

describe('maskRows', () => {
  it('지정한 필드만 마스킹하고 나머지는 그대로 둔다', () => {
    const rows = [{ name: '김민수', affiliation: '서울중', totalAssets: 100 }]
    expect(maskRows(rows, 'name')).toEqual([{ name: '김*수', affiliation: '서울중', totalAssets: 100 }])
  })

  it('원본 배열을 바꾸지 않는다', () => {
    const rows = [{ name: '김민수' }]
    maskRows(rows, 'name')
    expect(rows[0].name).toBe('김민수')
  })

  it('배열이 아니면 그대로 돌려준다', () => {
    expect(maskRows(undefined, 'name')).toBeUndefined()
  })
})

describe('parseAllowedOrigins', () => {
  it('쉼표로 나누고 공백·끝 슬래시를 정리한다', () => {
    expect(parseAllowedOrigins({ ALLOWED_ORIGINS: 'https://a.com/, https://b.com' }))
      .toEqual(['https://a.com', 'https://b.com'])
  })

  it('대문자는 소문자로 바꾼다', () => {
    expect(parseAllowedOrigins({ ALLOWED_ORIGINS: 'https://A.com' })).toEqual(['https://a.com'])
  })

  it('값이 없으면 로컬 개발 주소만 돌려준다', () => {
    expect(parseAllowedOrigins({})).toEqual(['http://localhost:5173', 'http://localhost:3001'])
  })
})

describe('isOriginAllowed', () => {
  const allowed = ['https://a.com']

  it('Origin이 없으면 허용한다 (같은 도메인 요청, 헬스체크)', () => {
    expect(isOriginAllowed(undefined, allowed)).toBe(true)
  })

  it('목록에 있으면 허용한다', () => {
    expect(isOriginAllowed('https://a.com', allowed)).toBe(true)
  })

  it('목록에 없으면 거부한다', () => {
    expect(isOriginAllowed('https://evil.com', allowed)).toBe(false)
  })

  it('목록에 없어도 요청 Host와 같은 도메인이면 허용한다', () => {
    expect(isOriginAllowed('https://app.up.railway.app', allowed, 'app.up.railway.app')).toBe(true)
  })

  it('Host가 다르면 거부한다', () => {
    expect(isOriginAllowed('https://evil.com', allowed, 'app.up.railway.app')).toBe(false)
  })

  it('대소문자를 구분하지 않고 비교한다', () => {
    expect(isOriginAllowed('https://A.com', ['https://a.com'])).toBe(true)
  })

  it('Host를 접두사로 가진 다른 도메인은 거부한다', () => {
    expect(isOriginAllowed('https://app.up.railway.app.evil.com', [], 'app.up.railway.app')).toBe(false)
  })

  it('userinfo(@)로 Host를 위장한 Origin은 거부한다', () => {
    expect(isOriginAllowed('https://app.up.railway.app@evil.com', [], 'app.up.railway.app')).toBe(false)
  })

  it('잘못된 Origin 문자열은 거부한다', () => {
    expect(isOriginAllowed('not a url', allowed, 'app.up.railway.app')).toBe(false)
  })
})

describe('createLimiter', () => {
  it('skipSuccessful: false면 성공 요청도 센다', async () => {
    const express = (await import('express')).default
    const { once } = await import('node:events')
    const app = express()
    app.get('/x', createLimiter({ key: 'ip', limit: 2, skipSuccessful: false }), (_req, res) => res.json({ ok: true }))
    const server = app.listen(0)
    await once(server, 'listening')
    const url = `http://127.0.0.1:${server.address().port}/x`
    const statuses = []
    for (let i = 0; i < 3; i++) statuses.push((await fetch(url)).status)
    server.close()
    expect(statuses).toEqual([200, 200, 429])
  })

  it('ip+email은 본문의 이메일(대소문자 무시)별로 센다', async () => {
    const express = (await import('express')).default
    const { once } = await import('node:events')
    const app = express()
    app.use(express.json())
    app.post('/x', createLimiter({ key: 'ip+email', limit: 1, skipSuccessful: false }), (_req, res) => res.json({ ok: true }))
    const server = app.listen(0)
    await once(server, 'listening')
    const url = `http://127.0.0.1:${server.address().port}/x`
    const post = email => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
    const statuses = [
      (await post('a@x.com')).status,
      (await post(' A@X.com ')).status,
      (await post('b@x.com')).status,
    ]
    server.close()
    expect(statuses).toEqual([200, 429, 200])
  })
  it('windowMs를 받아 창 길이를 바꾼다', () => {
    const limiter = createLimiter({ key: 'ip', limit: 1, windowMs: 60 * 60 * 1000 })
    expect(typeof limiter).toBe('function')
  })
})
