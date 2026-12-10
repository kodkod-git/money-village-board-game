// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { signClassPass, verifyClassPass, endOfKstDay, resolveClassPassSecret } from './classPass.js'

const SECRET = 'test-secret-test-secret-test-secret-1'
// 2026-12-10 09:00 KST = 2026-12-10 00:00 UTC
const MORNING = Date.UTC(2026, 11, 10, 0, 0, 0)
// 그날 한국 시간 자정 = 2026-12-10 15:00 UTC
const MIDNIGHT = Date.UTC(2026, 11, 10, 15, 0, 0)

describe('endOfKstDay', () => {
  it('한국 시간 기준 다음 자정을 돌려준다', () => {
    expect(endOfKstDay(MORNING)).toBe(MIDNIGHT)
  })

  it('한국 시간 23:59에도 같은 날 자정', () => {
    expect(endOfKstDay(MIDNIGHT - 60_000)).toBe(MIDNIGHT)
  })

  it('한국 시간 자정 정각이면 다음 날 자정', () => {
    expect(endOfKstDay(MIDNIGHT)).toBe(MIDNIGHT + 86_400_000)
  })
})

describe('signClassPass / verifyClassPass', () => {
  it('서명한 토큰을 검증하면 수업 id와 만료를 돌려준다', () => {
    const { token, expiresAt } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    expect(expiresAt.getTime()).toBe(MIDNIGHT)
    expect(verifyClassPass(token, { secret: SECRET, now: MORNING })).toEqual({ classId: 'class-1', expiresAt: new Date(MIDNIGHT) })
  })

  it('만료 시각이 지나면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    expect(verifyClassPass(token, { secret: SECRET, now: MIDNIGHT })).toBeNull()
  })

  it('수업 id를 바꾸면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    const [, exp, sig] = token.split('.')
    expect(verifyClassPass(`class-2.${exp}.${sig}`, { secret: SECRET, now: MORNING })).toBeNull()
  })

  it('만료를 늘리면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: SECRET, now: MORNING })
    const [id, exp, sig] = token.split('.')
    expect(verifyClassPass(`${id}.${Number(exp) + 86400}.${sig}`, { secret: SECRET, now: MORNING })).toBeNull()
  })

  it('다른 비밀키로 서명했으면 null', () => {
    const { token } = signClassPass({ classId: 'class-1', secret: 'other-secret-other-secret-other-12', now: MORNING })
    expect(verifyClassPass(token, { secret: SECRET, now: MORNING })).toBeNull()
  })

  it.each([undefined, '', 'abc', 'a.b', 'a.notnum.sig', 'a.1.sig.extra', 'x'.repeat(400)])('형식이 틀리면 null: %s', value => {
    expect(verifyClassPass(value, { secret: SECRET, now: MORNING })).toBeNull()
  })
})

describe('resolveClassPassSecret', () => {
  it('32자 이상이면 그 값을 쓴다', () => {
    expect(resolveClassPassSecret({ CLASS_PASS_SECRET: ` ${SECRET} ` })).toBe(SECRET)
  })

  it('운영에서 없거나 짧으면 예외', () => {
    expect(() => resolveClassPassSecret({ NODE_ENV: 'production' })).toThrow('CLASS_PASS_SECRET')
    expect(() => resolveClassPassSecret({ NODE_ENV: 'production', CLASS_PASS_SECRET: 'short' })).toThrow('CLASS_PASS_SECRET')
  })

  it('개발에서는 고정 개발값을 쓴다', () => {
    expect(resolveClassPassSecret({}).length).toBeGreaterThanOrEqual(32)
  })
})
