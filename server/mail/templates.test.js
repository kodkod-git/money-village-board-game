// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  buildEmailLink, verifyEmailMail, changeEmailMail, emailChangeNoticeMail, resetPasswordMail, signupExistingMail,
} from './templates.js'

const LINK = 'https://app.example.com/verify-email?token=abc'

describe('buildEmailLink', () => {
  it('기준 주소 + 경로 + 인코딩한 토큰', () => {
    expect(buildEmailLink('https://app.example.com', '/reset-password', 'a+b/c'))
      .toBe('https://app.example.com/reset-password?token=a%2Bb%2Fc')
  })
})

describe('메일 내용', () => {
  it.each([
    ['verifyEmailMail', verifyEmailMail, '이메일 인증', '24시간'],
    ['changeEmailMail', changeEmailMail, '새 이메일 주소 인증', '24시간'],
    ['resetPasswordMail', resetPasswordMail, '비밀번호 재설정', '30분'],
  ])('%s: 제목, 유효 시간, 텍스트·HTML 모두 링크 포함', (_name, make, subjectPart, ttl) => {
    const mail = make({ link: LINK })
    expect(mail.subject).toContain(subjectPart)
    expect(mail.text).toContain(ttl)
    expect(mail.text).toContain(LINK)
    expect(mail.html).toContain(`href="${LINK}"`)
  })

  it('변경 알림은 새 주소를 알려 주고 링크는 없다', () => {
    const mail = emailChangeNoticeMail({ newEmail: 'new@x.com' })
    expect(mail.text).toContain('new@x.com')
    expect(mail.text).not.toContain('http')
  })

  it('HTML 안의 값은 이스케이프한다', () => {
    const mail = emailChangeNoticeMail({ newEmail: '<b>x</b>@x.com' })
    expect(mail.html).toContain('&lt;b&gt;x&lt;/b&gt;@x.com')
    expect(mail.html).not.toContain('<b>x</b>')
  })

  it('외부 이미지·추적 픽셀이 없다', () => {
    for (const mail of [verifyEmailMail({ link: LINK }), resetPasswordMail({ link: LINK })]) {
      expect(mail.html).not.toMatch(/<img/i)
    }
  })

  it('이미 가입된 주소 메일은 재설정 화면 링크를 담는다', () => {
    const mail = signupExistingMail({ link: 'https://app.example.com/forgot-password' })
    expect(mail.subject).toContain('이미 가입된')
    expect(mail.text).toContain('https://app.example.com/forgot-password')
    expect(mail.html).not.toMatch(/<img/i)
  })
})
