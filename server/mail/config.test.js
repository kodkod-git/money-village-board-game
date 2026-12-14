// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { resolveMailConfig } from './config.js'

const PROD = {
  NODE_ENV: 'production',
  RESEND_API_KEY: 're_test_key',
  MAIL_FROM: '머니빌리지 <no-reply@example.com>',
  APP_ORIGIN: 'https://app.example.com/',
}

describe('resolveMailConfig', () => {
  it('운영에서 세 값이 있으면 resend 모드, APP_ORIGIN 끝의 /는 뗀다', () => {
    expect(resolveMailConfig(PROD)).toEqual({
      mode: 'resend', apiKey: 're_test_key', from: '머니빌리지 <no-reply@example.com>', appOrigin: 'https://app.example.com',
    })
  })

  it.each(['RESEND_API_KEY', 'MAIL_FROM', 'APP_ORIGIN'])('운영에서 %s가 없으면 예외', key => {
    expect(() => resolveMailConfig({ ...PROD, [key]: '  ' })).toThrow(key)
  })

  it('운영에서 APP_ORIGIN이 https가 아니면 예외', () => {
    expect(() => resolveMailConfig({ ...PROD, APP_ORIGIN: 'http://app.example.com' })).toThrow('https')
  })

  it.each(['https://', 'https://app.example.com/path', 'https://app.example.com?x=1', 'not a url'])(
    '운영에서 APP_ORIGIN이 주소의 origin 그대로가 아니면 예외 (%s)', value => {
      expect(() => resolveMailConfig({ ...PROD, APP_ORIGIN: value })).toThrow('APP_ORIGIN')
    })

  it('개발에서는 memory 모드, APP_ORIGIN 기본값은 로컬 Vite 주소', () => {
    const config = resolveMailConfig({ NODE_ENV: 'development' })
    expect(config.mode).toBe('memory')
    expect(config.appOrigin).toBe('http://localhost:5173')
  })

  it('개발에서도 APP_ORIGIN을 주면 그 값을 쓴다', () => {
    expect(resolveMailConfig({ APP_ORIGIN: 'http://localhost:3001/' }).appOrigin).toBe('http://localhost:3001')
  })
})
